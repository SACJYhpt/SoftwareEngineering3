"""Acceptance contracts from SRD v0.8 / SDD v0.4 / Trello R4 backend cards."""
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import datetime, timedelta, timezone
import time

import jwt
import pytest
from sqlalchemy import event as sql_event, func, select
from sqlalchemy.dialects import mysql

from app import r4, services as s
from app.models import AuditLog, Event, LoginThrottle, OutgoingEmail, Registration, RevokedToken, Unit, UnitManager, User, UserSession
from app.security import decode_token
from test_r3 import auth, join, now, setup, payload
from test_r4 import login


def code(response):
    return response.json()["detail"]["code"]


def test_sdd_published_routes_and_no_unreleased_apis(application):
    paths = application.openapi()["paths"]
    for path, method in [("/auth/keepalive", "post"), ("/me/password", "patch"),
                         ("/me/account-deletion", "post"), ("/events/{event_id}/follow", "put"),
                         ("/units/{unit_id}", "get")]:
        assert method in paths[path]
    assert "/me/personal-data" not in paths
    assert "eligible_only" not in [p["name"] for p in paths["/events"]["get"]["parameters"]]


def test_a06_idle_is_persistently_revoked_and_activity_writes_are_throttled(client, application, now):
    h = login(client)
    claims = decode_token(h["Authorization"][7:], application.state.settings)
    start = now["now"]
    now["now"] += timedelta(seconds=30)
    assert client.get("/auth/me", headers=h).status_code == 200
    with application.state.sessions() as db:
        assert db.get(UserSession, claims["jti"]).last_activity_at == start
    now["now"] += timedelta(seconds=31)
    assert client.get("/auth/me", headers=h).status_code == 200
    now["now"] += timedelta(minutes=30)
    result = client.get("/auth/me", headers=h)
    assert result.status_code == 401 and code(result) == "SESSION_IDLE_TIMEOUT"
    with application.state.sessions() as db:
        assert db.get(RevokedToken, claims["jti"]) is not None
        assert db.get(UserSession, claims["jti"]) is None


def test_a06_keepalive_204_or_rotation_under_ten_minutes(client, application, now):
    h = login(client)
    now["now"] += timedelta(minutes=10)
    assert client.post("/auth/keepalive", headers=h).status_code == 204
    settings = application.state.settings
    claims = decode_token(h["Authorization"][7:], settings)
    claims["exp"] = int(time.time()) + 9 * 60
    short = jwt.encode(claims, settings.jwt_secret, algorithm="HS256")
    result = client.post("/auth/keepalive", headers={"Authorization": "Bearer " + short})
    assert result.status_code == 200 and "access_token" in result.json()
    assert client.get("/auth/me", headers=h).status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Bearer " + result.json()["access_token"]}).status_code == 200


def test_a06_idle_threshold_is_configurable(client, application, now):
    settings = replace(application.state.settings, idle_timeout_seconds=2)
    application.state.sessions.configure(info={"settings": settings})
    h = login(client)
    now["now"] += timedelta(seconds=3)
    assert code(client.get("/auth/me", headers=h)) == "SESSION_IDLE_TIMEOUT"


@pytest.mark.parametrize("endpoint,method", [("/me/password", "patch"), ("/me/account-deletion", "post")])
def test_password_rechecks_share_lockout_and_never_change_account(client, application, now, endpoint, method):
    h = auth(application, 1)
    data = dict(current_password="wrong", new_password="Different123") if method == "patch" else dict(password="wrong", confirm=True)
    for _ in range(4):
        result = client.request(method.upper(), endpoint, headers=h, json=data)
        assert result.status_code == 400 and code(result) == "PASSWORD_INCORRECT"
    result = client.request(method.upper(), endpoint, headers=h, json=data)
    assert result.status_code == 429 and code(result) == "LOGIN_LOCKED"
    with application.state.sessions() as db:
        assert db.get(LoginThrottle, "member@test.invalid").failed_count == 5
        assert db.get(User, 1).is_active


def test_a09_mail_key_does_not_contain_passwords(client, application, now):
    result = client.patch("/me/password", headers=auth(application, 1),
        json=dict(current_password="TestingOnly!2026", new_password="Changed123"))
    assert result.status_code == 200
    with application.state.sessions() as db:
        mail = db.scalar(select(OutgoingEmail).where(OutgoingEmail.deduplication_key == "password-changed:1:1"))
        assert mail is not None and "Changed123" not in mail.body and "TestingOnly!2026" not in mail.body


@pytest.mark.parametrize("uid", [3, 4, 5])
def test_a13_management_role_blocks_deletion(client, application, now, uid):
    result = client.post("/me/account-deletion", headers=auth(application, uid), json=dict(password="TestingOnly!2026", confirm=True))
    assert result.status_code == 409 and code(result) == "ACCOUNT_HAS_MANAGEMENT_ROLE"
    with application.state.sessions() as db:
        assert db.get(User, uid).is_active


