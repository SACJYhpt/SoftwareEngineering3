"""R4 account and discovery services, using the team's R3 workflow lock/outbox."""
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from urllib.parse import urlencode
import secrets

from fastapi import HTTPException
from sqlalchemy import delete, func, or_, select

from . import r3, services as s
from .models import (AccountRequest, AccountToken, CancellationRequest, Event, EventFollow,
                     LoginThrottle, OutgoingEmail, Registration, RevokedToken, Unit, UnitManager, User, UserSession)
from .security import decode_token, hash_password, issue_token, verify_password

TAIWAN = timezone(timedelta(hours=8))


def academic_year():
    today = s.as_utc(s.utc_now()).astimezone(TAIWAN).date()
    return today.year if today.month >= 8 else today.year - 1


def maps_url(event):
    query = (f"{event.latitude},{event.longitude}" if event.latitude is not None
             and event.longitude is not None else event.location)
    return "https://www.google.com/maps/search/?" + urlencode({"api": 1, "query": query})


def token_response(db, user, settings):
    token = issue_token(user.id, settings, user.token_version, tracked=True)
    claims = decode_token(token, settings)
    db.add(UserSession(jti=claims["jti"], user_id=user.id, last_activity_at=s.utc_now(),
                       expires_at=datetime.fromtimestamp(claims["exp"], timezone.utc).replace(tzinfo=None)))
    db.commit()
    return dict(access_token=token, token_type="bearer", expires_in=settings.access_token_minutes * 60,
                idle_timeout_seconds=settings.idle_timeout_seconds, idle_warning_seconds=60, user=s.user_view(db, user))


def check_session(db, claims, user_id, touch=True):
    # Pre-R4 JWTs keep their original, bounded expiry. All newly issued API
    # tokens are tracked; a missing row never silently recreates their session.
    if not claims.get("tracked"):
        return
    row = db.scalar(select(UserSession).where(UserSession.jti == claims["jti"]).with_for_update())
    if row is None or row.user_id != user_id:
        s.fail(401, "INVALID_TOKEN", "登入已失效，請重新登入")
    settings = db.info["settings"]
    elapsed = (s.utc_now() - row.last_activity_at).total_seconds()
    if elapsed >= settings.idle_timeout_seconds:
        db.add(RevokedToken(jti=claims["jti"], expires_at=row.expires_at))
        db.delete(row)
        db.commit()
        raise HTTPException(401, s.error_detail("SESSION_IDLE_TIMEOUT", "閒置已逾時，請重新登入"),
                            headers={"WWW-Authenticate": "Bearer"})
    if touch and elapsed > settings.session_touch_seconds:
        row.last_activity_at = s.utc_now()
        db.commit()


def verify_current_password(db, user, password):
    now = s.utc_now()
    minutes = s.lockout_remaining(db, user.email, now)
    if minutes is not None:
        s.fail(429, "LOGIN_LOCKED", "登入失敗次數過多，請稍後再試", retry_after_minutes=minutes)
    if not verify_password(password, user.password_hash):
        s.record_login_result(db, user.email, False, now)
        minutes = s.lockout_remaining(db, user.email, now)
        if minutes is not None:
            s.fail(429, "LOGIN_LOCKED", "登入失敗次數過多，請稍後再試", retry_after_minutes=minutes)
        s.fail(400, "PASSWORD_INCORRECT", "目前密碼不正確")
    throttle = db.get(LoginThrottle, user.email)
    if throttle:
        db.delete(throttle)


def change_password(db, user_id, payload, settings):
    r3.workflow_lock(db)
    user = db.scalar(select(User).where(User.id == user_id).with_for_update())
    verify_current_password(db, user, payload.current_password)
    if verify_password(payload.new_password, user.password_hash):
        s.fail(422, "PASSWORD_UNCHANGED", "新密碼不可與目前密碼相同")
    user.password_hash = hash_password(payload.new_password)
    user.token_version += 1
    db.execute(delete(UserSession).where(UserSession.user_id == user.id))
    db.execute(delete(AccountToken).where(AccountToken.user_id == user.id, AccountToken.purpose == "reset"))
    mail = s.queue_email(db, user.email, "密碼已變更", "你的帳號密碼已變更。其他裝置的登入狀態已失效；若非本人操作請聯絡系統管理員。")
    mail.deduplication_key = f"password-changed:{user.id}:{user.token_version}"
    return token_response(db, user, settings)


