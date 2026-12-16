"""Batch 1 SQL backend enhancements:
- GET /admin/stats/units (GROUP BY + HAVING + COUNT/SUM/AVG without join fan-out)
- registration_roster 3-table JOIN (Registration JOIN User LEFT OUTER JOIN Unit)
- build_database SQL_ECHO toggle and MySQL pool_recycle=1800
- init_data.py --demo English documents and live demo scenarios (idempotent across Taiwan hours)
"""
from datetime import datetime, timedelta
from pathlib import Path
import re

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event as sql_event, func, select

import init_data
from app.api import create_app
from app.config import Settings
from app.database import Base, build_database
from app.models import CancellationRequest, Event, PublishedDocument, Registration, Unit, User
from app.security import hash_password, issue_token
from app.services import unit_stats_query, utc_now


def auth_headers(application, user_id: int) -> dict[str, str]:
    return {"Authorization": "Bearer " + issue_token(user_id, application.state.settings)}


# ---- 1. GET /admin/stats/units --------------------------------------------------


def test_admin_unit_stats_compiles_clean_mysql_sql():
    from sqlalchemy.dialects import mysql

    compiled = str(unit_stats_query().compile(dialect=mysql.dialect(), compile_kwargs={"literal_binds": True}))
    assert "LEFT OUTER JOIN events" in compiled
    assert "LEFT OUTER JOIN (SELECT registrations.event_id" in compiled
    assert "GROUP BY registrations.event_id" in compiled
    assert "GROUP BY units.id, units.name, units.kind" in compiled
    assert "HAVING count(events.id) > 0" in compiled
    assert "ORDER BY registered_count DESC, event_count DESC, units.id ASC" in compiled


def test_admin_unit_stats_permissions(client, application):
    assert client.get("/admin/stats/units").status_code == 401
    assert client.get("/admin/stats/units", headers=auth_headers(application, 1)).status_code == 403
    assert client.get("/admin/stats/units", headers=auth_headers(application, 3)).status_code == 403
    response = client.get("/admin/stats/units", headers=auth_headers(application, 4))
    assert response.status_code == 200
    assert response.json() == {"items": []}


