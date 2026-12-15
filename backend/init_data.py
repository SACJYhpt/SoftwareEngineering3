"""System initialization (SRD FR-01-12): first admin, units, event types.

    python init_data.py                 # base data; admin password from INIT_ADMIN_PASSWORD or generated
    python init_data.py --demo          # also MVP test accounts and sample events (development only)
    python init_data.py --demo --reset  # drop and recreate all tables first (development only)

Re-running never duplicates rows and never changes existing passwords or event dates.
"""
import argparse
import os
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import select

from app.config import Settings
from app.database import Base, build_database, schema_is_current
from app.models import (CancellationRequest, Event, EventType, OrganizerAcknowledgement,
                        PublishedDocument, Registration, Unit, UnitManager, User)
from app.security import hash_password
from app.services import utc_now

# Academic units by college, as listed on https://www.ntou.edu.tw/academics (學術單位一覽表).
# Registration lists them in this order, so units of one college stay together.
ACADEMIC_UNITS = [
    # 海運暨管理學院
    "商船學系", "航運管理學系", "運輸科學系", "輪機工程學系", "海洋觀光管理學士學位學程",
    "海洋經營管理學士學位學程", "永續發展碩士在職學位學程",
    # 生命科學院
    "食品科學系", "水產養殖學系", "生命科學暨生物科技學系", "海洋生物研究所", "食品安全與風險管理研究所",
    "海洋生物科技博士學位學程", "海洋生物科技學士學位學程",
    # 海洋科學與資源學院
    "環境生物與漁業科學學系", "海洋環境資訊系", "地球科學研究所", "海洋事務與資源管理研究所",
    "海洋環境與生態研究所", "海洋資源與環境變遷博士學位學程",
    # 工學院
    "機械與機電工程學系", "系統工程暨造船學系", "河海工程學系", "海洋工程科技博士學位學程", "海洋工程科技學士學位學程",
    # 電機資訊學院
    "電機工程學系", "資訊工程學系", "通訊與導航工程學系", "光電與材料科技學系",
    # 人文社會科學院
    "應用經濟研究所", "教育研究所", "海洋文化研究所", "應用英語研究所", "海洋文創設計產業學士學位學程",
    "師資培育中心", "華語中心",
    # 海洋法律與政策學院
    "海洋法律研究所", "海洋法政學士學位學程", "海洋政策碩士學位學程",
    # 國際學院
    "海洋生物科技及環境生態永續國際碩士學位學程", "應用人工智慧國際碩士學位學程",
    # 共同教育中心 (語文、博雅、體育教育組的教師)
    "共同教育中心",
]
# Administrative units, as listed in the school's 分層負責明細表 (人事室).
OFFICES = [
    "教務處", "研究發展處", "學生事務處", "總務處", "圖書暨資訊處", "國際事務處", "秘書室", "人事室",
    "主計室", "體育室", "職業安全衛生中心", "產學營運總中心", "馬祖行政處", "社會責任實踐與永續發展中心",
]
# Clubs are created by the system administrator as needed; these exist for the demo.
DEMO_CLUBS = ["吉他社", "熱舞社", "學生會"]
UNITS = ([(name, "department") for name in ACADEMIC_UNITS] + [(name, "office") for name in OFFICES]
         + [(name, "club") for name in DEMO_CLUBS])