def continue_session(db, user_id, claims, settings):
    r3.workflow_lock(db)
    user = db.scalar(select(User).where(User.id == user_id).with_for_update())
    if (not user.is_active or user.token_version != claims.get("ver", 0)
            or db.get(RevokedToken, claims["jti"]) is not None):
        s.fail(401, "INVALID_TOKEN", "登入已失效，請重新登入")
    check_session(db, claims, user_id, touch=False)
    row = db.get(UserSession, claims["jti"])
    if row:
        row.last_activity_at = s.utc_now()
    if claims["exp"] - datetime.now(timezone.utc).timestamp() >= settings.token_refresh_seconds:
        db.commit()
        return None
    db.add(RevokedToken(jti=claims["jti"], expires_at=datetime.fromtimestamp(claims["exp"], timezone.utc).replace(tzinfo=None)))
    if row:
        db.delete(row)
    return token_response(db, user, settings)


def confirm_grade(db, user_id, grade):
    user = db.scalar(select(User).where(User.id == user_id).with_for_update())
    if user.identity != "student":
        s.fail(409, "GRADE_CONFIRMATION_NOT_APPLICABLE", "僅學生需要確認年級")
    user.grade, user.grade_confirmed_year = grade, academic_year()
    db.commit()
    return s.user_view(db, user)


def delete_account(db, user_id, payload, claims):
    r3.workflow_lock(db)
    user = db.scalar(select(User).where(User.id == user_id).with_for_update())
    if user is None or not user.is_active:
        s.fail(401, "INVALID_TOKEN", "登入已失效，請重新登入")
    if not payload.confirm:
        s.fail(422, "ACCOUNT_DELETION_CONFIRMATION_REQUIRED", "請再次確認刪除帳號")
    verify_current_password(db, user, payload.password)
    if user.role == "admin" or db.scalar(select(UnitManager.user_id).where(UnitManager.user_id == user_id).limit(1)):
        s.fail(409, "ACCOUNT_HAS_MANAGEMENT_ROLE", "請先由系統管理員取消所有單位的管理資格")
    now = s.utc_now()
    rows = db.execute(select(Registration, Event).join(Event, Event.id == Registration.event_id)
        .where(Registration.user_id == user.id, Registration.status.in_(r3.ACTIVE))
        .order_by(Event.id).with_for_update()).all()
    locked = [dict(id=e.id, name=e.name) for r, e in rows if r.status == "registered" and not e.is_cancelled
              and e.registration_closes_at <= now < e.ends_at]
    if locked:
        s.fail(409, "ACCOUNT_HAS_LOCKED_REGISTRATIONS", "仍有已截止且尚未結束的報名，請先完成取消申請", events=locked)
    for record, event in rows:
        if not event.is_cancelled and now < event.registration_closes_at:
            r3.cancel_record(db, event, record, "帳號刪除")
    # Keep an anonymous FK target: historical attendance and immutable audit
    # records must survive, while the original mailbox can register again.
    old_email = user.email
    db.execute(delete(UserSession).where(UserSession.user_id == user.id))
    db.execute(delete(EventFollow).where(EventFollow.user_id == user.id))
    db.execute(delete(AccountToken).where(AccountToken.user_id == user.id))
    db.execute(delete(AccountRequest).where(AccountRequest.email == old_email))
    db.execute(delete(LoginThrottle).where(LoginThrottle.email == old_email))
    for mail in db.scalars(select(OutgoingEmail).where(OutgoingEmail.recipient == old_email)):
        mail.recipient = f"deleted-{user_id}@invalid"
        if mail.status != "sent":
            mail.status = "cancelled"
        mail.body = "已刪除使用者"
    user.email = f"deleted-{user_id}@invalid"
    user.name, user.password_hash = "已刪除使用者", hash_password(secrets.token_urlsafe(48))
    user.is_active, user.email_verified, user.role = False, False, "member"
    user.identity = user.department_id = user.grade = user.grade_confirmed_year = None
    user.consent_at = user.privacy_version = user.privacy_locale = None
    user.locale = "zh-TW"
    user.token_version += 1
    if db.get(RevokedToken, claims["jti"]) is None:
        db.add(RevokedToken(jti=claims["jti"], expires_at=datetime.fromtimestamp(claims["exp"], timezone.utc).replace(tzinfo=None)))
    r3.audit(db, user_id, "account.delete", user_id)
    for record in db.scalars(select(Registration).where(Registration.user_id == user_id)):
        record.cancellation_reason = None
        for item in db.scalars(select(CancellationRequest).where(CancellationRequest.registration_id == record.id)):
            item.reason = "已刪除使用者"
            item.rejection_reason = None
    db.commit()
    return dict(message="帳號已刪除", deleted=True)


