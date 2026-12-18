"""R4 acceptance and regressions against the integrated R3 API."""
from datetime import datetime, timedelta
import re

import pytest
from sqlalchemy import func, select

from app import r4, services as s
from app.models import Event, EventFollow, OutgoingEmail, Registration, User, UserSession
from test_r3 import auth, join, now, setup, payload
from test_r2 import signup_payload


def login(client, uid=1, password="TestingOnly!2026"):
    email = {1: "member", 2: "other", 3: "manager", 4: "admin"}[uid] + "@test.invalid"
    response = client.post("/auth/login", json=dict(email=email, password=password))
    assert response.status_code == 200, response.text
    return {"Authorization": "Bearer " + response.json()["access_token"]}




@pytest.mark.parametrize("minutes,status", [(29, 200), (30, 401), (31, 401)])
def test_a06_idle_boundary(client, now, minutes, status):
    h = login(client)
    now["now"] += timedelta(minutes=minutes)
    assert client.get("/auth/me", headers=h).status_code == status


def test_a06_real_activity_resets_idle_and_missing_session_is_rejected(client, application, now):
    h = login(client)
    now["now"] += timedelta(minutes=20)
    assert client.get("/events", headers=h).status_code == 200
    now["now"] += timedelta(minutes=20)
    assert client.get("/auth/me", headers=h).status_code == 200
    with application.state.sessions.begin() as db:
        for row in db.scalars(select(UserSession)):
            db.delete(row)
    assert client.get("/auth/me", headers=h).status_code == 401


def test_a09_password_change_keeps_replacement_session_revokes_others_and_notifies(client, application, now):
    h, other = login(client), login(client)
    bad = client.patch("/me/password", headers=h, json=dict(current_password="bad", new_password="Changed123"))
    assert bad.status_code == 400
    assert client.patch("/me/password", headers=h,
        json=dict(current_password="TestingOnly!2026", new_password="short")).status_code == 422
    result = client.patch("/me/password", headers=h,
        json=dict(current_password="TestingOnly!2026", new_password="Changed123"))
    assert result.status_code == 200, result.text
    assert client.get("/auth/me", headers=other).status_code == 401
    assert client.get("/auth/me", headers=h).status_code == 401
    new = {"Authorization": "Bearer " + result.json()["access_token"]}
    assert client.get("/auth/me", headers=new).status_code == 200
    login(client, password="Changed123")
    with application.state.sessions() as db:
        assert db.scalar(select(OutgoingEmail.id).where(OutgoingEmail.subject == "密碼已變更"))


def test_a11_taiwan_august_boundary_confirmation_and_nonstudent(client, application, now, setup):
    now["now"] = datetime(2030, 7, 31, 15, 59)
    h = auth(application, 1)
    assert client.post("/me/grade-confirmation", headers=h, json={"grade": 3}).status_code == 200
    assert not client.get("/auth/me", headers=h).json()["grade_confirmation_required"]
    now["now"] += timedelta(minutes=1)
    assert client.get("/auth/me", headers=h).json()["grade_confirmation_required"]
    assert client.post("/me/grade-confirmation", headers=h, json={"grade": 4}).json()["grade"] == 4
    assert not client.get("/auth/me", headers=h).json()["grade_confirmation_required"]
    assert client.post("/me/grade-confirmation", headers=h, json={"grade": True}).status_code == 422
    with application.state.sessions.begin() as db:
        db.get(User, 1).identity = "teacher"
    assert not client.get("/auth/me", headers=h).json()["grade_confirmation_required"]
    assert client.post("/me/grade-confirmation", headers=h, json={"grade": 4}).status_code == 409




def test_a13_delete_promotes_waitlist_and_releases_email(client, application, now, setup):
    e = setup(waitlist_enabled=True, waitlist_capacity=2)
    join(client, application, e, 1)
    join(client, application, e, 2)
    h = auth(application, 1)
    assert client.post("/me/account-deletion", headers=h,
        json=dict(password="TestingOnly!2026", confirm=False)).status_code == 422
    assert client.post("/me/account-deletion", headers=h,
        json=dict(password="wrong", confirm=True)).status_code == 400
    response = client.post("/me/account-deletion", headers=h,
        json=dict(password="TestingOnly!2026", confirm=True))
    assert response.status_code == 200, response.text
    assert client.get("/auth/me", headers=h).status_code == 401
    with application.state.sessions() as db:
        deleted = db.get(User, 1)
        assert not deleted.is_active and deleted.email != "member@test.invalid"
        assert deleted.name == "已刪除使用者" and deleted.department_id is None
        assert db.scalar(select(Registration.status).where(Registration.event_id == e, Registration.user_id == 2)) == "registered"
        assert s.count_registrations(db, e) == 1
    # The API's school-domain policy is unchanged; reuse an actual school email.
    with application.state.sessions.begin() as db:
        db.get(User, 2).email = "again@ntou.edu.tw"
    assert client.post("/me/account-deletion", headers=auth(application, 2),
        json=dict(password="TestingOnly!2026", confirm=True)).status_code == 200
    assert client.post("/auth/register", json=signup_payload(email="again@ntou.edu.tw")).status_code == 201