def test_admin_unit_stats_avoids_join_fanout_excludes_cancelled_and_orders_correctly(client, application):
    now = utc_now()
    with application.state.sessions.begin() as db:
        hashed = hash_password("TestingOnly!2026")
        extra_users = [
            User(id=10 + i, email=f"u{i}@ntou.edu.tw", name=f"學生{i}", role="member",
                 password_hash=hashed, email_verified=True)
            for i in range(5)
        ]
        unit_unlimited = Unit(id=10, name="全不限名額單位", kind="office")
        unit_cancelled_only = Unit(id=11, name="僅取消活動單位", kind="club")
        db.add_all([*extra_users, unit_unlimited, unit_cancelled_only])
        db.flush()

        # Unit 1 (測試系所):
        # - e1: capacity=10, 3 registered + 1 cancelled + 1 waitlisted
        #   (A naive JOIN without a subquery would triple e1's capacity to 30!)
        # - e2: capacity=40, 0 registrations
        # - e3: capacity=20, 0 registrations
        # - e_cancelled: capacity=999, 2 registered, but is_cancelled=True -> must be excluded!
        # Expected for Unit 1: event_count=3, registered_count=3, total_capacity=70, avg_capacity=23.3
        e1 = Event(
            unit_id=1, owner_id=3, name="系所活動一", category="講座", location="海大",
            description="測試", contact_information="x@ntou.edu.tw", capacity=10,
            starts_at=now + timedelta(days=3), ends_at=now + timedelta(days=3, hours=2),
            registration_opens_at=now - timedelta(days=1), registration_closes_at=now + timedelta(days=1),
        )
        e2 = Event(
            unit_id=1, owner_id=3, name="系所活動二", category="講座", location="海大",
            description="測試", contact_information="x@ntou.edu.tw", capacity=40,
            starts_at=now + timedelta(days=4), ends_at=now + timedelta(days=4, hours=2),
            registration_opens_at=now - timedelta(days=1), registration_closes_at=now + timedelta(days=1),
        )
        e3 = Event(
            unit_id=1, owner_id=3, name="系所活動三", category="講座", location="海大",
            description="測試", contact_information="x@ntou.edu.tw", capacity=20,
            starts_at=now + timedelta(days=5), ends_at=now + timedelta(days=5, hours=2),
            registration_opens_at=now - timedelta(days=1), registration_closes_at=now + timedelta(days=1),
        )
        e_cancelled = Event(
            unit_id=1, owner_id=3, name="系所已取消活動", category="講座", location="海大",
            description="測試", contact_information="x@ntou.edu.tw", capacity=999,
            is_cancelled=True, cancellation_reason="取消測試", cancelled_at=now,
            starts_at=now + timedelta(days=6), ends_at=now + timedelta(days=6, hours=2),
            registration_opens_at=now - timedelta(days=1), registration_closes_at=now + timedelta(days=1),
        )

        # Unit 2 (測試社團): 1 event with capacity=25 + 1 unlimited event (capacity=None), 3 registered total
        # Ties Unit 1 on registered_count=3, has fewer events (event_count=2 < 3) -> ordered after Unit 1.
        e_club_1 = Event(
            unit_id=2, owner_id=3, name="社團限量活動", category="講座", location="海大",
            description="測試", contact_information="x@ntou.edu.tw", capacity=25,
            starts_at=now + timedelta(days=3), ends_at=now + timedelta(days=3, hours=2),
            registration_opens_at=now - timedelta(days=1), registration_closes_at=now + timedelta(days=1),
        )
        e_club_2 = Event(
            unit_id=2, owner_id=3, name="社團不限名額活動", category="講座", location="海大",
            description="測試", contact_information="x@ntou.edu.tw", capacity=None,
            starts_at=now + timedelta(days=4), ends_at=now + timedelta(days=4, hours=2),
            registration_opens_at=now - timedelta(days=1), registration_closes_at=now + timedelta(days=1),
        )

        # Unit 10 (全不限名額單位): 1 event with capacity=None, 4 registered -> top of list, avg_capacity=None
        e_unlim = Event(
            unit_id=10, owner_id=3, name="全校公開演講", category="講座", location="海大",
            description="測試", contact_information="x@ntou.edu.tw", capacity=None,
            starts_at=now + timedelta(days=3), ends_at=now + timedelta(days=3, hours=2),
            registration_opens_at=now - timedelta(days=1), registration_closes_at=now + timedelta(days=1),
        )

        # Unit 11 (僅取消活動單位): only cancelled event -> excluded by HAVING COUNT(events.id) > 0
        e_only_cancelled = Event(
            unit_id=11, owner_id=3, name="已取消社團活動", category="講座", location="海大",
            description="測試", contact_information="x@ntou.edu.tw", capacity=50,
            is_cancelled=True, cancellation_reason="取消", cancelled_at=now,
            starts_at=now + timedelta(days=3), ends_at=now + timedelta(days=3, hours=2),
            registration_opens_at=now - timedelta(days=1), registration_closes_at=now + timedelta(days=1),
        )
        # Note: Unit 3 (其他單位) has 0 events -> must also be excluded by HAVING.
        db.add_all([e1, e2, e3, e_cancelled, e_club_1, e_club_2, e_unlim, e_only_cancelled])
        db.flush()

        db.add_all([
            # e1 registrations: 3 registered, 1 cancelled, 1 waitlisted
            Registration(user_id=1, event_id=e1.id, status="registered", registered_at=now),
            Registration(user_id=2, event_id=e1.id, status="registered", registered_at=now),
            Registration(user_id=10, event_id=e1.id, status="registered", registered_at=now),
            Registration(user_id=11, event_id=e1.id, status="cancelled", registered_at=now, cancelled_at=now),
            Registration(user_id=12, event_id=e1.id, status="waitlisted", registered_at=now, waitlisted_at=now),
            # e_cancelled registrations: must not count because event is cancelled
            Registration(user_id=1, event_id=e_cancelled.id, status="registered", registered_at=now),
            Registration(user_id=2, event_id=e_cancelled.id, status="registered", registered_at=now),
            # Unit 2 registrations: 3 registered across 2 events
            Registration(user_id=1, event_id=e_club_1.id, status="registered", registered_at=now),
            Registration(user_id=2, event_id=e_club_1.id, status="registered", registered_at=now),
            Registration(user_id=10, event_id=e_club_2.id, status="registered", registered_at=now),
            # Unit 10 registrations: 4 registered
            Registration(user_id=1, event_id=e_unlim.id, status="registered", registered_at=now),
            Registration(user_id=2, event_id=e_unlim.id, status="registered", registered_at=now),
            Registration(user_id=10, event_id=e_unlim.id, status="registered", registered_at=now),
            Registration(user_id=11, event_id=e_unlim.id, status="registered", registered_at=now),
        ])

    response = client.get("/admin/stats/units", headers=auth_headers(application, 4))
    assert response.status_code == 200, response.text
    items = response.json()["items"]
    assert items == [
        {
            "unit_id": 10,
            "unit_name": "全不限名額單位",
            "unit_kind": "office",
            "event_count": 1,
            "registered_count": 4,
            "total_capacity": None,
            "avg_capacity": None,
        },
        {
            "unit_id": 1,
            "unit_name": "測試系所",
            "unit_kind": "department",
            "event_count": 3,
            "registered_count": 3,
            "total_capacity": 70,
            "avg_capacity": 23.3,
        },
        {
            "unit_id": 2,
            "unit_name": "測試社團",
            "unit_kind": "club",
            "event_count": 2,
            "registered_count": 3,
            "total_capacity": 25,
            "avg_capacity": 25.0,
        },
    ]


