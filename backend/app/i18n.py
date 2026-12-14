"""English system labels. Event names, locations and organizer input stay intact."""
import re

from sqlalchemy import select

from .models import User

TEXT = {
    "歡迎來到海大活動報名系統 API": "Welcome to the NTOU event registration API.",
    "登入已失效，請重新登入": "Your session has expired. Please sign in again.",
    "閒置已達 30 分鐘，請重新登入": "You have been idle for 30 minutes. Please sign in again.",
    "請先登入": "Please sign in first.", "權限不足": "You do not have permission to perform this action.",
    "帳號或密碼錯誤": "Incorrect email or password.", "請先完成信箱驗證": "Please verify your email first.",
    "目前密碼不正確": "The current password is incorrect.", "新密碼不可與目前密碼相同": "Choose a different new password.",
    "請再次確認刪除帳號": "Please confirm account deletion.",
    "仍有已截止且尚未結束的報名，請先完成取消申請": "A registration has closed for an unfinished event. Complete its cancellation request first.",
    "系統管理員請先安排帳號交接": "Administrators must arrange an account handover first.",
    "僅學生需要確認年級": "Only students need to confirm their grade.",
    "僅可關注尚未開放報名的活動": "You can only follow events before registration opens.",
    "英文文件尚未發布": "The English document has not been published yet.",
    "開始日期不得晚於結束日期": "The start date must not be later than the end date.",
    "結束日期超出範圍": "The end date is out of range.",
    "找不到活動": "Event not found.", "活動已取消": "Event cancelled", "活動取消": "Event cancellation",
    "報名已開放": "Registration is open", "已報名": "Registered", "未報名": "Not registered",
    "已取消報名": "Registration cancelled", "已取消": "Cancelled", "取消報名": "Cancel registration",
    "候補略過": "Waitlist promotion skipped", "遞補成功": "Promoted from waitlist", "未獲遞補": "Not promoted",
    "活動異動": "Event updated", "活動前一天提醒": "Event reminder (24 hours)",
    "報名成功": "Registration successful", "報名已截止": "Registration has closed",
    "活動已開始": "The event has started", "報名尚未開始": "Registration has not opened yet",
    "名額已滿": "The event is full", "名額與候補皆已額滿": "The event and waitlist are full",
    "帳號已刪除": "Account deleted", "本人取消": "Cancelled by participant", "帳號刪除": "Account deletion",
    "改期後取消": "Cancelled after rescheduling", "已移出名單": "Removed from roster",
    "確認改報名": "Registration switched after confirmation",
    "已被移出名單": "Removed from roster",
    "與同單位活動時間重疊，確認後可儲存": "This overlaps another event from the same unit. Confirm to save.",
    "與既有報名或候補活動撞期，請選擇取消本次或確認改報名": "This conflicts with a registration or waitlist entry. Cancel this action or confirm a switch.",
    "新活動已額滿，改報名將放棄原活動的正式名額並改為候補，且不保證遞補": "The new event is full. Switching gives up your confirmed place for a waitlist entry; promotion is not guaranteed.",
    "原報名狀態已改變，請重新確認": "The original registration status changed. Please review it again.",
    "請確認後取消": "Please confirm cancellation.",
    "審核期間仍保有報名義務，其他活動可能額滿": "Your registration remains binding during review. Other events may fill up.",
    "身分別不符": "Identity does not meet the requirements", "系所／單位不符": "Department does not meet the requirements",
    "年級不符": "Grade does not meet the requirements", "帳號須已驗證且啟用": "The account must be active and verified",
    "與既有報名／候補撞期": "Conflicts with another registration or waitlist entry",
    "報名已截止，之後不再遞補。": "Registration has closed. There will be no further waitlist promotions.",
    "已成為正式報名者。可於 ": "You now have a confirmed place. Cancel before ",
    " 前至活動詳情取消報名。": " on the event details page.",
    "以下為修改前後差異（台灣時間）：": "Changes (before and after; Taiwan time):",
    "新時間與下列已報名活動衝突（系統不自動取消）：": "The new time conflicts with these registered events (no automatic cancellation):",
    "注意事項：": "Notes: ", "取消期限：": "Cancellation deadline: ",
    "；截止後請申請取消。": "; submit a cancellation request after the deadline.",
    "取消／申請入口：": "Cancellation / request link: ",
    "須登入本人帳號並二次確認；審核期間仍保有報名義務。": "Sign in to your own account and confirm. Your registration remains binding during review.",
    "取消申請即將自動核准": "Cancellation request will be approved automatically",
    "取消申請已核准": "Cancellation request approved", "取消申請被拒絕": "Cancellation request rejected",
    "取消申請已拒絕": "Cancellation request rejected",
    "取消申請已自動核准": "Cancellation request automatically approved",
    "信箱驗證": "Verify your email", "重設密碼": "Reset your password", "密碼已變更": "Password changed",
    "你的帳號密碼已變更。其他裝置的登入狀態已失效；如非本人操作，請立即重設密碼。":
        "Your password has changed and other sessions have been invalidated. If this was not you, reset your password immediately.",
    "你的帳號密碼已變更。其他裝置的登入狀態已失效；若非本人操作請聯絡系統管理員。":
        "Your password has changed and other sessions have been invalidated. If this was not you, contact the system administrator.",
    "請開啟 ": "Open ", "有效期限：": "Expires: ", "（台灣時間）": " (Taiwan time)",
    "註冊成功，請完成信箱驗證": "Account created. Please verify your email.",
    "若此信箱符合條件，將收到操作連結": "If the email is eligible, an action link will be sent.",
    "信箱驗證完成": "Email verified.", "密碼已重設，請重新登入": "Password reset. Please sign in again.",
    "請稍後再試": "Please try again later.", "僅限學校信箱": "Please use a school email address.",
    "請先同意個資告知事項": "Please accept the privacy notice first.",
    "個資告知已更新，請重新確認": "The privacy notice has changed. Please review it again.",
    "此信箱已註冊": "This email is already registered.", "連結已失效": "This link is no longer valid.",
    "開始時間": "Start time", "結束時間": "End time", "地點": "Location", "報名截止": "Registration deadline",
    "報名開始": "Registration opens", "名額上限": "Capacity", "聯絡方式": "Contact", "活動名稱": "Event name",
    "活動描述": "Description", "身分別": "Identity", "系所／單位": "Department / unit", "年級": "Grade",
    "不限": "Unrestricted", "無": "None",
}