def event_query(keyword=None, event_type=None, date_from=None, date_to=None,
                open_only=False, include_past=False, unit_id=None):
    now = s.utc_now()
    query = select(Event).where(Event.is_public.is_(True), Event.is_cancelled.is_(False))
    if not include_past:
        query = query.where(Event.starts_at > now)
    if keyword:
        query = query.where(*s.keyword_conditions(keyword))
    if event_type:
        query = query.where(Event.category == event_type)
    if unit_id is not None:
        query = query.where(Event.unit_id == unit_id)
    if date_from and date_from != date.min:
        start = datetime.combine(date_from, datetime.min.time(), TAIWAN).astimezone(timezone.utc).replace(tzinfo=None)
        query = query.where(Event.ends_at > start)
    if date_to:
        end = datetime.combine(date_to + timedelta(days=1), datetime.min.time(), TAIWAN).astimezone(timezone.utc).replace(tzinfo=None)
        query = query.where(Event.starts_at < end)
    if open_only:
        formal = select(func.count(Registration.id)).where(Registration.event_id == Event.id,
                    Registration.status == "registered").correlate(Event).scalar_subquery()
        waiting = select(func.count(Registration.id)).where(Registration.event_id == Event.id,
                    Registration.status == "waitlisted").correlate(Event).scalar_subquery()
        query = query.where(Event.registration_opens_at <= now, Event.registration_closes_at > now,
                            Event.starts_at > now, or_(Event.capacity.is_(None), formal < Event.capacity,
                            Event.waitlist_enabled.is_(True) & (waiting < Event.waitlist_capacity)))
    return query


def counted_query(query):
    formal = select(func.count(Registration.id)).where(Registration.event_id == Event.id,
        Registration.status == "registered").correlate(Event).scalar_subquery()
    waiting = select(func.count(Registration.id)).where(Registration.event_id == Event.id,
        Registration.status == "waitlisted").correlate(Event).scalar_subquery()
    return query.add_columns(formal.label("formal_count"), waiting.label("waiting_count"))


def summaries(db, rows, user):
    """A bounded number of queries for the whole page, including user status."""
    if not rows:
        return []
    ids = [event.id for event, _, _ in rows]
    units = {u.id: u for u in db.scalars(select(Unit).where(Unit.id.in_({e.unit_id for e, _, _ in rows})))}
    mine, positions, pending, followed = {}, {}, set(), set()
    if user:
        mine = {r.event_id: r for r in db.scalars(select(Registration).where(
            Registration.event_id.in_(ids), Registration.user_id == user.id))}
        ranking = select(Registration.id.label("id"), Registration.user_id.label("user_id"),
            func.row_number().over(partition_by=Registration.event_id,
                order_by=(Registration.waitlisted_at, Registration.id)).label("position")).where(
                    Registration.event_id.in_(ids), Registration.status == "waitlisted").subquery()
        positions = dict(db.execute(select(ranking.c.id, ranking.c.position).where(ranking.c.user_id == user.id)).all())
        pending = set(db.scalars(select(CancellationRequest.active_registration_id).where(
            CancellationRequest.active_registration_id.in_([r.id for r in mine.values()]))))
        followed = set(db.scalars(select(EventFollow.event_id).where(EventFollow.user_id == user.id,
                                                                   EventFollow.event_id.in_(ids))))
    now = s.utc_now()
    result = []
    for event, count, waiting in rows:
        record = mine.get(event.id)
        position = positions.get(record.id) if record else None
        label = None
        if user:
            label = ("取消申請審核中" if record and record.id in pending else f"候補第 {position} 位" if position
                     else r3.STATUS_LABELS.get(record.status, "未報名") if record else "未報名")
        result.append(dict(id=event.id, name=event.name, type=event.category,
            unit=dict(id=event.unit_id, name=units[event.unit_id].name), location=event.location,
            start_time=s.as_utc(event.starts_at), end_time=s.as_utc(event.ends_at), registration_count=count,
            capacity=event.capacity, status=s.event_status(event, count, now), my_registration_status=label,
            waitlist_position=position, waitlist_count=waiting, waitlist_enabled=event.waitlist_enabled,
            is_following=event.id in followed))
    return result