def test_a13_closed_registration_blocks_deletion_without_changes(client, application, now, setup):
    e = setup()
    join(client, application, e)
    now["now"] += timedelta(days=2)
    response = client.post("/me/account-deletion", headers=auth(application, 1),
        json=dict(password="TestingOnly!2026", confirm=True))
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "ACCOUNT_HAS_LOCKED_REGISTRATIONS"
    with application.state.sessions() as db:
        assert db.get(User, 1).is_active and s.count_registrations(db, e) == 1


def test_a13_historical_attendance_is_retained(client, application, now, setup):
    e = setup()
    join(client, application, e)
    with application.state.sessions.begin() as db:
        db.scalar(select(Registration).where(Registration.event_id == e)).attendance_status = "present"
    now["now"] += timedelta(days=4)
    response = client.post("/me/account-deletion", headers=auth(application, 1),
        json=dict(password="TestingOnly!2026", confirm=True))
    assert response.status_code == 200
    with application.state.sessions() as db:
        assert db.scalar(select(func.count(Registration.id)).where(Registration.event_id == e,
                         Registration.attendance_status == "present")) == 1


def test_b06_open_only_handles_waitlist_limits_and_pagination(client, application, now, setup):
    full = setup()
    waiting = setup(waitlist_enabled=True, waitlist_capacity=1)
    future = setup(registration_opens_at=now["now"] + timedelta(hours=1))
    open_event = setup(capacity=None)
    join(client, application, full, 1)
    join(client, application, waiting, 2)
    response = client.get("/events", params=dict(open_only=True, limit=1))
    assert response.headers["X-Total-Count"] == "2"
    assert len(response.json()) == 1
    assert {x["id"] for x in client.get("/events?open_only=true").json()} == {waiting, open_event}
    with application.state.sessions.begin() as db:
        db.add(Registration(event_id=waiting, user_id=1, status="waitlisted", registered_at=now["now"], waitlisted_at=now["now"]))
    assert {x["id"] for x in client.get("/events?open_only=true").json()} == {open_event}




def test_b12_coordinate_validation_and_text_fallback(client, application, now, setup):
    h = auth(application, 3)
    assert client.post("/events", headers=h, json=payload(now, latitude=25.15)).status_code == 422
    assert client.post("/events", headers=h, json=payload(now, latitude=True, longitude=121.7)).status_code == 422
    assert client.post("/events", headers=h, json=payload(now, latitude=95.0, longitude=121.7)).status_code == 422
    result = client.post("/events", headers=h, json=payload(now, latitude=25.15, longitude=121.7))
    assert result.status_code == 201, result.text
    e = result.json()["id"]
    assert "25.15%2C121.7" in result.json()["google_maps_url"]
    assert client.patch(f"/events/{e}", headers=h, json=dict(latitude=None)).status_code == 422
    cleared = client.patch(f"/events/{e}", headers=h, json=dict(latitude=None, longitude=None))
    assert cleared.status_code == 200 and "query=" in cleared.json()["google_maps_url"]
    assert cleared.json()["latitude"] is None


def test_b12_guest_detail_links_to_coordinates_or_location_text(client, application, now, setup):
    h = auth(application, 3)
    assert client.post("/events", headers=h, json=payload(now, latitude=25.15, longitude=-181)).status_code == 422
    created = client.post("/events", headers=h, json=payload(now, latitude=25.150312, longitude=121.775312))
    assert created.status_code == 201, created.text
    located = created.json()["id"]
    plain_created = client.post("/events", headers=h, json=payload(now, name="無座標活動", location="海大體育館", confirm_overlap=True))
    assert plain_created.status_code == 201, plain_created.text
    plain = plain_created.json()["id"]
    detail = client.get(f"/events/{located}")  # guests can read the map position
    assert detail.status_code == 200
    assert (detail.json()["latitude"], detail.json()["longitude"]) == (25.150312, 121.775312)
    assert detail.json()["google_maps_url"].endswith("query=25.150312%2C121.775312")
    text_only = client.get(f"/events/{plain}").json()
    assert text_only["latitude"] is None and text_only["longitude"] is None
    assert text_only["google_maps_url"] == "https://www.google.com/maps/search/?api=1&query=%E6%B5%B7%E5%A4%A7%E9%AB%94%E8%82%B2%E9%A4%A8"




