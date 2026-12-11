"""Exercise the upgrade on an existing database without resetting any rows."""
from sqlalchemy import create_engine, inspect
from sqlalchemy.dialects import mysql
from sqlalchemy.schema import CreateColumn, CreateTable

from app.models import EventFollow, UserSession
from app.database import Base
from migrate_r4 import ADDITIONS, upgrade


def test_upgrade_is_additive_dry_run_and_idempotent(tmp_path):
    engine = create_engine(f"sqlite:///{(tmp_path / 'legacy.db').as_posix()}")
    try:
        # Minimal R3-era fixture: unrelated columns and rows must survive.
        with engine.begin() as connection:
            connection.exec_driver_sql("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, name TEXT)")
            connection.exec_driver_sql("CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT)")
            connection.exec_driver_sql("CREATE TABLE published_documents (id INTEGER PRIMARY KEY, content TEXT)")
            connection.exec_driver_sql("INSERT INTO users VALUES (7, 'keep@ntou.edu.tw', 'Keep me')")
            connection.exec_driver_sql("INSERT INTO events VALUES (8, 'Keep event')")
        assert len(upgrade(engine)) == 8
        assert "locale" not in {c["name"] for c in inspect(engine).get_columns("users")}
        assert not inspect(engine).has_table("event_follows")
        assert len(upgrade(engine, apply=True)) == 8
        assert upgrade(engine, apply=True) == []
        with engine.begin() as connection:
            assert connection.exec_driver_sql("SELECT email, name, locale FROM users WHERE id=7").one() == (
                "keep@ntou.edu.tw", "Keep me", "zh-TW")
            assert connection.exec_driver_sql("SELECT name FROM events WHERE id=8").scalar() == "Keep event"
            connection.exec_driver_sql("INSERT INTO event_follows (user_id,event_id,created_at) VALUES (7,8,'2030-01-01')")
    finally:
        engine.dispose()


def test_r4_ddl_compiles_for_mysql():
    dialect = mysql.dialect()
    for name, columns in ADDITIONS.items():
        for column in columns:
            assert str(CreateColumn(Base.metadata.tables[name].c[column]).compile(dialect=dialect))
    for table in (UserSession.__table__, EventFollow.__table__):
        sql = str(CreateTable(table).compile(dialect=dialect))
        assert "InnoDB" in sql and "FOREIGN KEY" in sql
