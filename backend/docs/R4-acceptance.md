# R4 契約修正與驗收清單

依據：2026-12-11 提供的 SRD v0.8、SDD v0.4，以及 Trello 匯出。

原版 `80e2e77` 以 14 項針對性檢查確認有契約不符；原測試數字不能代表對齊團隊需求。依使用者指示，修正已帶到組員最新分支 `fix/srd-v07-alignment` 的 `team-r3-backend` 工作目錄，基底 `34b3a2f`；備份提交 `e92d9b2` 保留供比對。

目前狀態：R4 後端範圍已完成本機驗證。完整回歸 345 passed、1 skipped；最後追加／重跑契約與英文信件 26 passed（兩批有重疊，不相加）。本機 HTTP 壓測 1,000 活動／50 併發／500 請求，p95 首頁 0.279 秒、詳情 0.198 秒，零錯誤。

勾選表示後端實作、檔案審查與對應自動化檢查完成；保留未勾選的項目包含前端操作、手機呈現或跨端共同驗收，並非遺漏後端。沒有在 Trello 網站代替組員勾選或發送訊息。

契約來源：`docs/SRD-v0_8.md`、`docs/SDD-v0_4.md`。獨立契約測試：`backend/tests/test_r4_contract.py`；R3 回歸測試保留。

## [R4] 後端：整理活動列表 API 為可組合的參數

來源：https://trello.com/c/L2QjSpXZ

**Task**

- [x] 盤點目前 R2 的搜尋 API 已有的參數（關鍵字、類型、日期）
- [x] GET /events 新增選填參數 open_only（B06）、include_past（B14）、unit_id（B10）；月曆另開 GET /events/calendar?year=&month=（B13），其餘篩選參數與 /events 相同（B07「符合資格」未排定，不預留）
- [x] 所有條件以 AND 組合，沒帶的參數不影響結果；已取消的活動一律排除（含月曆、單位列表與已結束查詢）
- [x] 不改變現有首頁與搜尋的結果（回歸）
- [x] 一次查詢帶出正式人數與候補人數，避免每個活動各查一次
- [x] 確認效能（NFR-01-01：1,000 筆活動、50 人同時，95% 在 3 秒內）
- [x] 寫好 API 參數說明，讓前端知道可以帶哪些參數

## ER-US-B16 English interface第一部分

來源：https://trello.com/c/BNeQZwct

**Task**

- [x] 已決定（SDD v0.4 錯誤碼總表）：業務錯誤一律回傳 {"detail": {"code": "錯誤碼", "message": "中文訊息", ...附加欄位}}，前端依 code 從語系檔取得中英文訊息；訊息需要的變數（例：retry_after_minutes、衝突活動名稱）放在 detail 的附加欄位，message 保留中文
- [x] 後端：實作共用的錯誤回傳函式（輸入代碼與參數，輸出約定的格式）
- [x] 後端：挑一個現有錯誤（例如登入失敗）改成新格式，作為範例
- [x] 文件：把格式寫成簡短說明（或確認 API 文件已顯示）交給前端
- [ ] 測試：範例字串與範例訊息切換中、英文都能正確顯示，且新增一個字串只需修改語系檔 **（後端相關檢查已完成；前端／跨端呈現待共同驗收。）**

## ER-US-A06 Auto logout when idle

來源：https://trello.com/c/VkATNJUU

**Task**

- [x] 後端：閒置判斷以伺服器為準：登入時建立 user_sessions 列；每次通過驗證的請求，last_activity_at 距今超過 60 秒才更新；距今超過 30 分鐘則撤銷該 jti、刪除該列並回傳 401 SESSION_IDLE_TIMEOUT（閒置時間設定可調，供自動化測試）
- [x] 後端：POST /auth/keepalive 更新 last_activity_at；Token 剩餘不到 10 分鐘時撤銷舊 jti 並回傳新 Token (200)，否則回傳 204
- [x] 後端：閒置登出時使該憑證失效（沿用 A05 的 revoked_tokens）
- [x] 測試：閒置超過 30 分鐘後呼叫 API 被拒絕、操作會重設計時、提示出現時選繼續使用可延續、分頁休眠後仍被伺服器登出（可用調短的閒置時間設定自動化測試）
- [x] 後端：閒置登出被拒絕的訊息使用訊息代碼（來自 B16）