EVENT_TYPES = ["講座", "工作坊", "參訪", "比賽", "迎新", "社團活動", "志工服務", "其他"]
DEMO_PASSWORD = "DemoOnly!2026"
# email, name, role, identity, department, grade, managed units
DEMO_USERS = [
    ("admin@demo.ntou.edu.tw", "示範系統管理員", "admin", "staff", "圖書暨資訊處", None, []),
    ("manager@demo.ntou.edu.tw", "示範管理者 (資工系)", "manager", "teacher", "資訊工程學系", None, ["資訊工程學系"]),
    ("multi@demo.ntou.edu.tw", "示範管理者 (兩個社團)", "manager", "student", "資訊工程學系", 3, ["吉他社", "學生會"]),
    ("student1@demo.ntou.edu.tw", "示範學生一", "member", "student", "資訊工程學系", 1, []),
    ("student2@demo.ntou.edu.tw", "示範學生二", "member", "student", "電機工程學系", 3, []),
    ("student3@demo.ntou.edu.tw", "示範學生三", "member", "student", "航運管理學系", 4, []),
    ("grad@demo.ntou.edu.tw", "示範研究生", "member", "student", "海洋生物研究所", 5, []),
    ("teacher@demo.ntou.edu.tw", "示範教師", "member", "teacher", "機械與機電工程學系", None, []),
    ("staff@demo.ntou.edu.tw", "示範行政人員", "member", "staff", "學生事務處", None, []),
]
# name, unit, capacity, registration opens (days from now), closes (days from now)
DEMO_UPCOMING_EVENTS = [
    ("[示範] Python 入門講座", "資訊工程學系", 20, -1, 2),
    ("[示範] 最後一個名額", "資訊工程學系", 1, -1, 2),
    ("[示範] 不限名額交流會", "資訊工程學系", None, -1, 2),
    ("[示範] 報名尚未開始", "資訊工程學系", 20, 1, 2),
    ("[示範] 報名已截止", "資訊工程學系", 20, -2, -1),
    ("[示範] 已額滿參訪", "資訊工程學系", 1, -1, 2),
    ("[示範] 吉他社迎新茶會", "吉他社", 30, -1, 2),
]
DEMO_LIVE_EVENT_NAME = "[示範] 今日現場報到工作坊"
DEMO_ENDED_EVENT_NAME = "[示範] 昨日已結束海洋科技講座"
DEMO_CLOSED_EVENT_NAME = "[示範] 報名已截止"
DEMO_EVENTS = DEMO_UPCOMING_EVENTS + [
    (DEMO_LIVE_EVENT_NAME, "資訊工程學系", 25, -3, 0),
    (DEMO_ENDED_EVENT_NAME, "資訊工程學系", 30, -6, -2),
]
TAIWAN = timezone(timedelta(hours=8))


def ensure_units(db, demo=False):
    units = {}
    for name, kind in UNITS:
        if kind == "club" and not demo:
            continue
        unit = db.scalar(select(Unit).where(Unit.name == name))
        if unit is None:
            unit = Unit(name=name, kind=kind)
            db.add(unit)
            db.flush()
        units[name] = unit
    return units


def ensure_base(db, admin_email, admin_password, development=False):
    ensure_units(db)
    if development:
        ensure_documents(db)
    for name in EVENT_TYPES:
        if db.scalar(select(EventType).where(EventType.name == name)) is None:
            db.add(EventType(name=name))
    if db.scalar(select(User).where(User.role == "admin")) is None:
        generated = admin_password is None
        password = admin_password or secrets.token_urlsafe(12)
        db.add(User(email=admin_email, name="系統管理員", role="admin", identity="staff",
                    password_hash=hash_password(password), email_verified=True))
        if generated:
            print(f"已建立系統管理員 {admin_email}，臨時密碼：{password}（只顯示這一次，請妥善保存）")
        else:
            print(f"已建立系統管理員 {admin_email}")