def list_events(db, user, keyword=None, event_type=None, date_from=None, date_to=None, limit=30, offset=0,
                open_only=False, include_past=False, unit_id=None):
    query = event_query(keyword, event_type, date_from, date_to, open_only, include_past, unit_id)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    order = (Event.starts_at.desc(), Event.id.desc()) if include_past else (Event.starts_at, Event.id)
    rows = db.execute(counted_query(query).order_by(*order).offset(offset).limit(limit)).all()
    return summaries(db, rows, user), total


def calendar(db, user, month, keyword=None, event_type=None, unit_id=None, include_past=False, open_only=False):
    first = date(month.year, month.month, 1)
    following = date(first.year + (first.month == 12), first.month % 12 + 1, 1)
    start = datetime.combine(first, datetime.min.time(), TAIWAN).astimezone(timezone.utc).replace(tzinfo=None)
    end = datetime.combine(following, datetime.min.time(), TAIWAN).astimezone(timezone.utc).replace(tzinfo=None)
    query = event_query(keyword, event_type, open_only=open_only, include_past=include_past, unit_id=unit_id)
    rows = db.execute(counted_query(query.where(Event.starts_at >= start, Event.starts_at < end))
                      .order_by(Event.starts_at, Event.id)).all()
    days = defaultdict(list)
    for item in summaries(db, rows, user):
        day = item["start_time"].astimezone(TAIWAN).date().isoformat()
        days[day].append(item)
    return [dict(date=day, count=len(items), events=items) for day, items in sorted(days.items())]


def follow(db, event_id, user_id, enabled):
    event = r3.lock_events(db, [event_id])[event_id]
    if not event.is_public:
        s.fail(404, "EVENT_NOT_FOUND", "找不到活動")
    row = db.get(EventFollow, (user_id, event_id))
    if enabled:
        if event.is_cancelled or s.utc_now() >= event.registration_opens_at or s.utc_now() >= event.starts_at:
            s.fail(409, "FOLLOW_NOT_ALLOWED", "僅可關注尚未開放報名的活動")
        if row is None:
            db.add(EventFollow(user_id=user_id, event_id=event_id, created_at=s.utc_now()))
    elif row is not None:
        db.delete(row)
    db.commit()
    return dict(event_id=event_id, is_following=enabled)