## ER-US-A09 Change password

來源：https://trello.com/c/pozxQxc8

**Task**

- [x] 測試：正確修改並收到信、目前密碼錯誤被拒、另一個裝置的舊憑證打 API 被拒、新密碼不符規則被拒、本裝置不被登出
- [x] 後端：PATCH /me/password（需登入、需驗證目前密碼）
- [x] 後端：新密碼規則驗證（至少 8 碼、含英文字母與數字），與 A01 共用同一個驗證函式
- [x] 後端：修改成功後 token_version 加 1，使其他裝置的憑證失效；本次操作的裝置換發新憑證，不被一起登出
- [x] 後端：目前密碼錯誤回傳 400 PASSWORD_INCORRECT，並計入 login_throttles（連續 5 次後回傳 LOGIN_LOCKED）
- [x] 後端：寄送密碼已變更的通知信（放入寄信佇列，deduplication_key = password-changed:{user_id}:{token_version}），信中說明「若非本人操作請聯絡系統管理員」，不得包含新舊密碼
- [x] 後端：新密碼與目前密碼相同時回傳 422 PASSWORD_UNCHANGED

## ER-US-A11 Grade update reminder

來源：https://trello.com/c/KjbEHtlV

**Task**

- [x] 測試：新學年首次登入顯示、確認後不再顯示、教師與行政人員不顯示、8 月 1 日 00:00 前後的邊界、新註冊學生不被提醒（用可調整的系統時間測試）
- [x] 後端：學年判斷規則：8 月 1 日（台灣時間）起算新學年，例如 2026/08/01～2027/07/31 為 2026 學年
- [x] 後端：登入與 GET /auth/me 回傳 grade_confirmation_required（身分別為學生，且 grade_confirmed_year 早於目前學年）
- [x] 後端：POST /me/grade-confirmation（可同時更新年級，年級值域依共通規則，沿用 A10 的修改邏輯）；非學生呼叫回傳 409 GRADE_CONFIRMATION_NOT_APPLICABLE
- [x] 後端：新註冊的學生在註冊時視同已確認當學年，避免剛註冊就被提醒

## ER-US-A13 Delete account

來源：https://trello.com/c/QtvEN7Y8

**Task**

- [x] 測試：刪除後無法登入、原 Email 可重新註冊、人數減 1 且候補遞補、被已截止報名阻擋、系統管理員與仍有單位資格者被拒、出席統計不變、密碼錯誤被拒、未帶 confirm 被拒、並發刪除（兩個分頁同時按）不會重複遞補、稽核紀錄不含個資
- [x] 後端：POST /me/account-deletion 刪除前檢查：有「已截止且尚未結束」的正式報名（含取消申請審核中）時回傳 409 ACCOUNT_HAS_LOCKED_REGISTRATIONS 與活動清單
- [x] 後端：confirm 須為 true，否則回傳 422 ACCOUNT_DELETION_CONFIRMATION_REQUIRED；重新驗證密碼，錯誤回傳 400 PASSWORD_INCORRECT 並計入 login_throttles
- [x] 後端：尚未寄出的信件（outgoing_emails）取消寄送，已寄出的紀錄不保留收件人 Email
- [x] 後端：稽核紀錄寫入 action = account.delete（J01），內容只記使用者編號，不記個資
- [x] 後端：已決定：系統管理員，或 unit_managers 仍有資料者（活動管理者），回傳 409 ACCOUNT_HAS_MANAGEMENT_ROLE，須先請系統管理員取消所有單位的資格（I02）
- [x] 後端：確認 UNIQUE(user_id, event_id) 與 Email 唯一鍵在去識別化後不衝突（占位 Email 要唯一）

**以下Task需在同一個資料庫交易內完成**