DOCUMENT_DRAFTS = Path(__file__).resolve().parent / "docs" / "文件初版"
DOCUMENT_FILES = {"privacy": "個資告知.txt", "organizer": "主辦規範.txt", "faq": "常見問題.txt"}
ENGLISH_DOCUMENT_DRAFTS = {
    "privacy": (
        "[Draft for local development — approve official text in /admin before release]\n"
        "NTOU Event Registration System — Personal Data Collection and Use Notice\n\n"
        "1. Collector: National Taiwan Ocean University (NTOU) Event Registration System.\n"
        "2. Purpose: Campus account registration, school email verification, event registration, "
        "waitlist & attendance management, event change notifications, and system security/backups.\n"
        "3. Categories of Personal Data: Name, school email (@ntou.edu.tw), identity (student/teacher/staff), "
        "department or administrative office, grade (students only), irreversible password hash, "
        "registration/attendance records, and consent version/timestamp.\n"
        "4. Retention & Recipients: Retained while your account remains active. Event rosters are visible "
        "only to authorized managers of the organizing unit and system administrators for official duties.\n"
        "5. Your Rights: You may view, update your profile/password, or request account deletion under system rules. "
        "Contact the system administrator via your school email for identity corrections.\n"
        "6. Effect of Non-Consent: Declining this notice prevents account registration and event sign-up, "
        "while public event browsing remains available."
    ),
    "faq": (
        "[Draft for local development — keep aligned with active system rules]\n\n"
        "[Registration & Verification]\n"
        "Q: Who can sign up?\n"
        "A: NTOU school email addresses (@ntou.edu.tw and subdomains). Complete email verification within 24 hours before signing in.\n\n"
        "Q: What is the password policy?\n"
        "A: At least 8 characters containing both letters and digits. Five consecutive failed logins lock the email for 10 minutes.\n\n"
        "[Events, Waitlist & Cancellation]\n"
        "Q: How do registration and waitlists work?\n"
        "A: You can register during the open window if you meet eligibility rules and have no time conflicts. "
        "When an event with waitlist enabled is full, you can join the waitlist for automatic promotion before the deadline.\n\n"
        "Q: How do I cancel a registration?\n"
        "A: Before the registration deadline, cancel directly on the event page. After the deadline (and before the event starts), "
        "submit a cancellation request for the organizer to review (auto-approved if unreviewed for 72 hours or by event start).\n\n"
        "[My Events & Check-in]\n"
        "Q: Where can I see my upcoming events and attendance history?\n"
        "A: Sign in and open 'My Events' to view upcoming registrations/waitlists and past attendance records."
    ),
}


def ensure_documents(db):
    # First drafts (docs/文件初版) describe actual R2 behavior; the team must approve and
    # publish its own versions in /admin before a real release.
    contents = {kind: (DOCUMENT_DRAFTS / name).read_text(encoding="utf-8").strip()
                for kind, name in DOCUMENT_FILES.items()}
    for kind, content in contents.items():
        english = ENGLISH_DOCUMENT_DRAFTS.get(kind)
        existing = db.scalar(select(PublishedDocument).where(PublishedDocument.kind == kind)
                             .order_by(PublishedDocument.version.desc()).limit(1))
        if existing is None:
            db.add(PublishedDocument(kind=kind, version=1, content=content, content_en=english, published_at=utc_now()))
        elif existing.content_en is None and english is not None:
            existing.content_en = english
    db.flush()


def ensure_demo_registration(db, user_id, event_id, **fields):
    record = db.scalar(select(Registration).where(Registration.user_id == user_id, Registration.event_id == event_id))
    if record is None:
        record = Registration(user_id=user_id, event_id=event_id, **fields)
        db.add(record)
        db.flush()
    return record