def test_a13_concurrent_deletion_promotes_once_and_audit_has_no_pii(client, application, now, setup):
    e = setup(waitlist_enabled=True, waitlist_capacity=2)
    join(client, application, e, 1)
    join(client, application, e, 2)
    h = auth(application, 1)
    def remove(_):
        return client.post("/me/account-deletion", headers=h, json=dict(password="TestingOnly!2026", confirm=True)).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(remove, range(2))) == [200, 401]
    with application.state.sessions() as db:
        assert s.count_registrations(db, e) == 1
        assert db.scalar(select(Registration.status).where(Registration.event_id == e, Registration.user_id == 2)) == "registered"
        logs = db.scalars(select(AuditLog).where(AuditLog.action == "account.delete")).all()
        assert len(logs) == 1 and logs[0].actor_id == 1 and logs[0].details == {}
        assert db.get(User, 1).email == "deleted-1@invalid"
        assert db.scalar(select(func.count(OutgoingEmail.id)).where(OutgoingEmail.recipient == "member@test.invalid")) == 0


def test_a13_failure_rolls_back_cancellation_and_promotion(client, application, now, setup, monkeypatch):
    e = setup(waitlist_enabled=True, waitlist_capacity=2)
    join(client, application, e, 1)
    join(client, application, e, 2)
    def fail_audit(*args, **kwargs):
        raise RuntimeError("test rollback")
    monkeypatch.setattr("app.r3.audit", fail_audit)
    with pytest.raises(RuntimeError, match="test rollback"):
        client.post("/me/account-deletion", headers=auth(application, 1), json=dict(password="TestingOnly!2026", confirm=True))
    with application.state.sessions() as db:
        assert db.get(User, 1).is_active
        assert db.scalar(select(Registration.status).where(Registration.user_id == 1)) == "registered"
        assert db.scalar(select(Registration.status).where(Registration.user_id == 2)) == "waitlisted"


def test_b10_public_unit_survives_disable_and_rename(client, application, now, setup):
    setup()
    with application.state.sessions.begin() as db:
        unit = db.get(Unit, 1)
        unit.name, unit.is_active = "Renamed unit", False
    result = client.get("/units/1")
    assert result.status_code == 200 and result.json()["name"] == "Renamed unit" and not result.json()["is_active"]
    assert client.get("/events?unit_id=1").json()
    assert code(client.get("/units/999")) == "UNIT_NOT_FOUND"


def test_b13_calendar_contract_and_local_day_edges(client, application, now, setup):
    e = setup(starts_at=datetime(2030, 1, 31, 15, 30), ends_at=datetime(2030, 1, 31, 17))
    january = client.get("/events/calendar?year=2030&month=1").json()
    assert january[0]["date"] == "2030-01-31" and january[0]["events"][0]["id"] == e
    assert "unit" in january[0]["events"][0] and "registration_count" in january[0]["events"][0]
    assert client.get("/events/calendar?year=2030&month=2").json() == []
    assert client.get("/events/calendar?month=2").status_code == 422
    assert client.get("/events/calendar?year=2030&month=13").status_code == 422


@pytest.mark.parametrize("year,month,last_day", [(2032, 2, 29), (2030, 12, 31)])
def test_b13_leap_year_year_boundary_and_combined_filters(client, application, now, setup, year, month, last_day):
    expected = []
    for start in (datetime(year, month, 1)-timedelta(hours=8), datetime(year, month, last_day, 15, 30)):
        expected.append(setup(name="Calendar match", starts_at=start, ends_at=start+timedelta(hours=2),
            registration_opens_at=start-timedelta(days=2), registration_closes_at=start-timedelta(days=1)))
    other_start = datetime(year, month, 2)
    setup(name="Different title", starts_at=other_start, ends_at=other_start+timedelta(hours=1),
          registration_opens_at=other_start-timedelta(days=2), registration_closes_at=other_start-timedelta(days=1))
    result = client.get("/events/calendar", params=dict(year=year, month=month, include_past=True,
                                                        unit_id=1, q="Calendar", type="講座"))
    assert result.status_code == 200
    assert [day["date"] for day in result.json()] == [f"{year}-{month:02d}-01", f"{year}-{month:02d}-{last_day:02d}"]
    assert [item["id"] for day in result.json() for item in day["events"]] == expected


def test_b12_invalid_coordinates_use_published_code(client, application, now, setup):
    result = client.post("/events", headers=auth(application, 3), json=payload(now, latitude=95, longitude=121))
    assert result.status_code == 422 and code(result) == "COORDINATES_INVALID"