- [x] ## 以下五項在同一個資料庫交易內完成，任一步失敗整筆回復##
- [x] 後端：取消尚未截止的正式報名並呼叫遞補（E05），人數減 1
- [x] 後端：取消尚未截止的候補，後方順位前進（E03 的邏輯）
- [x] 後端：去識別化：保留 users 資料列；email 改為 deleted-{id}@invalid，name 改為「已刪除使用者」，password_hash 改為無法登入的隨機值，identity、department_id、grade、consent_at、privacy_version、privacy_locale、grade_confirmed_year 清空，is_active 與 email_verified 設為 FALSE
- [x] 後端：刪除 account_tokens、以原信箱為鍵的 account_requests 與 login_throttles、event_follows（B15）、user_sessions（A06）
- [x] 後端：使 token_version 加 1 並撤銷目前憑證
- [x] ## 以上五項在同一個資料庫交易內完成，任一步失敗整筆回復##

## ER-US-B06 Show open events only

來源：https://trello.com/c/bZujwExs

**Task**

- [x] 後端：GET /events 加入 open_only 參數（只顯示可報名），可與關鍵字、類型、日期組合（AND）
- [x] 後端：可報名的判斷：現在時間在報名期間內（含開始、不含截止，以伺服器時間，取有效截止），且「名額不限，或正式人數小於名額，或（開放候補且候補人數小於候補上限）」
- [x] 後端：正式人數、候補人數用一次查詢帶出，避免每個活動各查一次；確認不拖慢搜尋（NFR-01-01：1,000 筆活動、50 人同時，95% 在 3 秒內）
- [x] 測試：報名未開始與已截止不出現、名額與候補皆滿不出現、名額滿但候補未滿仍出現、不限名額的活動、與關鍵字＋類型＋日期組合、效能

## ER-US-B10 View events by unit

來源：https://trello.com/c/GyGIUQNG

**Task**

- [ ] 後端：GET /events 加入 unit_id 參數，沿用公開、未取消的顯示規則；單位活動頁預設帶 include_past=true（包含已結束，與 B14 共用同一支列表 API） **（後端相關檢查已完成；前端／跨端呈現待共同驗收。）**
- [x] 後端：GET /units/{unit_id}（回傳 id、name、kind、is_active），訪客可讀；單位不存在回傳 404 UNIT_NOT_FOUND；已停用的單位仍可查看其活動
- [ ] 測試：只顯示該單位的活動、包含已結束但不含已取消、詳情頁連結正確、訪客可看、已停用單位仍可查看、不存在的單位回 404、單位更名後連結仍有效 **（後端相關檢查已完成；前端／跨端呈現待共同驗收。）**

## ER-US-B12 Show map

來源：https://trello.com/c/6kkJG7oD

**Task**

- [x] 後端：GET /events/{event_id} 回傳 latitude、longitude（未設定時為 null）
- [ ] 測試：標記位置相符、連結可開啟並定位、封鎖地圖網域後仍顯示地址且可報名（用瀏覽器封鎖網域模擬）、未選座標時以地點文字搜尋、座標超出範圍或只填一個被拒、訪客可看 **（後端相關檢查已完成；前端／跨端呈現待共同驗收。）**
- [x] 後端：POST /events、PATCH /events/{event_id} 接受選填的 latitude、longitude；超出範圍或只提供其中一個回傳 422 COORDINATES_INVALID

## ER-US-B13 Calendar view

來源：https://trello.com/c/Ghh7e1NV

**Task**

- [x] 後端：GET /events/calendar?year=&month=（year、month 必填，另接受 q、type、open_only、include_past、unit_id），依開始時間的台灣日期分組，只回傳有活動的日子 [{date, count, events}]，不分頁。日期邊界以 UTC+8 計算，23:30 開始的活動不能被算到隔天
- [x] 後端：已決定：已取消的活動不出現；include_past 未開啟時與首頁一致，只含尚未開始的活動，開啟時才包含已開始與已結束的活動
- [x] 後端：月曆跨月、跨年、閏年、該月第一天與最後一天的邊界
- [ ] 測試：每天數量正確、點擊後列表正確、23:30 開始的活動在當天、與篩選條件組合、跨月切換、手機版 **（後端相關檢查已完成；前端／跨端呈現待共同驗收。）**