def ensure_demo(db, units):
    now = utc_now()
    people = {}
    for email, name, role, identity, department, grade, managed in DEMO_USERS:
        user = db.scalar(select(User).where(User.email == email))
        if user is None:
            user = User(email=email, name=name, role=role, identity=identity, grade=grade,
                        department_id=units[department].id, password_hash=hash_password(DEMO_PASSWORD), email_verified=True)
            db.add(user)
            db.flush()
        people[email] = user
        for unit_name in managed:
            if db.get(UnitManager, (user.id, units[unit_name].id)) is None:
                db.add(UnitManager(user_id=user.id, unit_id=units[unit_name].id))
    owner = {"資訊工程學系": people["manager@demo.ntou.edu.tw"], "吉他社": people["multi@demo.ntou.edu.tw"]}
    events_by_name = {}
    for name, unit_name, capacity, opens_days, closes_days in DEMO_UPCOMING_EVENTS:
        event = db.scalar(select(Event).where(Event.name == name))
        if event is None:
            closes_at = now + timedelta(days=closes_days)
            event = Event(unit_id=units[unit_name].id, owner_id=owner[unit_name].id, name=name,
                          category="迎新" if "迎新" in name else "講座", location="海大資訊工程學系館",
                          description="僅供本機報名功能展示。", contact_information="events@demo.ntou.edu.tw",
                          notes="資料以建立當下的時間產生。", capacity=capacity,
                          starts_at=now + timedelta(days=3), ends_at=now + timedelta(days=3, hours=2),
                          registration_opens_at=now + timedelta(days=opens_days),
                          registration_closes_at=closes_at,
                          deadline_settled_at=closes_at if closes_days < 0 else None)
            db.add(event)
            db.flush()
        if "已額滿" in name:
            ensure_demo_registration(db, people["student2@demo.ntou.edu.tw"].id, event.id,
                                     registered_at=now, revision=1)
        events_by_name[name] = event
        print(f"活動 {event.id}: {event.name}")

    # Compute dynamic Taiwan-local day boundaries so live check-in & post-event attendance work at any hour.
    now_tw = now.replace(tzinfo=timezone.utc).astimezone(TAIWAN)
    today_start = datetime.combine(now_tw.date(), datetime.min.time(), TAIWAN).astimezone(timezone.utc).replace(tzinfo=None)
    today_end = max(today_start + timedelta(hours=23, minutes=59), now + timedelta(hours=1))

    # Scenario 1: Today's ongoing event for live check-in & undo check-in (1 unrecorded, 1 present).
    live_event = db.scalar(select(Event).where(Event.name == DEMO_LIVE_EVENT_NAME))
    if live_event is None:
        live_closes = today_start - timedelta(hours=1)
        live_event = Event(
            unit_id=units["資訊工程學系"].id, owner_id=owner["資訊工程學系"].id, name=DEMO_LIVE_EVENT_NAME,
            category="工作坊", location="海大電資大樓 B101 教室",
            description="供現場展示當日報到與撤銷報到功能。", contact_information="events@demo.ntou.edu.tw",
            notes="活動當日開放現場報到。", capacity=25,
            starts_at=today_start, ends_at=today_end,
            registration_opens_at=today_start - timedelta(days=3), registration_closes_at=live_closes,
            check_in_used=True, deadline_settled_at=live_closes,
        )
        db.add(live_event)
        db.flush()
    ensure_demo_registration(
        db, people["student1@demo.ntou.edu.tw"].id, live_event.id,
        registered_at=live_event.starts_at - timedelta(days=2),
        status="registered", attendance_status="unrecorded", checked_in_at=None, revision=1,
    )
    ensure_demo_registration(
        db, people["student3@demo.ntou.edu.tw"].id, live_event.id,
        registered_at=live_event.starts_at - timedelta(days=2) + timedelta(minutes=10),
        status="registered", attendance_status="present", checked_in_at=now, revision=1,
    )
    print(f"活動 {live_event.id}: {live_event.name}")

    # Scenario 2: Yesterday's ended event for attendance history & 7-day post-event attendance correction.
    ended_event = db.scalar(select(Event).where(Event.name == DEMO_ENDED_EVENT_NAME))
    if ended_event is None:
        yesterday_start = today_start - timedelta(days=1)
        ended_starts = yesterday_start + timedelta(hours=14)
        ended_ends = yesterday_start + timedelta(hours=16)
        ended_closes = ended_starts - timedelta(days=1)
        ended_event = Event(
            unit_id=units["資訊工程學系"].id, owner_id=owner["資訊工程學系"].id, name=DEMO_ENDED_EVENT_NAME,
            category="講座", location="海大行政大樓第一演講廳",
            description="供現場展示個人歷史紀錄與結束後 7 天內出席修正。", contact_information="events@demo.ntou.edu.tw",
            notes="已結束活動示範資料。", capacity=30,
            starts_at=ended_starts, ends_at=ended_ends,
            registration_opens_at=ended_starts - timedelta(days=5), registration_closes_at=ended_closes,
            check_in_used=True, deadline_settled_at=ended_closes, attendance_settled_at=ended_ends,
        )
        db.add(ended_event)
        db.flush()
    ensure_demo_registration(
        db, people["student1@demo.ntou.edu.tw"].id, ended_event.id,
        registered_at=ended_event.starts_at - timedelta(days=3),
        status="registered", attendance_status="present",
        checked_in_at=ended_event.starts_at + timedelta(minutes=5), revision=1,
    )
    ensure_demo_registration(
        db, people["student2@demo.ntou.edu.tw"].id, ended_event.id,
        registered_at=ended_event.starts_at - timedelta(days=2),
        status="registered", attendance_status="absent", checked_in_at=None, revision=1,
    )
    print(f"活動 {ended_event.id}: {ended_event.name}")

    # Scenario 3: Pending cancellation request on a past-deadline event for 3-table JOIN review page.
    closed_event = events_by_name[DEMO_CLOSED_EVENT_NAME]
    closed_reg = ensure_demo_registration(
        db, people["grad@demo.ntou.edu.tw"].id, closed_event.id,
        registered_at=closed_event.registration_opens_at + timedelta(hours=2),
        status="registered", attendance_status="unrecorded", revision=1,
    )
    existing_request = db.scalar(select(CancellationRequest).where(CancellationRequest.registration_id == closed_reg.id))
    if existing_request is None and closed_reg.status == "registered":
        submitted_at = max(closed_event.registration_closes_at + timedelta(minutes=10), now - timedelta(hours=1))
        db.add(CancellationRequest(
            registration_id=closed_reg.id,
            active_registration_id=closed_reg.id,
            reason="實驗室臨時指派海上觀測任務，無法出席，懇請核准取消報名。",
            status="pending",
            submitted_at=submitted_at,
            auto_approve_at=min(submitted_at + timedelta(hours=72), closed_event.starts_at),
        ))