def notify_followers(db, event, cancelled=False):
    count = 0
    for row, user in db.execute(select(EventFollow, User).join(User, User.id == EventFollow.user_id)
                               .where(EventFollow.event_id == event.id, EventFollow.notified_at.is_(None))):
        if not user.is_active or not user.email_verified:
            continue
        label = "活動已取消" if cancelled else "報名已開放"
        body = f"活動：{event.name}\n地點：{event.location}\n時間：{s.change_display(event.starts_at)}\n"
        body += f"報名開始：{s.change_display(event.registration_opens_at)}\n"
        body += f"取消原因：{event.cancellation_reason}" if cancelled else f"報名截止：{s.change_display(event.registration_closes_at)}"
        settings = db.info.get("settings")
        body += f"\n活動詳情：{settings.public_base_url if settings else ''}/events/{event.id}"
        subject = f"{label}：{event.name}"
        if user.locale == "en":
            subject = f"{'Event cancelled' if cancelled else 'Registration is open'}: {event.name}"
            body = f"Event: {event.name}\nLocation: {event.location}\nTime: {s.change_display(event.starts_at)}\n"
            body += f"Registration opens: {s.change_display(event.registration_opens_at)}\n"
            body += f"Cancellation reason: {event.cancellation_reason}" if cancelled else f"Registration deadline: {s.change_display(event.registration_closes_at)}"
            body += f"\nEvent details: {settings.public_base_url if settings else ''}/events/{event.id}"
        key = f"follow-{'cancel' if cancelled else 'open'}:{event.id}:{user.id}"
        existing = db.scalar(select(OutgoingEmail).where(OutgoingEmail.deduplication_key == key))
        if existing and existing.status == "sent":
            row.notified_at = s.utc_now()
            continue
        mail = existing or OutgoingEmail(recipient=user.email, subject=subject, body=body,
            created_at=s.utc_now(), next_attempt_at=s.utc_now(), kind="follow_cancel" if cancelled else "follow_open",
            deduplication_key=key,
            event_start_at=event.registration_opens_at)
        if existing:
            mail.status, mail.next_attempt_at, mail.attempts = "pending", s.utc_now(), 0
            mail.subject, mail.body, mail.event_start_at = subject, body, event.registration_opens_at
        db.add(mail)
        row.notified_at = s.utc_now()
        count += 1
    return count


def process_follows(sessions, settings):
    with sessions() as db:
        r3.workflow_lock(db)
        now = s.utc_now()
        events = db.scalars(select(Event).where(Event.is_public.is_(True),
            Event.id.in_(select(EventFollow.event_id).where(EventFollow.notified_at.is_(None))),
            Event.is_cancelled.is_(False), Event.registration_opens_at <= now,
            Event.registration_closes_at > now, Event.starts_at > now).order_by(Event.id)).all()
        count = sum(notify_followers(db, event) for event in events)
        db.commit()
        return count


def refresh_follow_schedule(db, event):
    """Move an already-queued, unsent notice without creating another key."""
    mails = db.scalars(select(OutgoingEmail).where(OutgoingEmail.kind == "follow_open",
        OutgoingEmail.deduplication_key.like(f"follow-open:{event.id}:%"),
        OutgoingEmail.status == "pending")).all()
    settings = db.info.get("settings")
    for mail in mails:
        user_id = int(mail.deduplication_key.rsplit(":", 1)[1])
        user = db.get(User, user_id)
        if not user:
            continue
        mail.event_start_at = event.registration_opens_at
        mail.next_attempt_at = max(s.utc_now(), event.registration_opens_at)
        url = f"{settings.public_base_url if settings else ''}/events/{event.id}"
        if user.locale == "en":
            mail.subject = f"Registration is open: {event.name}"
            mail.body = (f"Event: {event.name}\nLocation: {event.location}\nTime: {s.change_display(event.starts_at)}\n"
                f"Registration opens: {s.change_display(event.registration_opens_at)}\n"
                f"Registration deadline: {s.change_display(event.registration_closes_at)}\nEvent details: {url}")
        else:
            mail.subject = f"報名已開放：{event.name}"
            mail.body = (f"活動：{event.name}\n地點：{event.location}\n時間：{s.change_display(event.starts_at)}\n"
                f"報名開始：{s.change_display(event.registration_opens_at)}\n"
                f"報名截止：{s.change_display(event.registration_closes_at)}\n活動詳情：{url}")


def follow_mail_is_current(db, mail):
    if mail.kind not in ("follow_open", "follow_cancel"):
        return True
    _, event_id, user_id = mail.deduplication_key.split(":")
    event, user = db.get(Event, int(event_id)), db.get(User, int(user_id))
    row = db.get(EventFollow, (int(user_id), int(event_id)))
    if not event or not user or not row or not user.is_active or not user.email_verified:
        return False
    if mail.kind == "follow_cancel":
        return event.is_cancelled
    return bool(event.is_public and not event.is_cancelled and event.registration_opens_at == mail.event_start_at
                and event.registration_opens_at <= s.utc_now() < min(event.registration_closes_at, event.starts_at))
