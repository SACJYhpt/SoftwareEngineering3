"""J01 database-level append-only audit log and I07 grade rule (SRD FR-01-03, FR-01-11, FR-09-01)."""
from pathlib import Path
import re
import sqlite3

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.exc import DatabaseError

from app import models  # noqa: F401
from app.api import create_app
from app.config import Settings
from app.database import Base
from app.models import AuditLog, User
from test_r3 import auth, now, setup

GUARD_SCRIPT = Path(__file__).resolve().parents[1] / "docs" / "mysql-audit-guard.sql"


def _first_audit_id(application, client):
    assert client.get("/admin/users", params={"q": "測試"}, headers=auth(application, 4)).status_code == 200
    with application.state.sessions() as db:
        return db.scalar(select(AuditLog.id))


@pytest.mark.parametrize("statement", ["UPDATE audit_logs SET action='tamper' WHERE id=:id",
                                       "DELETE FROM audit_logs WHERE id=:id"])
def test_j01_raw_sql_cannot_change_audit_rows(client, application, statement):
    log_id = _first_audit_id(application, client)
    with pytest.raises(DatabaseError, match="append-only"):
        with application.state.engine.begin() as connection:
            connection.execute(text(statement), {"id": log_id})
    with application.state.sessions() as db:
        row = db.get(AuditLog, log_id)
        assert row is not None and row.action == "user.search"


def test_j01_existing_sqlite_database_gets_guard_on_startup(tmp_path):
    path = tmp_path / "old.db"
    engine = create_engine(f"sqlite:///{path.as_posix()}")
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        connection.exec_driver_sql("DROP TRIGGER audit_logs_no_update")
        connection.exec_driver_sql("DROP TRIGGER audit_logs_no_delete")
    engine.dispose()
    app = create_app(Settings(database_url=f"sqlite:///{path.as_posix()}", jwt_secret="test-secret-" * 5))
    with TestClient(app):
        pass
    with sqlite3.connect(path) as connection:
        names = {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type='trigger'")}
    assert {"audit_logs_no_update", "audit_logs_no_delete"} <= names


def test_j01_mysql_guard_script_covers_every_table_and_keeps_audit_append_only():
    script = GUARD_SCRIPT.read_text(encoding="utf-8")
    grants = {table: privileges for privileges, table in re.findall(r"GRANT ([A-Z, ]+) ON event_registration\.(\w+) TO", script)}
    assert set(grants) == set(Base.metadata.tables), "新增資料表時須同步更新 mysql-audit-guard.sql"
    assert {p.strip() for p in grants["audit_logs"].split(",")} == {"SELECT", "INSERT"}
    for table, privileges in grants.items():
        if table != "audit_logs":
            assert {p.strip() for p in privileges.split(",")} == {"SELECT", "INSERT", "UPDATE", "DELETE"}
    assert "REVOKE ALL PRIVILEGES" in script


def test_i07_student_to_staff_requires_office_and_clears_grade(client, application, now, setup):
    admin = auth(application, 4)
    url = "/admin/users/1/identity"
    assert client.patch(url, json={"identity": "staff", "department_id": 1}, headers=admin).status_code == 422
    result = client.patch(url, json={"identity": "staff", "department_id": 4, "grade": 3}, headers=admin)
    assert result.status_code == 200, result.text
    assert result.json()["identity"] == "staff" and result.json()["grade"] is None
    assert client.get("/auth/me", headers=auth(application, 1)).json()["grade"] is None
    back = client.patch(url, json={"identity": "student", "department_id": 1, "grade": 5}, headers=admin)
    assert back.status_code == 200 and back.json()["grade"] == 5
    with application.state.sessions() as db:
        assert db.get(User, 1).grade == 5
        rows = db.scalars(select(AuditLog).where(AuditLog.action == "identity.correct").order_by(AuditLog.id)).all()
    assert [r.details["after"]["identity"] for r in rows] == ["staff", "student"]
    assert rows[0].details["before"]["grade"] == 3 and rows[0].details["after"]["grade"] is None