def test_b14_past_order_and_cancelled_events(client, application, now, setup):
    newer = setup()
    older = setup(starts_at=now["now"]-timedelta(days=2), ends_at=now["now"]-timedelta(days=1),
                  registration_opens_at=now["now"]-timedelta(days=4), registration_closes_at=now["now"]-timedelta(days=3))
    setup(is_cancelled=True)
    assert [x["id"] for x in client.get("/events?include_past=true").json()] == [newer, older]
    assert [x["id"] for x in client.get("/events").json()] == [newer]


def test_b06_list_query_count_is_bounded(client, application, now, setup):
    setup(waitlist_enabled=True, waitlist_capacity=2)
    queries = []
    def collect(*args):
        queries.append(args[2])
    sql_event.listen(application.state.engine, "before_cursor_execute", collect)
    try:
        assert client.get("/events").status_code == 200
        first = len(queries)
        for _ in range(20):
            setup(waitlist_enabled=True, waitlist_capacity=2)
        queries.clear()
        assert len(client.get("/events").json()) == 21
        assert len(queries) <= first + 1
    finally:
        sql_event.remove(application.state.engine, "before_cursor_execute", collect)


def test_b15_stable_dedup_key_and_changed_opening(client, application, now, setup):
    e = setup(registration_opens_at=now["now"]+timedelta(hours=1))
    h = auth(application, 1)
    assert client.put(f"/events/{e}/follow", headers=h).status_code == 200
    new_time = (now["now"]+timedelta(hours=3)).replace(tzinfo=timezone.utc).isoformat()
    assert client.patch(f"/events/{e}", headers=auth(application, 3), json={"registration_start":new_time}).status_code == 200
    now["now"] += timedelta(hours=2)
    assert r4.process_follows(application.state.sessions, application.state.settings) == 0
    now["now"] += timedelta(hours=1)
    assert r4.process_follows(application.state.sessions, application.state.settings) == 1
    assert r4.process_follows(application.state.sessions, application.state.settings) == 0
    with application.state.sessions() as db:
        assert db.scalar(select(OutgoingEmail.id).where(OutgoingEmail.deduplication_key == f"follow-open:{e}:1"))


def test_b16_api_messages_are_chinese_and_documents_require_translation(client, application):
    response = client.get("/admin/users", headers={**auth(application, 1), "Accept-Language":"en"})
    assert response.json()["detail"] == {"code":"ADMIN_REQUIRED", "message":"權限不足"}
    for kind in ("privacy", "faq"):
        result = client.post(f"/admin/documents/{kind}", headers=auth(application, 4), json={"content":"中文"})
        assert result.status_code == 422 and code(result) == "DOCUMENT_ENGLISH_REQUIRED"
    assert client.post("/admin/documents/organizer", headers=auth(application, 4),
                       json={"content":"中文", "content_en":"English"}).status_code == 422


def test_b15_queued_notice_moves_without_duplicate_key(client, application, now, setup):
    e = setup(registration_opens_at=now["now"]+timedelta(hours=1))
    client.put(f"/events/{e}/follow", headers=auth(application, 1))
    now["now"] += timedelta(hours=1)
    assert r4.process_follows(application.state.sessions, application.state.settings) == 1
    later = now["now"]+timedelta(hours=2)
    assert client.patch(f"/events/{e}", headers=auth(application, 3),
        json={"registration_start":later.replace(tzinfo=timezone.utc).isoformat()}).status_code == 200
    with application.state.sessions() as db:
        mail = db.scalar(select(OutgoingEmail).where(OutgoingEmail.deduplication_key == f"follow-open:{e}:1"))
        assert mail.next_attempt_at == later and mail.event_start_at == later
        assert not r4.follow_mail_is_current(db, mail)
    now["now"] = later
    assert r4.process_follows(application.state.sessions, application.state.settings) == 0
    with application.state.sessions() as db:
        mails = db.scalars(select(OutgoingEmail).where(OutgoingEmail.kind == "follow_open")).all()
        assert len(mails) == 1 and r4.follow_mail_is_current(db, mails[0])


def test_b12_coordinates_use_decimal_columns_and_keep_six_decimals(client, application, now):
    # SDD: DECIMAL(9,6). MySQL FLOAT would return about 121.776 for 121.775312.
    for name in ("latitude", "longitude"):
        assert str(Event.__table__.c[name].type.compile(dialect=mysql.dialect())) == "NUMERIC(9, 6)"
    result = client.post("/events", headers=auth(application, 3), json=payload(now, latitude=25.150312, longitude=121.775312))
    assert result.status_code == 201, result.text
    detail = client.get(f"/events/{result.json()['id']}").json()
    assert (detail["latitude"], detail["longitude"]) == (25.150312, 121.775312)
