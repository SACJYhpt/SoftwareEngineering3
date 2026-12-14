"""R3 acceptance cases from the SRD test methods that test_r3.py did not cover yet."""
from datetime import timedelta

from sqlalchemy import select

from app import services as s
from app.models import Registration
from test_r3 import auth, cancel, jobs, join, mails, now, request, setup


def test_d08_removal_after_deadline_does_not_promote_and_reduces_count(client,application,now,setup):
    e=setup(capacity=2,waitlist_enabled=True,waitlist_capacity=2)
    first=join(client,application,e,1).json();join(client,application,e,2);join(client,application,e,3)
    now["now"]+=timedelta(days=2)  # registration closed, event not started
    url=f"/events/{e}/registrations/{first['registration_id']}/remove"
    result=client.post(url,json={"reason":"資格不符","confirmed":True},headers=auth(application,3))
    assert result.status_code==200,result.text
    assert result.json()["registration_count"]==1
    assert client.get(f"/events/{e}",headers=auth(application,3)).json()["my_registration_status"]!="已報名"
    assert not any("遞補成功" in m.subject for m in mails(application))


def test_e04_confirmation_mails_contain_event_details_status_and_rank(client,application,now,setup):
    e=setup(name="確認信活動",location="海大體育館",waitlist_enabled=True,waitlist_capacity=2)
    join(client,application,e,1);join(client,application,e,2)
    registered,waitlisted=[m for m in mails(application) if "確認信活動" in m.subject]
    for mail in (registered,waitlisted):
        assert "確認信活動" in mail.body and "海大體育館" in mail.body and "時間：" in mail.body
    assert registered.recipient=="member@test.invalid" and "已報名" in registered.body
    assert waitlisted.recipient=="other@test.invalid" and "候補" in waitlisted.body and "1" in waitlisted.body
    assert cancel(client,application,e,1).status_code==200
    assert any("已取消報名" in m.subject and m.recipient=="member@test.invalid" for m in mails(application))


def test_e11_request_after_event_start_is_rejected(client,application,now,setup):
    e=setup()
    join(client,application,e)
    now["now"]+=timedelta(days=3)  # exactly at start
    response=request(client,application,e)
    assert response.status_code==409 and response.json()["detail"]["code"]=="CANCELLATION_REQUEST_UNAVAILABLE"
    with application.state.sessions() as db:
        assert db.scalar(select(Registration.status).where(Registration.event_id==e,Registration.user_id==1))=="registered"


def test_e11_auto_approved_request_is_not_absence_and_does_not_promote(client,application,now,setup):
    e=setup(capacity=2,waitlist_enabled=True,waitlist_capacity=2)
    join(client,application,e,1);join(client,application,e,2);join(client,application,e,3)
    now["now"]+=timedelta(days=2)
    assert request(client,application,e).status_code==201
    now["now"]+=timedelta(days=1)  # event start == auto approval time
    assert jobs(application)["auto_approved"]==1
    with application.state.sessions.begin() as db:
        two=db.scalar(select(Registration).where(Registration.event_id==e,Registration.user_id==2))
    path=f"/events/{e}/registrations/{two.id}/check-in"
    assert client.post(path,headers=auth(application,3)).status_code==200  # check-in is in use
    now["now"]+=timedelta(hours=2)
    jobs(application)
    with application.state.sessions() as db:
        rows={r.user_id:r for r in db.scalars(select(Registration).where(Registration.event_id==e))}
    assert rows[1].status=="cancelled" and rows[1].attendance_status=="unrecorded"
    assert rows[3].status!="registered"
    assert not any("遞補成功" in m.subject for m in mails(application))


def test_f04_no_conflict_section_when_new_time_does_not_overlap(client,application,now,setup):
    a=setup()
    setup(name="另一活動",starts_at=now["now"]+timedelta(days=5),ends_at=now["now"]+timedelta(days=5,hours=2))
    join(client,application,a)
    response=client.patch(f"/events/{a}",json={"start_time":s.as_utc(now["now"]+timedelta(days=4)).isoformat(),
        "end_time":s.as_utc(now["now"]+timedelta(days=4,hours=2)).isoformat(),"confirm_overlap":True},headers=auth(application,3))
    assert response.status_code==200,response.text
    body=mails(application,"event_change")[0].body
    assert "衝突" not in body and "另一活動" not in body


def test_g04_check_in_after_event_end_is_rejected(client,application,now,setup):
    e=setup()
    record=join(client,application,e).json()
    now["now"]+=timedelta(days=3,hours=2)  # exactly at end
    response=client.post(f"/events/{e}/registrations/{record['registration_id']}/check-in",headers=auth(application,3))
    assert response.status_code==409 and response.json()["detail"]["code"]=="CHECK_IN_UNAVAILABLE"
