"""Additive R3 -> R4 upgrade; run with database-owner credentials, not event_app.

Default is a read-only plan. --apply adds missing R4 columns/tables. No rows
are dropped or reset. Back up an existing database before applying a schema
upgrade; MySQL DDL commits independently, so reruns deliberately skip changes
already applied.
"""
import argparse

from sqlalchemy import inspect
from sqlalchemy.schema import CreateColumn

from app.config import Settings
from app.database import build_database
from app.models import EventFollow, UserSession, install_audit_guards
from app.database import Base

ADDITIONS = {
    "users": ("locale", "privacy_locale", "grade_confirmed_year"),
    "events": ("latitude", "longitude"),
    "published_documents": ("content_en",),
}
NEW_TABLES = (UserSession.__table__, EventFollow.__table__)


def upgrade(engine, apply=False):
    inspector = inspect(engine)
    if not all(inspector.has_table(name) for name in ADDITIONS):
        raise RuntimeError("Expected an initialized R3 database. Use init_db.py for a new database.")
    statements = []
    quote = engine.dialect.identifier_preparer.quote
    for name, columns in ADDITIONS.items():
        existing = {item["name"] for item in inspector.get_columns(name)}
        for column in columns:
            if column not in existing:
                definition = str(CreateColumn(Base.metadata.tables[name].c[column]).compile(dialect=engine.dialect))
                statements.append(f"ALTER TABLE {quote(name)} ADD COLUMN {definition}")
    if engine.dialect.name == "mysql":
        # Databases upgraded with the first R4 build have FLOAT coordinates; widen them in place.
        for item in inspector.get_columns("events"):
            if item["name"] in ADDITIONS["events"] and "FLOAT" in str(item["type"]).upper():
                statements.append(f"ALTER TABLE {quote('events')} MODIFY COLUMN {quote(item['name'])} DECIMAL(9, 6) NULL")
    missing = [table for table in NEW_TABLES if not inspector.has_table(table.name)]
    plan = statements + [f"CREATE TABLE {table.name} (SQLAlchemy R4 metadata)" for table in missing]
    if apply:
        with engine.begin() as connection:
            for statement in statements:
                connection.exec_driver_sql(statement)
            for table in missing:
                table.create(connection, checkfirst=True)
            if inspector.has_table("audit_logs"):
                install_audit_guards(connection)
    return plan


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    settings = Settings.from_env()
    engine, _ = build_database(settings.database_url)
    try:
        plan = upgrade(engine, args.apply)
        print("\n".join(plan) if plan else "R4 schema already current.")
        print("Applied." if args.apply else "Read-only plan; use --apply to execute.")
        if engine.dialect.name == "mysql":
            print("Database owner: reapply docs/mysql-audit-guard.sql after the upgrade.")
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