def main(argv=None):
    parser = argparse.ArgumentParser(description="初始化系統資料 (FR-01-12)")
    parser.add_argument("--demo", action="store_true", help="另建立 MVP 驗收用的測試帳號與示範活動 (僅限 development)")
    parser.add_argument("--reset", action="store_true", help="先刪除並重建所有資料表 (僅限 development)")
    args = parser.parse_args(argv)
    settings = Settings.from_env()
    if (args.demo or args.reset) and settings.app_env != "development":
        raise SystemExit("--demo 與 --reset 只能在 APP_ENV=development 使用。")
    engine, sessions = build_database(settings.database_url)
    try:
        if args.reset:
            Base.metadata.drop_all(engine)
        elif not schema_is_current(engine):
            raise SystemExit("資料庫的資料表結構是舊版。開發環境請加上 --reset 重建；正式環境請先執行 migration。")
        Base.metadata.create_all(engine)
        admin_email = os.getenv("INIT_ADMIN_EMAIL", "admin@ntou.edu.tw").strip().lower()
        with sessions.begin() as db:
            if args.demo:
                # Demo accounts first: the base step then finds the demo admin and creates no second admin.
                ensure_demo(db, ensure_units(db, demo=True))
            ensure_base(db, admin_email, os.getenv("INIT_ADMIN_PASSWORD"), settings.app_env == "development")
            if args.demo:
                document = db.scalar(select(PublishedDocument).where(PublishedDocument.kind == "organizer")
                                     .order_by(PublishedDocument.version.desc()).limit(1))
                # Only simulated demo accounts get seeded acknowledgements.
                for email, *_ in DEMO_USERS:
                    user = db.scalar(select(User).where(User.email == email))
                    if db.get(OrganizerAcknowledgement, (user.id, document.id)) is None:
                        db.add(OrganizerAcknowledgement(user_id=user.id, document_id=document.id, acknowledged_at=utc_now()))
    finally:
        engine.dispose()
    print("初始化完成。重跑不會刪除或重複建立資料。")
    if args.demo:
        print("示範帳號密碼皆為 " + DEMO_PASSWORD + "（僅供本機；勿將含示範帳號的資料庫部署上線）")


if __name__ == "__main__":
    main()