def system_text(text):
    """Translate a system-generated string; never call on organizer content."""
    for source in sorted(TEXT, key=len, reverse=True):
        text = text.replace(source, TEXT[source])
    text = re.sub(r"候補第 (\d+) 位", r"Waitlist position \1", text)
    text = re.sub(r"已加入候補，目前第 (\d+) 位", r"Joined waitlist at position \1", text)
    return text


def localize_mail(db, recipient, subject, body):
    user = db.scalar(select(User).where(User.email == recipient))
    if user is None or user.locale != "en":
        return subject, body
    # Account/security notifications have no organizer prose. Other messages
    # are built explicitly at their source to avoid translating event content.
    if subject in ("信箱驗證", "重設密碼", "密碼已變更"):
        return system_text(subject), system_text(body)
    return subject, body


def registration_mail(user, event, label, detail, url, chinese_body, english_detail=None):
    if user.locale != "en":
        return f"{label}：{event.name}", chinese_body
    from . import services as s
    return (f"{system_text(label)}: {event.name}",
            f"Event: {event.name}\nTime: {s.change_display(event.starts_at)} - {s.change_display(event.ends_at)}"
            f"\nLocation: {event.location}\nStatus: {system_text(label)}\n{system_text(detail) if english_detail is None else english_detail}\nEvent details: {url}")