# ---- 2. registration_roster 3-table JOIN ----------------------------------------


def test_registration_roster_uses_three_table_outer_join_without_n_plus_one(client, application):
    now = utc_now()
    with application.state.sessions.begin() as db:
        hashed = hash_password("TestingOnly!2026")
        event = Event(
            unit_id=1, owner_id=3, name="名單三表 JOIN 測試", category="講座", location="海大",
            description="測試", contact_information="x@ntou.edu.tw", capacity=50,
            starts_at=now + timedelta(days=2), ends_at=now + timedelta(days=2, hours=2),
            registration_opens_at=now - timedelta(days=1), registration_closes_at=now + timedelta(days=1),
        )
        db.add(event)
        db.flush()
        event_id = event.id

        # User 1 has department_id=1; User 2 has department_id=None (must still appear via LEFT OUTER JOIN)
        db.get(User, 1).department_id = 1
        db.get(User, 1).identity = "student"
        db.get(User, 1).grade = 2
        db.get(User, 2).department_id = None
        db.add(Registration(user_id=1, event_id=event_id, status="registered",
                            registered_at=now - timedelta(minutes=10)))
        db.add(Registration(user_id=2, event_id=event_id, status="registered",
                            registered_at=now - timedelta(minutes=5)))

    statements = []

    def capture(_conn, _cursor, statement, _params, _context, _executemany):
        statements.append(statement)

    sql_event.listen(application.state.engine, "before_cursor_execute", capture)
    try:
        first_res = client.get(f"/events/{event_id}/registrations", headers=auth_headers(application, 3))
        assert first_res.status_code == 200
        baseline_query_count = len(statements)
        assert any("JOIN users" in sql and "LEFT OUTER JOIN units" in sql for sql in statements)

        data = first_res.json()
        assert data["registration_count"] == 2
        assert [r["email"] for r in data["registrations"]] == ["member@test.invalid", "other@test.invalid"]
        assert data["registrations"][0]["department"] == {"id": 1, "name": "測試系所"}
        assert data["registrations"][1]["department"] is None

        # Add 15 more registrants with departments and verify query count does not scale O(N).
        with application.state.sessions.begin() as db:
            hashed = hash_password("TestingOnly!2026")
            for i in range(15):
                u = User(email=f"extra{i}@ntou.edu.tw", name=f"增額學生{i}", role="member",
                         identity="student", department_id=1, grade=1,
                         password_hash=hashed, email_verified=True)
                db.add(u)
                db.flush()
                db.add(Registration(user_id=u.id, event_id=event_id, status="registered",
                                    registered_at=now + timedelta(seconds=i)))

        statements.clear()
        second_res = client.get(f"/events/{event_id}/registrations", headers=auth_headers(application, 3))
        assert second_res.status_code == 200
        assert second_res.json()["registration_count"] == 17
        assert len(statements) == baseline_query_count

        # Keyword filter still works identically.
        filtered = client.get(f"/events/{event_id}/registrations", params={"q": "other@test"},
                              headers=auth_headers(application, 3))
        assert [r["email"] for r in filtered.json()["registrations"]] == ["other@test.invalid"]
    finally:
        sql_event.remove(application.state.engine, "before_cursor_execute", capture)