## ER-US-B14 Browse past events

來源：https://trello.com/c/r4qYhN2G

**Task**

- [x] 後端：GET /events 加入 include_past 參數，預設不包含；開啟時加入已開始與已結束的活動，改依 starts_at 由新到舊排序；首頁列表不受影響
- [ ] 後端：單位活動列表（B10）預設帶 include_past=true **（後端相關檢查已完成；前端／跨端呈現待共同驗收。）**
- [x] 後端：已結束活動的詳情 API 不回傳名單與報名者資料，只回傳公開資訊
- [x] 後端：已決定：已取消的活動不列入已結束查詢結果
- [ ] 測試：勾選後出現已結束活動、不勾選時不出現、已取消活動不出現、首頁不受影響、詳情頁無報名按鈕、無報名名單外洩（以 API 檢查） **（後端相關檢查已完成；前端／跨端呈現待共同驗收。）**

## ER-US-B15 Follow event

來源：https://trello.com/c/QKje20xF

**Task**

- [x] 後端：PUT / DELETE /events/{event_id}/follow（需登入；只能關注「報名未開始」的活動，已開放、已結束或已取消者回傳 409 FOLLOW_NOT_ALLOWED）
- [x] 後端：worker 排程（每 5 秒）：報名開始時間已到、活動未取消且 event_follows.notified_at 為空的關注者，寄「報名開始」通知並寫入 notified_at（deduplication_key = follow-open:{event_id}:{user_id}，重跑不重寄）
- [x] 後端：已決定：修改報名開始時間（F01）時以新時間為準；改到已經過去的時間，下一輪排程立即通知
- [x] 後端：活動在報名開始前被取消（F07）時，由取消活動的交易寄「活動取消」通知給尚未通知的關注者並寫入 notified_at（deduplication_key = follow-cancel:{event_id}:{user_id}），不經排程
- [x] 後端：信件模板（報名開始通知、活動取消通知），含活動名稱、報名時間與連結，並支援英文（B16）
- [x] 後端：使用者刪除帳號（A13）時一併清除關注紀錄
- [x] 測試：開始時收到信、取消關注不收信、報名前被取消收到取消通知、已開放報名的活動無法關注、改期後通知時間正確、排程重跑不重寄

## ER-US-B16 English interface第二部分

來源：https://trello.com/c/Ek4ApBs2

**Task**

- [x] 後端：PATCH /me/preferences 儲存 users.locale（zh-TW / en）；登入與 GET /auth/me 回傳 locale，「重新登入後維持上次選擇」靠此欄位
- [x] 後端：錯誤訊息改為「訊息代碼」，由前端依語言顯示，避免後端寫死中文（R2、R3 的許多提示訊息目前是中文字串）
- [x] 後端：系統寄出的所有信件模板提供英文版（驗證信、重設密碼、修改密碼通知、報名確認、遞補、未遞補、取消申請相關、提醒信、變更與取消通知、關注通知），依收件人的語言偏好選擇；尚無偏好者以其介面語言或預設語言
- [ ] 測試：逐頁切換英文，所有按鈕、選單、提示、錯誤訊息都是英文（可寫腳本掃描未翻譯的字串）、重新登入後語言維持、英文版信件內容正確、活動內容不被翻譯、375px 不破版 **（後端相關檢查已完成；前端／跨端呈現待共同驗收。）**
- [ ] 測試：所有 R4 畫面與信件完成後，做一次全站英文化檢查（前端畫面與後端信件都要檢查） **（後端相關檢查已完成；前端／跨端呈現待共同驗收。）**
- [x] 後端：GET /privacy-notice 與 GET /faq 帶 locale=en 時回傳 content_en；POST /admin/documents/{kind} 發布個資告知與 FAQ 時須同時提供中英文，主辦規範只收中文
- [x] 後端：註冊請求新增 locale，寫入 users.locale 與 users.privacy_locale（同意時所看的語言）


