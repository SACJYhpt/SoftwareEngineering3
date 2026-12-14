"""B16 English system mail, exercised through account/registration workflows."""
from datetime import timedelta
import re

from sqlalchemy import select

from app import r3
from app.models import OutgoingEmail, PublishedDocument, Registration, User
from test_r3 import auth, join, now, setup
from test_r2 import signup_payload


def make_english(application, *ids):
    with application.state.sessions.begin() as db:
        for uid in ids:
            db.get(User, uid).locale = "en"


def mails(application, recipient=None):
    with application.state.sessions() as db:
        query = select(OutgoingEmail).order_by(OutgoingEmail.id)
        if recipient:
            query = query.where(OutgoingEmail.recipient == recipient)
        return db.scalars(query).all()


def test_english_account_templates_and_preferences_survive_login(client, application, now):
    with application.state.sessions.begin() as db:
        db.scalar(select(PublishedDocument).where(PublishedDocument.kind == "privacy")).content_en = "English privacy (Chinese version prevails)."
    assert client.post("/auth/register", json=signup_payload(locale="en")).status_code == 201
    email = mails(application, "new@ntou.edu.tw")[-1]
    assert email.subject == "Verify your email" and email.body.isascii()
    token = re.search(r"#token=([^\s]+)", email.body).group(1)
    assert client.post("/auth/verify-email", json={"token":token}).status_code == 200
    assert client.post("/auth/forgot-password", json={"email":"new@ntou.edu.tw"}).status_code == 202
    email = mails(application, "new@ntou.edu.tw")[-1]
    assert email.subject == "Reset your password" and email.body.isascii()
    result = client.post("/auth/login", json={"email":"new@ntou.edu.tw", "password":"NewPassword123"})
    assert result.status_code == 200 and result.json()["user"]["locale"] == "en"
    assert not result.json()["user"]["grade_confirmation_required"]
    h = {"Authorization":"Bearer " + result.json()["access_token"]}
    assert client.get("/auth/me", headers=h).json()["locale"] == "en"
    assert client.patch("/me/password", headers=h, json={"current_password":"NewPassword123", "new_password":"Different123"}).status_code == 200
    email = mails(application, "new@ntou.edu.tw")[-1]
    assert email.subject == "Password changed" and email.body.isascii()
    assert "contact the system administrator" in email.body


def test_english_registration_waitlist_promotion_and_deadline_mail(client, application, now, setup):
    make_english(application, 1, 2)
    e = setup(name="Organizer title", location="Harbor", waitlist_enabled=True, waitlist_capacity=2)
    assert join(client, application, e, 1).status_code == 201
    assert join(client, application, e, 2).status_code == 201
    assert client.delete(f"/events/{e}/registrations/me", headers=auth(application, 1)).status_code == 200
    subjects = [m.subject for m in mails(application)]
    assert "Registered: Organizer title" in subjects
    assert "Waitlist position 1: Organizer title" in subjects
    assert "Registration cancelled: Organizer title" in subjects
    assert "Promoted from waitlist: Organizer title" in subjects
    assert all(m.body.isascii() for m in mails(application))
    later = setup(name="Later event", location="Harbor", starts_at=now["now"]+timedelta(days=6),
                  ends_at=now["now"]+timedelta(days=6,hours=2), registration_closes_at=now["now"]+timedelta(days=5),
                  waitlist_enabled=True, waitlist_capacity=2)
    assert join(client, application, later, 2).status_code == 201
    assert join(client, application, later, 1).status_code == 201
    now["now"] += timedelta(days=5)
    r3.process_scheduled(application.state.sessions, application.state.settings)
    notice = [m for m in mails(application) if m.subject == "Not promoted: Later event"]
    assert len(notice) == 1 and notice[0].body.isascii()


def test_english_cancellation_request_preserves_applicant_reason(client, application, now, setup):
    make_english(application, 1, 3)
    e = setup(name="Organizer title", location="Harbor")
    assert join(client, application, e).status_code == 201
    now["now"] += timedelta(days=2)
    reason = "使用者填寫原因"
    result = client.post(f"/events/{e}/cancellation-requests", headers=auth(application, 1),
                        json={"reason":reason, "confirmed":True})
    assert result.status_code == 201
    email = mails(application, "manager@test.invalid")[-1]
    assert email.subject == "Cancellation request: Organizer title"
    assert "Reason: " + reason in email.body
    assert client.post(f"/cancellation-requests/{result.json()['id']}/review", headers=auth(application, 3),
                       json={"decision":"approve"}).status_code == 200
    assert mails(application, "member@test.invalid")[-1].subject == "Cancellation request approved: Organizer title"


def test_english_reminder_and_removal_preserve_organizer_content(client, application, now, setup):
    make_english(application, 1)
    note = "請帶主辦原文資料"
    e = setup(name="Organizer title", location="Harbor", notes=note)
    assert join(client, application, e).status_code == 201
    now["now"] += timedelta(days=2)
    r3.process_scheduled(application.state.sessions, application.state.settings)
    reminder = [m for m in mails(application) if m.kind == "event_reminder"][0]
    assert reminder.subject == "Event reminder (24 hours): Organizer title"
    assert "Notes: " + note in reminder.body and reminder.body.replace(note, "").isascii()
    with application.state.sessions() as db:
        rid = db.scalar(select(Registration.id).where(Registration.event_id == e))
    reason = "主辦填寫原因"
    assert client.post(f"/events/{e}/registrations/{rid}/remove", headers=auth(application, 3),
                       json={"reason":reason, "confirmed":True}).status_code == 200
    email = mails(application, "member@test.invalid")[-1]
    assert email.subject == "Removed from roster: Organizer title"
    assert "Removed by organizer: " + reason in email.body