def test_b15_follow_idempotence_open_notification_and_unfollow_suppresses_mail(client, application, now, setup):
    e = setup(registration_opens_at=now["now"] + timedelta(hours=1))
    h = auth(application, 1)
    assert client.put(f"/events/{e}/follow").status_code == 401
    assert client.put(f"/events/{e}/follow", headers=h).status_code == 200
    assert client.put(f"/events/{e}/follow", headers=h).status_code == 200
    assert client.get(f"/events/{e}", headers=h).json()["is_following"]
    assert len(client.get("/me/follows", headers=h).json()) == 1
    assert not client.get("/me/follows", headers=auth(application, 2)).json()
    assert r4.process_follows(application.state.sessions, application.state.settings) == 0
    now["now"] += timedelta(hours=1)
    assert r4.process_follows(application.state.sessions, application.state.settings) == 1
    assert r4.process_follows(application.state.sessions, application.state.settings) == 0
    assert client.put(f"/events/{e}/follow", headers=auth(application, 2)).status_code == 409
    with application.state.sessions() as db:
        mail = db.scalar(select(OutgoingEmail).where(OutgoingEmail.kind == "follow_open"))
        assert r4.follow_mail_is_current(db, mail)
    assert client.delete(f"/events/{e}/follow", headers=h).status_code == 200
    with application.state.sessions() as db:
        mail = db.scalar(select(OutgoingEmail).where(OutgoingEmail.kind == "follow_open"))
        assert not r4.follow_mail_is_current(db, mail)


def test_b15_cancel_before_open_notifies_once(client, application, now, setup):
    e = setup(registration_opens_at=now["now"] + timedelta(hours=1))
    h = auth(application, 1)
    client.put(f"/events/{e}/follow", headers=h)
    response = client.post(f"/events/{e}/cancel", headers=auth(application, 3), json=dict(reason="測試取消", confirmed=True))
    assert response.status_code == 200, response.text
    r4.process_follows(application.state.sessions, application.state.settings)
    with application.state.sessions() as db:
        assert db.scalar(select(func.count(OutgoingEmail.id)).where(OutgoingEmail.kind == "follow_cancel")) == 1






def test_b16_english_event_changes_preserve_organizer_prose(client, application, now, setup):
    h = auth(application, 1)
    client.patch("/me/preferences", headers=h, json={"locale": "en"})
    e = setup(name="主辦活動名稱", notes="報名截止不翻譯")
    join(client, application, e)
    result = client.patch(f"/events/{e}", headers=auth(application, 3), json={"notes": "地點由主辦填寫"})
    assert result.status_code == 200
    with application.state.sessions() as db:
        mail = db.scalar(select(OutgoingEmail).where(OutgoingEmail.kind == "event_change"))
        assert mail.subject == "Event updated: 主辦活動名稱"
        assert "Notes: 報名截止不翻譯 → 地點由主辦填寫" in mail.body


def test_b16_preferences_english_docs_errors_and_mail(client, application, now, setup):
    h = auth(application, 1)
    assert client.patch("/me/preferences", headers=h, json={"locale": "en"}).json()["locale"] == "en"
    assert client.patch("/me/preferences", headers=h, json={"locale": "fr"}).status_code == 422
    denied = client.get("/admin/users", headers=h)
    assert denied.status_code == 403 and not denied.json()["detail"]["message"].isascii()
    assert client.get("/auth/me", headers={"Accept-Language": "en"}).json()["detail"]["message"] == "請先登入"
    missing = client.get("/privacy-notice?locale=en")
    assert missing.status_code == 503
    english_notice = "English privacy notice. " * 100
    doc = client.post("/admin/documents/privacy", headers=auth(application, 4),
        json=dict(content="中文告知", content_en=english_notice))
    assert doc.status_code == 201
    assert client.get("/privacy-notice?locale=en").json()["content"] == english_notice.strip()
    assert client.get("/privacy-notice", headers={"Accept-Language": "en"}).json()["content"] == english_notice.strip()
    result = client.post("/auth/register", json=signup_payload(locale="en", privacy_version=2))
    assert result.status_code == 201, result.text
    with application.state.sessions() as db:
        mail = db.scalar(select(OutgoingEmail).where(OutgoingEmail.recipient == "new@ntou.edu.tw"))
        assert mail.subject == "Verify your email" and "#token=" in mail.body
        assert not re.search(r"[\u4e00-\u9fff]", mail.body)
    e = setup(name="主辦自訂內容")
    join(client, application, e)
    with application.state.sessions() as db:
        mail = db.scalar(select(OutgoingEmail).where(OutgoingEmail.recipient == "member@test.invalid"))
        assert mail.subject == "Registered: 主辦自訂內容"
        assert "Event: 主辦自訂內容" in mail.body