# ---- 3. build_database SQL_ECHO & MySQL pool_recycle ----------------------------


def test_build_database_sql_echo_and_mysql_pool_recycle(tmp_path, monkeypatch):
    sqlite_url = f"sqlite:///{(tmp_path / 'echo.db').as_posix()}"
    monkeypatch.delenv("SQL_ECHO", raising=False)
    engine_default, _ = build_database(sqlite_url)
    try:
        assert engine_default.echo is False
    finally:
        engine_default.dispose()

    monkeypatch.setenv("SQL_ECHO", "1")
    engine_echo, _ = build_database(sqlite_url)
    try:
        assert engine_echo.echo is True
    finally:
        engine_echo.dispose()

    monkeypatch.setenv("SQL_ECHO", "0")
    mysql_engine, _ = build_database("mysql+pymysql://event_app:pass@127.0.0.1:3306/event_registration?charset=utf8mb4")
    try:
        assert mysql_engine.echo is False
        assert mysql_engine.pool._recycle == 1800
        assert mysql_engine.pool._pre_ping is True
    finally:
        mysql_engine.dispose()


# ---- 4. init_data.py --demo English documents & 3 demo scenarios ----------------


@pytest.mark.parametrize(
    "simulated_utc",
    [
        datetime(2026, 12, 15, 16, 10),  # Taiwan 00:10 (just after midnight boundary)
        datetime(2026, 12, 16, 6, 30),   # Taiwan 14:30 (afternoon)
        datetime(2026, 12, 16, 15, 50),  # Taiwan 23:50 (late night before midnight)
    ],
)
def test_demo_seed_english_documents_and_three_live_scenarios_are_idempotent(tmp_path, monkeypatch, simulated_utc):
    url = f"sqlite:///{(tmp_path / f'demo-{simulated_utc.hour}.db').as_posix()}"
    secret = "demo-seed-test-secret-" * 3
    monkeypatch.setenv("DATABASE_URL", url)
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("JWT_SECRET", secret)
    monkeypatch.setattr("init_data.utc_now", lambda: simulated_utc)
    monkeypatch.setattr("app.services.utc_now", lambda: simulated_utc)

    # Run twice to assert full idempotency.
    init_data.main(["--demo"])
    init_data.main(["--demo"])

    app = create_app(Settings(database_url=url, jwt_secret=secret))
    with TestClient(app) as client:
        # 1) English privacy notice & FAQ work without 503 DOCUMENT_TRANSLATION_MISSING.
        for path in ("/privacy-notice", "/faq"):
            zh_res = client.get(path)
            en_res = client.get(path, params={"locale": "en"})
            header_en_res = client.get(path, headers={"Accept-Language": "en-US,en;q=0.9"})
            assert zh_res.status_code == 200
            assert en_res.status_code == 200, en_res.text
            assert header_en_res.status_code == 200
            assert en_res.json()["content"] != zh_res.json()["content"]
            assert "NTOU" in en_res.json()["content"]
        assert client.get("/organizer-terms").status_code == 200

        with app.state.sessions() as db:
            assert db.scalar(select(func.count(PublishedDocument.id))) == 3
            assert db.scalar(select(func.count(Event.id))) == len(init_data.DEMO_EVENTS)
            assert db.scalar(select(func.count(Registration.id))) == 6
            assert db.scalar(select(func.count(CancellationRequest.id))) == 1

            manager = db.scalar(select(User).where(User.email == "manager@demo.ntou.edu.tw"))
            student1 = db.scalar(select(User).where(User.email == "student1@demo.ntou.edu.tw"))
            student2 = db.scalar(select(User).where(User.email == "student2@demo.ntou.edu.tw"))
            live_event = db.scalar(select(Event).where(Event.name == init_data.DEMO_LIVE_EVENT_NAME))
            ended_event = db.scalar(select(Event).where(Event.name == init_data.DEMO_ENDED_EVENT_NAME))
            closed_event = db.scalar(select(Event).where(Event.name == init_data.DEMO_CLOSED_EVENT_NAME))
            manager_id, student1_id, student2_id = manager.id, student1.id, student2.id
            live_id, ended_id, closed_id = live_event.id, ended_event.id, closed_event.id

        manager_auth = auth_headers(app, manager_id)
        student1_auth = auth_headers(app, student1_id)
        student2_auth = auth_headers(app, student2_id)

        # 2) Scenario 1: Today's ongoing event supports immediate check-in and undo check-in.
        live_roster = client.get(f"/events/{live_id}/registrations", headers=manager_auth)
        assert live_roster.status_code == 200
        live_data = live_roster.json()
        assert live_data["registration_count"] == 2
        assert live_data["checked_in_count"] == 1
        unrecorded = next(r for r in live_data["registrations"] if r["attendance_status"] == "unrecorded")
        present = next(r for r in live_data["registrations"] if r["attendance_status"] == "present")

        checkin_res = client.post(
            f"/events/{live_id}/registrations/{unrecorded['registration_id']}/check-in",
            headers=manager_auth,
        )
        assert checkin_res.status_code == 200, checkin_res.text
        assert checkin_res.json()["checked_in_count"] == 2

        undo_res = client.delete(
            f"/events/{live_id}/registrations/{present['registration_id']}/check-in",
            headers=manager_auth,
        )
        assert undo_res.status_code == 200, undo_res.text
        assert undo_res.json()["checked_in_count"] == 1

        # 3) Scenario 2: Yesterday's ended event appears in student history and allows 7-day correction.
        s1_history = client.get("/me/events/history", headers=student1_auth).json()
        s2_history = client.get("/me/events/history", headers=student2_auth).json()
        assert any(item["id"] == ended_id and item["attendance_status"] == "出席" for item in s1_history)
        assert any(item["id"] == ended_id and item["attendance_status"] == "缺席" for item in s2_history)

        ended_roster = client.get(f"/events/{ended_id}/registrations", headers=manager_auth).json()
        absent_entry = next(r for r in ended_roster["registrations"] if r["attendance_status"] == "absent")
        fix_res = client.patch(
            f"/events/{ended_id}/registrations/{absent_entry['registration_id']}/attendance",
            json={"status": "present"},
            headers=manager_auth,
        )
        assert fix_res.status_code == 200, fix_res.text
        assert fix_res.json()["attendance_status"] == "present"

        # 4) Scenario 3: Pending cancellation request is visible via 3-table JOIN and reviewable.
        reqs_res = client.get(f"/events/{closed_id}/cancellation-requests", headers=manager_auth)
        assert reqs_res.status_code == 200, reqs_res.text
        reqs = reqs_res.json()
        assert len(reqs) == 1
        assert reqs[0]["status"] == "pending"
        assert reqs[0]["applicant_name"] == "示範研究生"

        review_res = client.post(
            f"/cancellation-requests/{reqs[0]['id']}/review",
            json={"decision": "approve"},
            headers=manager_auth,
        )
        assert review_res.status_code == 200, review_res.text
        assert review_res.json()["status"] == "approved"

        # Re-running init_data --demo after approval must remain idempotent and not fail unique constraints.
        init_data.main(["--demo"])


# ---- 5. Batch 3 exported MySQL 8.0 DDL & compose.yaml verification --------------


def test_exported_r4_mysql_ddl_and_compose_mysql80():
    backend_root = Path(__file__).resolve().parents[1]
    compose_text = (backend_root / "compose.yaml").read_text(encoding="utf-8")
    assert "image: mysql:8.0" in compose_text

    ddl_text = (backend_root / "docs" / "schema-r4-mysql.sql").read_text(encoding="utf-8")
    exported_tables = re.findall(r"^CREATE TABLE (\w+) \(", ddl_text, flags=re.MULTILINE)
    assert len(exported_tables) == 20
    assert set(exported_tables) == set(Base.metadata.tables)
    assert ddl_text.count("PRIMARY KEY (") == 20
    assert ddl_text.count(") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;") == 20
    assert ddl_text.count("FOREIGN KEY(") == 19

