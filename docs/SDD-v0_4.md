---
title: 軟體設計文件(SDD)
tags: [軟體工程]

---

---
title: 軟體設計文件(SDD)
tags: [軟體工程]

---

# 軟體設計文件 (SDD)

## 專案資訊

- **專案名稱**：海大活動報名系統
- **對應需求文件版本**：SRD v0.8
- **撰寫日期**：2026/11/16
- **發展者**：柯岳昇、王冠閔、黃俊捷、高揚、蔡承翰

---

## 版次變更記錄

| 版次 | 變更項目 | 變更日期 |
|---|---|---|
| 0.1 | 建立初版 | 2026/11/16 |
| 0.2 | 補齊介面需求與設計中 API | 2026/11/23 |
| 0.3 | 對應 SRD v0.7 與 R3：補上 R3 介面、錯誤碼總表與背景排程設計；內容改為與程式一致；新增第 9 章未排定功能設計方向 | 2026/12/05 |
| 0.4 | 對應 SRD v0.8 與 R4：新增 R4 介面 (II-18～II-22)、錯誤碼、閒置登出 (設計議題 7) 與刪除帳號設計、關注通知排程、資料欄位與資料表 (user_sessions、event_follows)；稽核紀錄加上資料庫層保護；第 9 章移除已排入 R4 的故事；個資告知與 FAQ 提供英文版 | 2026/12/10 |

---

## 目錄

1. 系統模型與架構 (System Model / System Architecture)
2. 介面需求與設計 (Interface Requirement and Design)
3. 流程設計 (Process Design)
4. 使用者畫面設計 (User Interface Design)
5. 資料設計 (Data Design)
6. 類別圖設計 (Class Diagram)
7. 實作方案 (Implementation Languages and Platforms)
8. 設計議題 (Design Issue)
9. 未排定功能的設計方向

---

## 1. 系統模型與架構 (System Model / System Architecture)

### 架構模式與設計概念

#### 高階架構風格與設計原則

本系統採用前後端分離架構，並遵循以下軟體設計原則：

- 單頁應用與無狀態 API：

  - 前端負責畫面渲染、表單互動與狀態呈現
  - 後端專注於身分驗證、權限控管、名額併發控制與商業邏輯運算
  - 前後端透過標準化的 JSON over HTTPS 進行通訊，使兩端團隊能依據 API 合約並行開發與獨立部署
- 分層架構思維：
   後端內部邏輯劃分為：

  1. API 路由層 (處理 HTTP 請求與 Pydantic 格式驗證)
  2. 商業邏輯層 (處理報名、候補與排程規則)
  3. 資料存取層 (透過 ORM 操作資料庫)，確保各層職責單一。
- 高凝聚力、低耦合力：
   依業務領域將系統劃分為帳號權限、活動管理、報名控管、文件規範與維運 (寄信佇列、備份、排程) 等領域。目前專案規模下，領域以「檔案內的函式群組」區分：路由集中於 api.py，商業邏輯集中於 services.py，R3 的候補、改報名、取消申請、報到與背景排程邏輯集中於 r3.py，維運與文件邏輯分別位於 operations.py、site.py (見 5.2 檔案結構)；路由原則上只呼叫 services 與 r3 的公開函式，以維持層與層之間的邊界。當單一檔案超過約 1,000 行或多人頻繁衝突時，再依領域拆分為 routers/ 與 services/ 子套件，拆分時不改變 API 路徑。

#### 技術選型與決策依據

在評估專案開發時程、系統資料特性及團隊現有技術資源後，選定以下技術組合：

- 前端框架 — Vue 3 + Vite：
   本系統包含大量多欄位的建立／編輯活動表單，以及管理後台的高密度名單與權限資料表格。Vue 3 具備直覺的響應式資料雙向綁定 (v-model) 與元件化開發特性，非常適合處理複雜的表單狀態與動態表格渲染；搭配 Vite 建置工具可大幅縮短開發與打包等待時間。
- 後端框架 — Python (FastAPI)：
   團隊成員對 Python 語法具備較良好的掌握度，且 FastAPI 內建的 Pydantic 模型能自動執行嚴格的請求參數與型別防呆，並自動生成互動式 API 文件 (Swagger UI)，大幅降低前後端對接的溝通成本，同時支援非同步處理以應對外部寄信與查詢任務。
- 關聯式資料庫 — MySQL：
   系統中的「使用者、單位、活動、報名紀錄與寄信佇列」具有高度結構化與嚴格的多對多關聯性，且熱門活動報名需依賴關聯式資料庫的交易機制 (ACID 與資料列鎖定) 來防止超賣。

### 系統架構圖

```mermaid
flowchart TB
    browser["使用者瀏覽器<br/>手機、平板、電腦"]
    subgraph sys["海大活動報名系統"]
        spa["前端應用程式<br/>Vue 3 單頁應用"]
        api["後端 API<br/>FastAPI：權限、報名、名額"]
        worker["背景程式<br/>排程工作、寄信佇列、每日備份"]
        db[("關聯式資料庫<br/>MySQL")]
    end
    smtp["郵件伺服器（SMTP）"]
    gmaps["Google Maps（R4）"]

    browser --> spa
    browser -. "嵌入地圖、點選座標" .-> gmaps
    spa -- "RESTful API（/api）" --> api
    api --> db
    worker --> db
    worker --> smtp
```

### C4 Model 架構視圖

Level 1: System Context Diagram
 ![context](https://hackmd.io/_uploads/rkAfNucRfg.png)

Level 2: Container Diagram
 ![container](https://hackmd.io/_uploads/H1DMVuqRzl.png)

Level 3: Component Diagram
 ![component](https://hackmd.io/_uploads/S1xGEu9CMl.png)

---

## 2. 介面需求與設計 (Interface Requirement and Design)

### 介面邊界定義

- 內部介面：前端 Vue SPA 與後端 FastAPI 之間的 RESTful API 溝通 (統一採用 JSON 格式、Bearer Token 驗證)。
- 外部介面：後端與校內 / 外部 SMTP 郵件伺服器的溝通介面。
- 外部介面 (R4)：前端直接載入 Google Maps (詳情頁以 Maps Embed API 顯示地圖，建立與編輯活動以 Maps JavaScript API 點選座標)。API 金鑰放在前端環境變數 VITE_GOOGLE_MAPS_API_KEY，以 HTTP 來源網域與用量上限限制，不寫入程式碼庫；後端不呼叫地圖服務。

### 全系統介面總攬表

<table style="white-space: nowrap;">
    <tbody><tr style="background-color: #303036; text-align: center; font-weight: bold;">
        <td>介面名稱</td>
        <td>介面提供者</td>
        <td>介面使用者</td>
        <td>連結方式<br>(Method &amp; URL)</td>
        <td>輸入資料</td>
        <td>輸出資料</td>
        <td>介面描述</td>
    </tr>
    <tr>
        <td>UI-01. 網頁互動介面</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>訪客、一般使用者、管理者</td>
        <td>HTTPS</td>
        <td>瀏覽器點擊、搜尋條件、表單輸入</td>
        <td>HTML / CSS / JS 渲染畫面</td>
        <td>提供活動探索、報名、活動管理<br>與後台維護之圖形化操作入口</td>
    </tr>
    <tr>
        <td>EXT-01. 郵件發送介面</td>
        <td>校園 / 外部 SMTP 伺服器</td>
        <td>背景工作程式<br>(Python Worker)</td>
        <td>SMTP (TLS)</td>
        <td>收件人信箱、主旨、信件內文</td>
        <td>SMTP 寄送狀態碼</td>
        <td>將 Outbox 佇列中之驗證信、<br>重設密碼與活動異動通知寄出</td>
    </tr>
    <tr>
        <td>II-01. 系統健康檢查</td>
        <td>後端API (Default)</td>
        <td>網頁前端 / 維運監控</td>
        <td>GET /</td>
        <td>無</td>
        <td>系統運行訊息 (message)</td>
        <td>確認後端 API 服務是否正常啟動與連線</td>
    </tr>
    <tr>
        <td>II-02. 登入驗證與個人資訊</td>
        <td>後端 API (登入模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>POST /auth/login</li>
                <li>POST /auth/logout</li>
                <li>GET /auth/me</li>
            </ul>
        </td>
        <td>LoginRequest (email, password)、<br>Bearer Token</td>
        <td>TokenResponse、<br>UserResponse<br>(含角色與 managed_units)</td>
        <td>核發 JWT 憑證、<br>登入失敗 5 次鎖定 10 分鐘、<br>撤銷 Token 登出及取得當前帳號權限</td>
    </tr>
    <tr>
        <td>II-03. 帳號註冊與密碼重設</td>
        <td>後端 API (帳號模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>POST /auth/register</li>
                <li>POST /auth/verify-email</li>
                <li>POST /auth/resend-verification</li>
                <li>POST /auth/forgot-password</li>
                <li>POST /auth/reset-password</li>
            </ul>
        </td>
        <td>SignupRequest、<br>TokenRequest、<br>EmailRequest、<br>ResetPasswordRequest</td>
        <td>建立成功狀態或提示訊息</td>
        <td>限制學校信箱註冊、<br>寄發與驗證一次性信箱驗證連結<br>及忘記密碼重設連結</td>
    </tr>
    <tr>
        <td>II-04. 公開活動瀏覽與查詢</td>
        <td>後端 API (活動模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>GET /event-types</li>
                <li>GET /events</li>
                <li>GET /events/{event_id}</li>
            </ul>
        </td>
        <td>關鍵字、類型、<br>日期區間、活動 event_id、<br>選用 Bearer Token</td>
        <td>EventTypeResponse、<br>EventResponse 陣列 (列表) 或單一 EventResponse (詳情)；<br>不含報名者名單</td>
        <td>供訪客與登入者瀏覽活動列表與詳情；<br>若已登入則同步回傳個人報名狀態<br>與 can_register</td>
    </tr>
    <tr>
        <td>II-05. 建立活動</td>
        <td>後端 API (活動模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>POST /events</li>
            </ul>
        </td>
        <td>Bearer Token、EventCreate<br>(名稱、類型、時間、<br>地點、名額、unit_id)</td>
        <td>EventResponse (HTTP 201)</td>
        <td>驗證操作者具備目標 unit_id <br>管理權限且已確認主辦規範，<br>並檢查時間順序防呆</td>
    </tr>
    <tr>
        <td>II-06. 活動管理與名單海報</td>
        <td>後端 API (活動管理模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>GET /manage/events</li>
                <li>PATCH /events/{event_id}</li>
                <li>POST /events/{event_id}/cancel</li>
                <li>GET /events/{event_id}/registrations</li>
                <li>GET /events/{event_id}/qr</li>
            </ul>
        </td>
        <td>Bearer Token、event_id、<br>EventUpdate、<br>CancelEventRequest</td>
        <td>可管理活動清單、<br>更新結果、報名名單 (Roster)、<br>活動分享 QR Code</td>
        <td>供活動管理者編輯或<br>取消所屬單位活動 (自動觸發通知信)、<br>檢視報名名單及產生海報 QR Code</td>
    </tr>
    <tr>
        <td>II-07. 活動報名與取消</td>
        <td>後端 API (報名模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>POST /events/{event_id}/registrations</li>
                <li>DELETE /events/{event_id}/registrations/me</li>
            </ul>
        </td>
        <td>Bearer Token、event_id</td>
        <td>RegistrationResponse<br>CancellationResponse</td>
        <td>透過資料庫悲觀鎖執行高併發報名<br>防超賣與冪等處理，<br>並支援截止前取消報名釋出名額</td>
    </tr>
    <tr>
        <td>II-08. 個人活動與歷史紀錄</td>
        <td>後端 API (個人活動模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>GET /me/events</li>
                <li>GET /me/events/history</li>
            </ul>
        </td>
        <td>Bearer Token</td>
        <td>MyEventResponse 清單</td>
        <td>查詢當前登入者「即將參加」與<br>「過去參與」之活動及出席狀態</td>
    </tr>
    <tr>
        <td>II-09. 單位與系所清單查詢</td>
        <td>後端 API (單位模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>GET /departments</li>
                <li>GET /units</li>
            </ul>
        </td>
        <td>無 (公開讀取)</td>
        <td>UnitResponse 清單</td>
        <td>提供註冊時選擇所屬系所，<br>以及首頁篩選或活動查詢時<br>取得公開單位清單</td>
    </tr>
    <tr>
        <td>II-10. 規範文件與確認紀錄</td>
        <td>後端 API (文件模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>GET /privacy-notice (R4 起可帶 locale)</li>
                <li>GET /organizer-terms</li>
                <li>GET /faq (R4 起可帶 locale)</li>
                <li>POST /organizer-terms/acknowledgements</li>
            </ul>
        </td>
        <td>Bearer Token、AcknowledgeRequest</td>
        <td>最新版文件內容、確認紀錄</td>
        <td>取得最新版個資告知、主辦規範與 FAQ，<br>並記錄活動管理者勾選確認主辦規範之版本</td>
    </tr>
    <tr>
        <td>II-11. 系統管理後台</td>
        <td>後端 API (系統管理模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>GET /admin/users</li>
                <li>PUT /admin/units/{unit_id}/managers/{user_id}</li>
                <li>DELETE /admin/units/{unit_id}/managers/{user_id}</li>
                <li>GET /admin/units</li>
                <li>POST /admin/units</li>
                <li>PUT /admin/units/{unit_id}</li>
                <li>DELETE /admin/units/{unit_id}</li>
                <li>GET /admin/event-types</li>
                <li>POST /admin/event-types</li>
                <li>PUT /admin/event-types/{type_id}</li>
                <li>DELETE /admin/event-types/{type_id}</li>
                <li>POST /admin/documents/{kind}</li>
            </ul>
        </td>
        <td>Bearer Token (限 admin)、<br>UnitRequest、EventTypeRequest、<br>DocumentRequest</td>
        <td>使用者清單、單位與類型資料、<br>發布後之文件版本</td>
        <td>供系統管理員搜尋帳號、<br>指派 / 撤銷單位管理者權限、<br>維護單位與活動類型及發佈新版文件</td>
    </tr>
    <tr>
        <td>II-12. 系統維運與寄信重試</td>
        <td>後端 API (維運模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>GET /admin/emails</li>
                <li>POST /admin/emails/{email_id}/retry</li>
                <li>GET /admin/backups</li>
            </ul>
        </td>
        <td>Bearer Token (限 admin)、email_id</td>
        <td>寄信佇列狀態、重試結果、<br>每日備份紀錄</td>
        <td>供系統管理員監控 Outbox 寄信狀態、<br>手動重寄失敗信件及<br>檢視資料庫備份執行歷程</td>
    </tr>
    <tr>
        <td>II-13. 候補、改報名與移出 (R3)</td>
        <td>後端 API (報名模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>POST /events/{event_id}/registrations (額滿時自動排入候補)</li>
                <li>DELETE /events/{event_id}/registrations/me (取消報名或候補)</li>
                <li>POST /events/{event_id}/registrations/switch</li>
                <li>POST /events/{event_id}/registrations/{registration_id}/remove</li>
            </ul>
        </td>
        <td>Bearer Token、event_id、<br>RegistrationSwitch (source_event_ids、<br>source_status、confirmed、accept_waitlist)、<br>ConfirmedReason (reason、confirmed)</td>
        <td>RegistrationResponse<br>(含候補順位 waitlist_position)</td>
        <td>候補排隊與順位重算、撞期時單一交易改報名 (SRD FR-04-08、FR-04-12～14)；新活動額滿但候補未滿時改為候補，須帶 accept_waitlist: true 二次確認，否則回傳 409 SWITCH_WAITLIST_CONFIRMATION_REQUIRED (SRD ER-US-D11)；管理者移出並觸發遞補 (FR-04-19)，被移出者狀態為 removed，不可再報名同一活動 (409 REGISTRATION_REMOVED，SRD ER-US-D08)</td>
    </tr>
    <tr>
        <td>II-14. 截止後取消申請 (R3)</td>
        <td>後端 API (取消申請模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>POST /events/{event_id}/cancellation-requests</li>
                <li>GET /events/{event_id}/cancellation-requests</li>
                <li>POST /cancellation-requests/{request_id}/review (decision：approve／reject)</li>
                <li>POST /me/cancellation-action (提醒信取消入口)</li>
            </ul>
        </td>
        <td>Bearer Token、ConfirmedReason (reason、confirmed)、<br>CancellationReview (decision、reason)、<br>CancellationActionRequest (token)</td>
        <td>取消申請紀錄 (含狀態與自動核准時間)、<br>導引動作 (確認頁／申請頁)</td>
        <td>取消申請 (限有效截止後、活動開始前提出，否則 409 CANCELLATION_REQUEST_UNAVAILABLE)、審核與 72 小時自動核准 (SRD FR-04-15～17、FR-06-06～08)；提醒信入口只回傳導引動作，不直接變更報名</td>
    </tr>
    <tr>
        <td>II-15. 名單匯出、報到與出席 (R3)</td>
        <td>後端 API (報到模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>GET /events/{event_id}/registrations?q= (名單搜尋)</li>
                <li>GET /events/{event_id}/registrations.csv</li>
                <li>POST /events/{event_id}/registrations/{registration_id}/check-in</li>
                <li>DELETE /events/{event_id}/registrations/{registration_id}/check-in</li>
                <li>GET /events/{event_id}/attendance</li>
                <li>PATCH /events/{event_id}/registrations/{registration_id}/attendance</li>
            </ul>
        </td>
        <td>Bearer Token (限所屬單位管理者)、<br>關鍵字 q、AttendanceUpdate</td>
        <td>名單、UTF-8 BOM CSV、<br>即時報到人數</td>
        <td>CSV 匯出並寫入稽核 (SRD FR-03-09)；報到時段內手動報到、撤銷與 7 天內出席修正 (FR-07-01、FR-07-02、FR-07-04、FR-07-05)</td>
    </tr>
    <tr>
        <td>II-16. 個人資料 (R3)</td>
        <td>後端 API (帳號模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>PATCH /me/profile</li>
            </ul>
        </td>
        <td>Bearer Token、ProfileUpdate<br>(department_id、grade)</td>
        <td>UserResponse</td>
        <td>修改系所與年級，身分別唯讀，夾帶 identity 回傳 422 (SRD FR-01-08)</td>
    </tr>
    <tr>
        <td>II-17. 身分別更正與稽核 (R3)</td>
        <td>後端 API (系統管理模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>PATCH /admin/users/{user_id}/identity</li>
                <li>GET /admin/audit-logs</li>
            </ul>
        </td>
        <td>Bearer Token (限 admin)、IdentityUpdate</td>
        <td>UserResponse、稽核紀錄清單</td>
        <td>身分別更正並寫入稽核 (SRD FR-01-11)；查詢不可竄改之稽核紀錄 (FR-09-01)</td>
    </tr>
    <tr>
        <td>II-18. 登入延續與帳號安全 (R4)</td>
        <td>後端 API (帳號模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>POST /auth/keepalive</li>
                <li>PATCH /me/password</li>
                <li>POST /me/account-deletion</li>
            </ul>
        </td>
        <td>Bearer Token、PasswordChange<br>(current_password、new_password)、<br>AccountDeletion (password、confirm)</td>
        <td>TokenResponse 或 204</td>
        <td>伺服器端判斷閒置 30 分鐘登出並延續登入 (ER-US-A06)；驗證目前密碼後修改密碼，其他裝置登入失效 (ER-US-A09)；刪除帳號並去識別化 (ER-US-A13)</td>
    </tr>
    <tr>
        <td>II-19. 年級確認與語言偏好 (R4)</td>
        <td>後端 API (帳號模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>POST /me/grade-confirmation</li>
                <li>PATCH /me/preferences</li>
            </ul>
        </td>
        <td>Bearer Token、GradeConfirmation (grade)、<br>Preferences (locale)</td>
        <td>UserResponse</td>
        <td>學生在新學年首次登入時確認年級 (ER-US-A11)；儲存介面與信件語言 (ER-US-B16)</td>
    </tr>
    <tr>
        <td>II-20. 活動探索擴充 (R4)</td>
        <td>後端 API (活動模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>GET /events (新增 open_only、include_past、unit_id)</li>
                <li>GET /events/calendar?year=&amp;month=</li>
                <li>GET /units/{unit_id}</li>
            </ul>
        </td>
        <td>查詢參數 (見介面通則)</td>
        <td>EventSummary 陣列、<br>CalendarDay 陣列、UnitResponse</td>
        <td>只顯示可報名 (ER-US-B06)、依單位瀏覽 (ER-US-B10)、月曆檢視 (ER-US-B13)、包含已結束活動 (ER-US-B14)；訪客可用</td>
    </tr>
    <tr>
        <td>II-21. 關注活動 (R4)</td>
        <td>後端 API (活動模組)</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>PUT /events/{event_id}/follow</li>
                <li>DELETE /events/{event_id}/follow</li>
            </ul>
        </td>
        <td>Bearer Token</td>
        <td>204</td>
        <td>關注報名未開始的活動，報名開始或活動取消時寄信通知 (ER-US-B15)</td>
    </tr>
    <tr>
        <td>II-22. 活動地圖 (R4)</td>
        <td>後端 API (活動模組)、Google Maps</td>
        <td>網頁前端 (Vue 3 SPA)</td>
        <td>
            <ul>
                <li>POST /events、PATCH /events/{event_id} (新增 latitude、longitude)</li>
                <li>GET /events/{event_id} (回傳 latitude、longitude)</li>
            </ul>
        </td>
        <td>EventCreate／EventUpdate 的座標 (選填，兩者須同時提供)</td>
        <td>EventResponse</td>
        <td>建立活動時在地圖點選位置；詳情頁嵌入地圖並提供「在 Google 地圖開啟」連結，載入失敗時只顯示文字地址 (SRD FR-08-01、NFR-07-02)</td>
    </tr>
</tbody></table>

II-13～II-17 為 R3 介面。II-18～II-22 為 R4 介面，目前為設計階段、尚未實作，實作後依程式回頭更新本文件。所有介面的路徑與欄位名稱以後端程式 (api.py、schemas.py) 為準。

### 介面通則

- 路徑前綴：所有後端 API 實際部署於 /api 之下 (例：GET /api/events)，本文件為簡潔一律省略前綴。前端 api.js 的 baseURL 設為 /api，開發時由 Vite 代理轉發。
- 活動查詢 GET /events 參數：q (關鍵字，以空白分隔多個詞，每個詞都須比對到名稱、描述、地點、類型或主辦單位其中之一，SRD FR-02-02)、type (類型名稱，單選)、date_from、date_to，皆為選填；日期以台灣日期解讀，活動期間與 [date_from, date_to] 有重疊即符合 (SRD FR-02-03)，date_from 晚於 date_to 回傳 422 DATE_RANGE_INVALID。多個條件同時成立時取交集。
- 活動查詢的 R4 參數 (II-20)：open_only (只顯示可報名，ER-US-B06)、include_past (包含已開始與已結束的活動，ER-US-B14)、unit_id (依主辦單位，ER-US-B10)，皆為選填，與上述條件取交集；未帶參數時結果與 R3 相同。open_only 的判斷：registration_opens_at ≤ now < 有效截止 (目前即 registration_closes_at)，且「名額不限、正式人數小於名額，或開放候補且候補人數小於候補上限」；正式與候補人數以子查詢在同一個查詢中算出，不逐筆查詢 (NFR-01-01)。已取消的活動在任何參數下都不列出。只顯示符合資格 (ER-US-B07) 仍未排定，見第 9 章。
- 月曆 GET /events/calendar (ER-US-B13)：year 與 month 必填，其餘接受 q、type、open_only、include_past、unit_id；依活動開始時間的台灣日期分組，只回傳有活動的日子：[{date, count, events: [EventSummary]}]，不分頁。include_past 未開啟時與首頁一致，只含尚未開始的活動。
- 單位資訊 GET /units/{unit_id} (ER-US-B10)：訪客可讀，回傳 id、name、kind、is_active；單位不存在回傳 404 UNIT_NOT_FOUND。已停用的單位仍可查看其活動。單位活動頁預設帶 include_past=true。
- 語言 (R4，ER-US-B16)：前端以 vue-i18n 提供中英文語系檔，訪客的選擇存在 localStorage，登入者存在 users.locale (PATCH /me/preferences)，登入後以 users.locale 為準。系統寄出的信件依收件人的 users.locale 選擇範本。翻譯介面文字、信件範本、個資告知事項與 FAQ：published_documents 新增 content_en，個資告知與 FAQ 每次發布須同時填寫中英文並共用同一版本號 (R4 上線前發布一版含英文的新版本)；GET /privacy-notice 與 GET /faq 帶 locale=en 時回傳英文版，個資告知英文版註明以中文版為準。註冊請求新增 locale，寫入 users.locale 與 users.privacy_locale (同意時所看的語言)。活動內容與主辦規範不翻譯，英文介面在主辦規範頁註明「本內容僅提供中文」。
- 分頁：GET /events 使用 limit (預設 30，上限 100) 與 offset (預設 0)；回應主體為 EventSummary 陣列，符合條件的總筆數放在 X-Total-Count 回應標頭。依 starts_at 由近到遠排序，只列出公開、未取消且尚未開始的活動 (SRD FR-02-01)；include_past=true 時加入已開始與已結束的活動，改依 starts_at 由新到舊排序。GET /admin/users 使用 page (預設 1) 與 page_size (預設 20，上限 100)；GET /admin/audit-logs 使用 page 與 page_size (預設 30，上限 100)。
- 學校信箱網域：允許的網域由環境變數 SCHOOL_EMAIL_DOMAINS 設定 (逗號分隔，預設 ntou.edu.tw)。信箱先轉為小寫，網域等於允許網域或為其子網域 (例：mail.ntou.edu.tw) 即接受，其他網域回傳 422 SCHOOL_EMAIL_REQUIRED (SRD FR-01-01)。
- 回應欄位命名：活動詳情 EventResponse 同時回傳資料表欄位名稱 (category、starts_at、ends_at、registration_opens_at、registration_closes_at、registered_count) 與 MVP 前端沿用的名稱 (type、start_time、end_time、registration_start、registration_deadline、registration_count)，兩者的值相同；首頁列表 EventSummary 為縮小的回應，只回傳 MVP 名稱 (type、start_time、end_time、registration_count)。請求主體 (EventCreate、EventUpdate) 使用 MVP 名稱，由後端轉換後存入對應欄位。本文件的 EventResponse 範例只列資料表欄位名稱。

### 核心 API 詳細規格

#### 1. 使用者登入介面

<table style="white-space: nowrap;">
    <tbody><tr style="background-color: #303036; text-align: center; font-weight: bold;">
        <td>介面名稱<br>(Interface Name)</td>
        <td>介面提供者<br>(Interface Provider)</td>
        <td>介面使用者<br>(Interface Consumer)</td>
    </tr>
    <tr>
        <td>使用者登入介面</td>
        <td>後端 API 模組 (FastAPI Application)</td>
        <td>海大活動報名系統 Web 前端 (Vue 3 SPA)</td>
    </tr>
    <tr style="background-color: #303036; text-align: center; font-weight: bold;">
        <td>連結方式</td>
        <td>輸入資料 (參數範例)</td>
        <td>輸出資料 (JSON 範例)</td>
    </tr>
    <tr style="vertical-align: top;">
        <td>HTTP POST <br> URL: /auth/login</td>
        <td>
            標頭： <br>
            <ul>
                <li>Content-Type: application/json</li>
                <li>Accept：application/json</li>
            </ul>
            請求主體：
            <pre style="font-family: consolas;">json
{
  "email": "student@mail.ntou.edu.tw",
  "password": "Password123"
}</pre>
            </td>
        <td>
            HTTP 200 OK (登入成功)
            <pre style="font-family: consolas;">json
{
  "access_token": "eyJhbGciOi...",
  "token_type": "bearer",
  "expires_in": 3600,
  "user": {
    "id": 1,
    "email": "student@mail.ntou.edu.tw",
    "name": "田索浩二",
    "role": "member",
    "identity": "student",
    "department": {
      "id": 1,
      "name": "資訊工程學系"
    },
    "grade": 3,
    "managed_units": []
  }
}</pre>
             HTTP 401 Unauthorized (驗證失敗)
            <pre style="font-family: consolas;">json
{
  "detail": {
    "code": "INVALID_CREDENTIALS",
    "message": "帳號或密碼錯誤"
  }
}</pre>
             HTTP 403 Forbidden (信箱尚未驗證)
            <pre style="font-family: consolas;">json
{
  "detail": {
    "code": "EMAIL_NOT_VERIFIED",
    "message": "請先完成信箱驗證"
  }
}</pre>
             HTTP 429 Too Many Requests (登入鎖定中)
            <pre style="font-family: consolas;">json
{
  "detail": {
    "code": "LOGIN_LOCKED",
    "message": "登入失敗次數過多，請於 10 分鐘後再試",
    "retry_after_minutes": 10
  }
}</pre>
            HTTP 422 Validation Error (格式錯誤)
            <pre style="font-family: consolas;">json
{
  "detail": [
    {
      "loc": [
        "string",
        0
      ],
      "msg": "string",
      "type": "string",
      "input": "string",
      "ctx": {}
    }
  ]
}</pre>
        </td>
    </tr>
    <tr>
        <td colspan="3">對應介面描述</td>
    </tr>
    <tr>
        <td colspan="3">
            <ol style="padding-left: 2em;">
                <li>介面功能與目的：</li>
                驗證使用者輸入之學校信箱與密碼，核發 Bearer Access Token 並回傳基本個人資料與可管理單位清單 (managed_units)
                <li>狀態碼與防呆機制：</li>
                <ul>
                    <li>錯誤模糊化：帳號不存在或密碼錯誤皆統一回傳 401 Unauthorized (帳號或密碼錯誤)，避免洩漏帳號註冊狀態</li>
                    <li>連續失敗鎖定：同一信箱 (含未註冊信箱) 連續登入失敗達 5 次將鎖定 10 分鐘，鎖定期間回傳 429 LOGIN_LOCKED 與 retry_after_minutes，前端據此顯示「請於 N 分鐘後再試」(對應 SRD FR-01-09、NFR-05-04)</li>
                    <li>信箱驗證檢查：尚未完成信箱驗證之帳號登入時回傳 403 EMAIL_NOT_VERIFIED，前端顯示「請先完成信箱驗證」(對應 SRD FR-01-02)</li>
                    <li>快取防護：回應標頭強制帶上 `Cache-Control`，避免 Token 殘留於瀏覽器快取</li>
                </ul>
            </ol>
        </td>
    </tr>
</tbody></table>

#### 2. 建立活動介面

<table style="white-space: nowrap;">
    <tbody><tr>
        <td style="text-align: center;"><b>介面名稱<br>(Interface Name)</b></td>
        <td style="text-align: center;"><b>介面提供者<br>(Interface Provider)</b></td>
        <td style="text-align: center;"><b>介面使用者<br>(Interface Consumer)</b></td>
    </tr>
    <tr>
        <td>建立活動介面</td>
        <td>後端 API 模組 (FastAPI Application)</td>
        <td>海大活動報名系統 Web 前端 (Vue 3 SPA)</td>
    </tr>
    <tr>
        <td style="text-align: center;"><b>連結方式</b></td>
        <td style="text-align: center;"><b>輸入資料 (參數範例)</b></td>
        <td style="text-align: center;"><b>輸出資料 (JSON 範例)</b></td>
    </tr>
    <tr style="vertical-align: top;">
        <td>HTTP POST <br> URL: /events</td>
        <td>
            標頭： <br>
            <ul>
                <li>Authorization：Bearer &lt;access_token&gt;</li>
                <li>Content-Type: application/json</li>
                <li>Accept：application/json</li>
            </ul>
            請求主體：
            <pre style="font-family: consolas;">json
{
  "name": "資工系企業參訪",
  "type": "參訪",
  "description": "參訪知名科技研發中心",
  "location": "INS 203 教室集合",
  "contact_information": "cs@ntou.edu.tw",
  "start_time": "2026-12-01T05:10:00Z",
  "end_time": "2026-12-01T08:00:00Z",
  "registration_start": "2026-11-20T01:00:00Z",
  "registration_deadline": "2026-11-28T10:00:00Z",
  "capacity": 40,
  "unit_id": 1,
  "notes": "請準時集合並攜帶學生證與紙筆"
}</pre>
            </td>
        <td>
            HTTP 201 Created (建立成功)<br>
            (時間為 UTC；範例活動為台灣時間 12/01 13:10～16:00，報名期間 11/20 09:00～11/28 18:00)
            <pre style="font-family: consolas;">json
{
  "id": 15,
  "name": "資工系企業參訪",
  "unit_id": 1,
  "unit": {
    "id": 1,
    "name": "資訊工程學系"
  },
  "contact_information": "cs@ntou.edu.tw",
  "category": "參訪",
  "location": "INS 203 教室集合",
  "description": "參訪知名科技研發中心",
  "notes": "請準時集合並攜帶學生證與紙筆",
  "starts_at": "2026-12-01T05:10:00Z",
  "ends_at": "2026-12-01T08:00:00Z",
  "registration_opens_at": "2026-11-20T01:00:00Z",
  "registration_closes_at": "2026-11-28T10:00:00Z",
  "capacity": 40,
  "registered_count": 0,
  "waitlist_count": 0,
  "status": "報名未開始",
  "my_registration_status": null,
  "can_register": false,
  "cancellation_reason": null
}</pre>
            HTTP 422 Validation Error (驗證失敗)
            <pre style="font-family: consolas;">json
{
  "detail": [
    {
      "loc": [
        "string",
        0
      ],
      "msg": "string",
      "type": "string",
      "input": "string",
      "ctx": {}
    }
  ]
}</pre>
        </td>
    </tr>
    <tr>
        <td colspan="3">對應介面描述</td>
    </tr>
    <tr>
        <td colspan="3">
            <ol style="padding-left: 2em;">
                <li>介面功能與目的：</li>
                提供具備活動管理者權限之使用者，以所屬單位 (unit_id) 名義建立新活動 (對應 SRD FR-03-01)
                <li>身分驗證與單位權限規則：</li>
                <ul>
                    <li>請求必須帶有有效之 Bearer Token，若未登入回傳 401 Unauthorized</li>
                    <li>主辦單位不存在回傳 404 UNIT_NOT_FOUND；後端即時查詢 unit_managers 驗證該使用者是否具備目標 unit_id 之管理權限，無權限回傳 403 UNIT_FORBIDDEN</li>
                    <li>未確認最新版本之主辦規範 (SRD FR-03-14) 時回傳 409 ORGANIZER_TERMS_REQUIRED，前端顯示主辦規範並請使用者確認後重送</li>
                </ul>
                <li>資料與時間防呆機制：</li>
                <ul>
                    <li>必填欄位檢查：活動名稱、類型、描述、地點、聯絡資訊、活動起訖時間、報名起訖時間與主辦單位不可為空 (名額上限 capacity 留空代表不限名額)</li>
                    <li>時間順序驗證：後端嚴格檢查「活動結束時間晚於開始時間」、「報名截止時間不晚於活動開始時間」且「報名開始時間早於截止時間」 (對應 SRD FR-03-02)，建立活動時由 Pydantic 攔截並回傳 422 欄位錯誤陣列；修改活動時回傳 422 EVENT_TIME_INVALID</li>
                    <li>開始時間檢查：活動開始時間不得早於目前時間，違反時回傳 422 EVENT_START_IN_PAST。修改活動 (PATCH) 時只有變更 start_time 才檢查此規則，以便修改進行中活動的注意事項等欄位 (SRD ER-US-C03、FR-03-04)</li>
                    <li>單位與類型狀態：主辦單位已停用回傳 409 UNIT_INACTIVE，類型不是啟用中的類型回傳 422 EVENT_TYPE_INVALID (SRD FR-03-12、FR-03-13)</li>
                    <li>資格設定 (R3)：資格限制的系所或行政單位不存在或已停用回傳 422 ELIGIBILITY_UNIT_INVALID；年級須在 1～6 之間 (SRD FR-03-06)</li>
                    <li>時間重疊提醒：與同單位活動時間重疊且未帶 confirm_overlap: true 時回傳 409 SCHEDULE_OVERLAP_CONFIRMATION_REQUIRED (SRD FR-03-03)</li>
                    <li>修改活動 (PATCH) 另檢查：已結束或已取消回傳 409 EVENT_NOT_EDITABLE；修改後的欄位組合不合格式回傳 422 EVENT_FIELD_INVALID；有效報名截止後延後報名截止時間回傳 409 REGISTRATION_DEADLINE_LOCKED；名額上限低於目前正式人數回傳 409 CAPACITY_BELOW_REGISTRATIONS；候補上限低於目前候補人數回傳 409 WAITLIST_BELOW_CURRENT (SRD FR-03-04、FR-03-11)</li>
                    <li>檢查順序：遇到第一個錯誤即回傳。建立活動依序為 401 → 422 欄位格式與時間順序 → 404 UNIT_NOT_FOUND → 403 UNIT_FORBIDDEN → 409 UNIT_INACTIVE → 409 ORGANIZER_TERMS_REQUIRED → 422 EVENT_TYPE_INVALID → 422 EVENT_START_IN_PAST → 422 資格設定 → 409 SCHEDULE_OVERLAP_CONFIRMATION_REQUIRED。修改活動依序為 401 → 404 EVENT_NOT_FOUND → 403 UNIT_FORBIDDEN → 409 EVENT_NOT_EDITABLE → 422 EVENT_TIME_INVALID／EVENT_FIELD_INVALID → 409 REGISTRATION_DEADLINE_LOCKED → 422 EVENT_START_IN_PAST → 409 CAPACITY_BELOW_REGISTRATIONS → 422 EVENT_TYPE_INVALID → 422 資格設定 → 409 WAITLIST_BELOW_CURRENT → 409 重疊確認</li>
                </ul>
            </ol>
        </td>
    </tr>
</tbody></table>

#### 3. 活動報名介面

<table style="white-space: nowrap;">
    <tbody><tr>
        <td style="text-align: center;"><b>介面名稱<br>(Interface Name)</b></td>
        <td style="text-align: center;"><b>介面提供者<br>(Interface Provider)</b></td>
        <td style="text-align: center;"><b>介面使用者<br>(Interface Consumer)</b></td>
    </tr>
    <tr>
        <td>活動報名介面</td>
        <td>後端 API 模組 (FastAPI Application)</td>
        <td>海大活動報名系統 Web 前端 (Vue 3 SPA)</td>
    </tr>
    <tr>
        <td style="text-align: center;"><b>連結方式</b></td>
        <td style="text-align: center;"><b>輸入資料 (參數範例)</b></td>
        <td style="text-align: center;"><b>輸出資料 (JSON 範例)</b></td>
    </tr>
    <tr style="vertical-align: top;">
        <td>HTTP POST <br> URL: /events/{event_id}/registrations</td>
        <td>
            路徑參數：<br>
            <ul><li>event_id (integer, required)：活動唯一識別碼</li></ul>
            標頭： <br>
            <ul>
                <li>Authorization：Bearer &lt;access_token&gt;</li>
                <li>Accept：application/json</li>
            </ul>
            請求主體： <br>
            無 (Empty Body或 -d '') <br>
            </td>
        <td>
            HTTP 201 Created (首次報名成功)
            <pre style="font-family: consolas;">json
{
  "message": "報名成功",
  "registration_id": 108,
  "event_id": 2,
  "status": "registered",
  "registered_at": "2026-11-11T06:30:44.229Z",
  "registration_status": "已報名",
  "registered_count": 45,
  "registration_count": 45,
  "capacity": 50,
  "waitlist_position": null,
  "waitlist_count": 0,
  "already_registered": false
}</pre>
            HTTP 201 Created (額滿後加入候補，R3)
            <pre style="font-family: consolas;">json
{
  "message": "已加入候補，目前第 3 位",
  "registration_id": 109,
  "event_id": 2,
  "status": "waitlisted",
  "registered_at": "2026-11-11T06:31:02.512Z",
  "registration_status": "候補第 3 位",
  "registered_count": 50,
  "registration_count": 50,
  "capacity": 50,
  "waitlist_position": 3,
  "waitlist_count": 3,
  "already_registered": false
}</pre>
            HTTP 200 OK (已報名或已在候補中)：欄位同上，message 為「已報名」(候補中者為「已加入候補，目前第 N 位」)，already_registered 為 true，不寫入任何資料<br>
            HTTP 409 Conflict (報名失敗)：{"detail": {"code": "EVENT_FULL", "message": "名額已滿"}}，錯誤碼見「錯誤碼總表」
            HTTP 422 Validation Error (參數錯誤)
            <pre style="font-family: consolas;">json
{
  "detail": [
    {
      "loc": [
        "string",
        0
      ],
      "msg": "string",
      "type": "string",
      "input": "string",
      "ctx": {}
    }
  ]
}</pre>
        </td>
    </tr>
    <tr>
        <td colspan="3">對應介面描述</td>
    </tr>
    <tr>
        <td colspan="3">
            <ol style="padding-left: 2em;">
                <li>介面功能與目的：</li>
                提供已登入之一般使用者 (學生 / 教師 / 行政人員) 針對指定活動 (event_id) 送出報名請求
                <li>身分驗證與權限規則：</li>
                請求必須帶有有效之 Bearer Token (由後端依賴項 required_user 驗證)，若未帶或已過期，後端回傳 401 Unauthorized
                <li>狀態碼與防呆機制：</li>
                <ul>
                    <li>首次報名成功：若尚未報名且名額允許，後端建立 (或更新原列) 報名紀錄並回傳 HTTP 201 Created；registered_count 為鎖內以 COUNT 重新計算之正式人數，不另存計數欄位</li>
                    <li>重複報名處理：若該使用者先前已完成報名，後端不拋出例外，而是回傳 HTTP 200 OK，同時回傳欄位 "already_registered": true，供前端提示使用者已完成報名，避免重複寫入</li>
                    <li>被移出者：該使用者在此活動的紀錄為 removed 時回傳 409 REGISTRATION_REMOVED，不可再次報名 (SRD ER-US-D08)</li>
                    <li>檢查順序：活動不存在或非公開 404 EVENT_NOT_FOUND → 活動已取消 409 EVENT_CANCELLED → 已有有效紀錄回傳 200 → 已被移出 409 REGISTRATION_REMOVED → 活動已開始 409 EVENT_STARTED → 報名未開始 409 REGISTRATION_NOT_OPEN → 已截止 409 REGISTRATION_CLOSED → 資格 409 ELIGIBILITY_MISMATCH 與撞期 409 TIME_CONFLICT／WAITLIST_CONFLICT → 名額 409 EVENT_FULL／WAITLIST_FULL</li>
                    <li>參數驗證：若 event_id 型別不符 (例如傳入字串)，系統自動攔截並回傳 HTTP 422 Validation Error</li>
                </ul>
            </ol>
        </td>
    </tr>
</tbody></table>

### 錯誤碼總表

除 Pydantic 格式錯誤外，所有業務錯誤一律回傳 {"detail": {"code": "錯誤碼", "message": "中文訊息", ...附加欄位}}，前端依 code 決定顯示內容，不解析 message。R4 (ER-US-B16) 起前端依 code 從語系檔取得中英文訊息，訊息需要的變數 (例：retry_after_minutes、衝突活動名稱) 一律放在 detail 的附加欄位；message 保留中文，只在語系檔沒有該 code 時顯示。標示 R4 的錯誤碼尚未實作。Pydantic 格式錯誤回傳 422，detail 為欄位錯誤陣列 ({loc, msg, type})。下表依程式整理。

| 錯誤碼 | HTTP | 情境 | 對應 SRD |
|---|---|---|---|
| `PASSWORD_INCORRECT` | 400 | (R4) 修改密碼或刪除帳號時目前密碼錯誤；計入登入失敗次數，連續 5 次後回傳 LOGIN_LOCKED | ER-US-A09、ER-US-A13 |
| `LINK_INVALID` | 400 | 信箱驗證或重設密碼連結無效、過期或已使用 | FR-01-02、FR-01-05 |
| `CANCELLATION_LINK_INVALID` | 400 | 提醒信的取消入口無效、已過期或不是本人 | FR-06-06 |
| `AUTH_REQUIRED` | 401 | 未帶 Token 呼叫需登入之 API | FR-04-01 |
| `INVALID_TOKEN` | 401 | Token 無效、過期、已登出 (jti 已撤銷)、token_version 不符或帳號停用 | FR-01-04、FR-01-05 |
| `SESSION_IDLE_TIMEOUT` | 401 | (R4) 閒置超過 30 分鐘，該登入憑證已撤銷，須重新登入 | ER-US-A06 |
| `INVALID_CREDENTIALS` | 401 | 帳號不存在或密碼錯誤 (不區分) | FR-01-04 |
| `EMAIL_NOT_VERIFIED` | 403 | 信箱尚未驗證即登入 | FR-01-02 |
| `ADMIN_REQUIRED` | 403 | 非系統管理員呼叫 /admin API | FR-01-06 |
| `ADMIN_ROLE_IMMUTABLE` | 403 | 以單位權限指派功能變更系統管理員帳號 | FR-01-07 |
| `UNIT_FORBIDDEN` | 403 | 非該單位活動管理者執行管理操作 (系統管理員亦同) | FR-01-06、FR-03-07、NFR-05-03 |
| `EVENT_NOT_FOUND` | 404 | 活動不存在或非公開 | FR-02-04 |
| `REGISTRATION_NOT_FOUND` | 404 | 報到、移出、取消報名或申請取消時找不到本人或該活動的對應報名 | FR-04-11、FR-04-15、FR-04-19、FR-07-01 |
| `CANCELLATION_REQUEST_NOT_FOUND` | 404 | 取消申請不存在 | FR-04-16 |
| `UNIT_NOT_FOUND` / `EVENT_TYPE_NOT_FOUND` | 404 | 單位或活動類型不存在 | FR-03-12、FR-03-13 |
| `USER_NOT_FOUND` / `USER_OR_UNIT_NOT_FOUND` | 404 | 身分別更正或權限指派時找不到使用者或單位 | FR-01-07、FR-01-11 |
| `EMAIL_NOT_FOUND` | 404 | 手動重寄時找不到寄信紀錄 | FR-09-02 |
| `EMAIL_ALREADY_REGISTERED` | 409 | 信箱已註冊 | FR-01-01 |
| `PRIVACY_NOTICE_OUTDATED` | 409 | 註冊時同意的個資告知不是最新版本 | NFR-06-01 |
| `DOCUMENT_OUTDATED` | 409 | 確認的主辦規範不是最新版本 | FR-03-14 |
| `ORGANIZER_TERMS_REQUIRED` | 409 | 未確認最新版主辦規範即建立活動 | FR-03-14 |
| `ASSIGNMENT_NOT_ALLOWED` | 409 | 指派未驗證或停用的帳號，或指派至停用單位 | FR-01-07 |
| `UNIT_INACTIVE` | 409 | 以已停用單位建立活動 | FR-03-13 |
| `UNIT_IN_USE` / `EVENT_TYPE_IN_USE` | 409 | 刪除已被使用的單位或類型，或變更已作為系所使用的單位類型 | FR-03-12、FR-03-13 |
| `EVENT_TYPE_EXISTS` | 409 | 新增或改名後的活動類型名稱重複 | FR-03-12 |
| `SCHEDULE_OVERLAP_CONFIRMATION_REQUIRED` | 409 | 同單位活動時間重疊，需帶 confirm_overlap: true 重送 | FR-03-03 |
| `EVENT_NOT_EDITABLE` | 409 | 修改或取消已結束或已取消的活動 | FR-03-04、FR-03-05 |
| `REGISTRATION_DEADLINE_LOCKED` | 409 | 有效報名截止後延後報名截止時間 (ER-US-F06 釋出前) | FR-03-04 |
| `CAPACITY_BELOW_REGISTRATIONS` | 409 | 名額調低至少於目前正式人數 | FR-03-04 |
| `WAITLIST_BELOW_CURRENT` | 409 | 候補上限低於目前候補人數或關閉已有候補者之候補 | FR-03-11 |
| `EVENT_CANCELLED` | 409 | 對已取消活動報名或操作 | FR-03-05 |
| `EVENT_STARTED` | 409 | 活動開始後報名或取消報名 | FR-04-06 |
| `REGISTRATION_NOT_OPEN` | 409 | 報名開始前送出報名 | FR-04-06 |
| `REGISTRATION_CLOSED` | 409 | 有效截止 (含) 之後報名或直接取消 | FR-04-06、FR-04-10 |
| `REGISTRATION_REMOVED` | 409 | 已被活動管理者移出名單者再次報名同一活動 | FR-04-19 |
| `EVENT_FULL` | 409 | 名額已滿且未開放候補 (改報名正式名額時亦同) | FR-04-07 |
| `WAITLIST_FULL` | 409 | 名額與候補皆已額滿 | FR-04-08 |
| `ELIGIBILITY_MISMATCH` | 409 | 不符報名資格，回傳不符條件 | FR-04-04 |
| `TIME_CONFLICT` | 409 | 與已正式報名活動撞期，回傳衝突活動清單 | FR-04-05、FR-04-13 |
| `WAITLIST_CONFLICT` | 409 | 與候補中活動撞期，回傳可選操作 | FR-04-14 |
| `SWITCH_WAITLIST_CONFIRMATION_REQUIRED` | 409 | 正式報名者改報名到已額滿活動，未帶 accept_waitlist: true；回傳預計候補順位 waitlist_position | FR-04-12 |
| `SOURCE_STATUS_CHANGED` | 409 | 改報名時原活動的報名狀態已改變 | FR-04-12、FR-04-14 |
| `CANCELLATION_REQUEST_UNAVAILABLE` | 409 | 有效截止前 (應直接取消) 或活動開始後提出取消申請 | FR-04-15 |
| `CANCELLATION_REQUEST_PENDING` | 409 | 同筆報名已有待審取消申請 | FR-04-15 |
| `CANCELLATION_REQUEST_PROCESSED` | 409 | 審核已處理過的取消申請 | FR-04-16 |
| `CHECK_IN_UNAVAILABLE` | 409 | 報到時段外報到或撤銷報到 | FR-07-01、FR-07-02 |
| `ATTENDANCE_CORRECTION_CLOSED` | 409 | 活動結束前或結束超過 7 天後修正出席 | FR-07-05 |
| `ACCOUNT_HAS_MANAGEMENT_ROLE` | 409 | (R4) 系統管理員或仍有單位管理權限者刪除帳號，須先請系統管理員取消權限 | ER-US-A13 |
| `ACCOUNT_HAS_LOCKED_REGISTRATIONS` | 409 | (R4) 有已截止但尚未結束的正式報名 (含取消申請審核中)，回傳活動清單，須先申請取消 | ER-US-A13 |
| `FOLLOW_NOT_ALLOWED` | 409 | (R4) 關注已開始報名、已取消或已結束的活動 | ER-US-B15 |
| `GRADE_CONFIRMATION_NOT_APPLICABLE` | 409 | (R4) 非學生呼叫年級確認 | ER-US-A11 |
| `EMAIL_NOT_FAILED` | 409 | 手動重寄非 failed 狀態的信件 | FR-09-02 |
| `SCHOOL_EMAIL_REQUIRED` | 422 | 非學校信箱網域註冊 | FR-01-01 |
| `PRIVACY_CONSENT_REQUIRED` | 422 | 未勾選個資告知 | NFR-06-01 |
| `DEPARTMENT_INVALID` | 422 | 選擇的系所或行政單位不存在、已停用或類型不符身分別 | FR-01-01、FR-01-08 |
| `GRADE_REQUIRED` / `IDENTITY_REQUIRED` | 422 | 學生未填年級；個人資料缺少身分別 (須由系統管理員更正) | FR-01-08、FR-01-11 |
| `EVENT_TYPE_INVALID` | 422 | 活動類型不是啟用中的類型 | FR-03-12 |
| `EVENT_START_IN_PAST` | 422 | 建立活動或變更開始時間時，開始時間早於目前時間 | FR-03-02、FR-03-04 |
| `EVENT_TIME_INVALID` / `EVENT_FIELD_INVALID` | 422 | 修改活動後的時間順序或欄位組合不合規則 | FR-03-02、FR-03-04 |
| `ELIGIBILITY_UNIT_INVALID` | 422 | 報名資格限制包含不存在或已停用的單位 | FR-03-06、FR-03-13 |
| `SWITCH_SOURCE_INVALID` / `SWITCH_SOURCE_NOT_CONFLICTING` | 422 | 改報名的原活動與新活動相同，或兩者沒有撞期 | FR-04-12 |
| `DATE_RANGE_INVALID` | 422 | 日期篩選的開始日期晚於結束日期 | FR-02-03 |
| `PASSWORD_UNCHANGED` | 422 | (R4) 新密碼與目前密碼相同 | ER-US-A09 |
| `ACCOUNT_DELETION_CONFIRMATION_REQUIRED` | 422 | (R4) 刪除帳號未帶 confirm=true (二次確認) | ER-US-A13 |
| `COORDINATES_INVALID` | 422 | (R4) 座標超出範圍，或緯度與經度只提供其中一個 | FR-08-01 |
| `EMAIL_RATE_LIMITED` | 429 | 60 秒內重寄驗證信或重設密碼信，回傳 retry_after_seconds | FR-01-02、FR-01-05 |
| `LOGIN_LOCKED` | 429 | 連續失敗 5 次後鎖定中，回傳 retry_after_minutes | FR-01-09、NFR-05-04 |
| `DOCUMENT_NOT_PUBLISHED` | 503 | 系統尚未發布所需的個資告知或主辦規範 | NFR-06-01、FR-03-14 |

### 身分驗證與權限判定

- JWT 包含 sub (使用者 ID)、jti、ver (token_version)、iat、exp、iss 與 aud，不放入角色或可管理單位；有效期間 60 分鐘。
- 每次請求的檢查順序：驗證簽章與效期 → 查 revoked_tokens 確認 jti 未登出 → 比對 users.token_version 與 is_active → 需要單位權限的操作，即時查詢 unit_managers 是否存在 (user_id, unit_id)。
- users.role 的 CHECK 允許 member／manager／admin。權限判定只看 unit_managers (單位權限) 與 role = admin (系統管理)；manager 是指派或撤銷單位權限時同步寫入的衍生快取，只供使用者搜尋篩選與顯示，不作為權限依據。登入與 GET /auth/me 回應中的 role 與 managed_units 只供前端顯示入口。
- 因權限每次都查資料庫，系統管理員指派或撤銷單位權限後，該使用者下一次 API 操作即生效，不必重新登入 (SRD FR-01-07、FR-03-07)。前端進入管理頁時重新呼叫 GET /auth/me 更新選單。
- 重設密碼時遞增 token_version，使所有既有 Token 失效 (SRD FR-01-05)。R4 的修改密碼 (ER-US-A09) 同樣遞增 token_version，並在回應中換發新 Token，因此只有其他裝置被登出；修改成功後寄送「密碼已變更」通知信 (去重鍵 password-changed:{user_id}:{token_version})，信中不含密碼。
- 閒置登出 (R4，ER-US-A06，見設計議題 7)：登入時在 user_sessions 建立一列 (jti、user_id、last_activity_at、expires_at)。每次通過驗證的請求，若 last_activity_at 距今超過 60 秒才更新，以降低寫入量；距今超過 30 分鐘則撤銷該 jti (寫入 revoked_tokens)、刪除該列並回傳 401 SESSION_IDLE_TIMEOUT。閒置以伺服器時間判斷，前端計時器只負責在閒置 29 分鐘時顯示提示。
- 延續登入 (R4)：前端記錄使用者最後一次點擊、鍵盤或捲動，每分鐘若有新操作就呼叫 POST /auth/keepalive 更新 last_activity_at；提示框選「繼續使用」也呼叫此 API。Token 剩餘不到 10 分鐘時，keepalive 撤銷舊 jti 並回傳新 Token (200)，否則回傳 204。Token 效期仍為 60 分鐘 (NFR-05-05)，原憑證超過 1 小時一律被拒，活躍使用者則因換發而不會被登出。
- 刪除帳號 (R4，ER-US-A13) 後，該使用者的 Email 改為占位值，原信箱登入回傳 INVALID_CREDENTIALS，流程見 3.「刪除帳號流程」。
- 名單查看與匯出 (II-06 的 registrations、II-15) 只檢查 unit_managers，系統管理員也不例外：未獲該單位授權的 admin 回傳 403 UNIT_FORBIDDEN。SRD ER-US-I03 釋出後，再於此處加入 admin 例外 (SRD P9、NFR-06-02)。

### 時間與時區設計

- 儲存：資料庫 DATETIME 欄位一律存 UTC 時間 (不帶時區)，ORM 讀出後補上 UTC 時區資訊再參與計算。
- 傳輸：API 輸入與輸出皆為 ISO 8601 並帶時區 (例：2026-12-01T05:10:00Z)。前端送出時把使用者輸入的台灣時間轉為 UTC；後端收到不帶時區的時間字串時回傳 422。
- 顯示：畫面與信件一律轉為台灣時間 (Asia/Taipei，UTC+8，無日光節約) 顯示，格式為 YYYY/MM/DD HH:mm (SRD 共通規則「時間基準」)。
- 比較：所有期間採「含開始、不含截止」，以伺服器 UTC 現在時間比較；例：registration_opens_at ≤ now < registration_closes_at 才可報名。
- 以「日」為單位的規則先換算為台灣日期再轉回 UTC：報到時段為活動開始當天 (台灣日期) 00:00 起至活動結束前，跨日活動只能在開始當天報到；出席修正期限、提醒信、自動核准等以小時計算者直接以 UTC 相減。每日備份以台灣日期判斷當天是否已執行。
- 日期篩選 (date_from、date_to) 視為台灣日期的整天區間，即 [date_from 00:00, date_to 隔日 00:00) 台灣時間。月曆 (R4) 也依台灣日期分組，23:30 開始的活動算在當天。
- 學年 (R4，ER-US-A11)：以台灣日期判斷，8 月 1 日起為新學年，例如 2026/08/01～2027/07/31 為 2026 學年。

---

## 3. 流程設計 (Process Design)

以 UML 活動圖與狀態轉換圖 (State Transition Diagram) 呈現系統的核心動態運作邏輯，包含「高併發活動報名與防超賣交易流程」以及「活動生命週期狀態轉換」。

### 核心活動報名與防超賣流程

此流程展示使用者點擊報名後，前端、後端 API 與 MySQL 資料庫如何透過交易悲觀鎖 (SELECT … FOR UPDATE) 協同運作，確保名額不超賣且防止重複報名：

```mermaid
flowchart TD
    subgraph Frontend ["前端應用程式 (Vue 3 SPA)"]
        A([開始：點擊「立即報名」]) --> B{檢查本地是否已登入?}
        B -- 否 --> C[導向登入頁並記錄原活動頁路徑<br/>僅接受站內相對路徑]
        C --> Z1([結束])
        B -- 是 --> D[發送 POST /events/id/registrations<br/>夾帶 Bearer Token]
        D --> E{接收後端回應}
        E -- "201 registered / waitlisted" --> F[顯示「報名成功」或「已加入候補，第 N 位」<br/>以回應中的人數更新畫面]
        E -- "200 already_registered" --> G[提示「您已報名過此活動」]
        E -- "409 + 錯誤碼" --> H[依錯誤碼顯示原因<br/>額滿、未開放、已截止、資格不符、撞期、已被移出等]
        F --> Z2([結束])
        G --> Z2
        H --> Z2
    end

    subgraph Backend ["後端服務 (FastAPI)"]
        D --> I{驗證 Token 與 token_version}
        I -- 無效或過期 --> I1[回傳 401 AUTH_REQUIRED / INVALID_TOKEN]
        I -- 通過 --> J[開啟資料庫交易 Transaction]
        J --> K[鎖定全域報名流程鎖<br/>再 SELECT ... FOR UPDATE 鎖定該活動資料列]
        K --> K2{活動已取消?}
        K2 -- 是 --> O[回滾交易，回傳 409 + 對應錯誤碼]
        K2 -- 否 --> L{該使用者在此活動已有<br/>registered 或 waitlisted 紀錄?}
        L -- 是 --> M[提交交易，回傳 200<br/>already_registered = true]
        L -- 否 --> L2{紀錄為 removed?<br/>已被管理者移出}
        L2 -- 是 --> O2[回傳 409 REGISTRATION_REMOVED]
        L2 -- 否 --> N{活動開始、報名期間、資格、撞期檢查}
        N -- 不通過 --> O
        N -- 通過 --> N2{鎖內以 COUNT 計算正式人數<br/>是否小於名額?}
        N2 -- 是 --> P1[目標狀態 = registered]
        N2 -- 否，且候補未滿 --> P2[目標狀態 = waitlisted]
        N2 -- 否，未開候補或候補已滿 --> O
        P1 --> P{已有 cancelled /<br/>not_promoted 舊紀錄?}
        P2 --> P
        P -- 是 --> P3[UPDATE 該列為目標狀態<br/>revision + 1，重設 registered_at / waitlisted_at]
        P -- 否 --> P4[INSERT 新紀錄，revision = 1]
        P3 --> MAIL[將確認信寫入 outgoing_emails]
        P4 --> MAIL
        MAIL --> Q[提交交易 Commit<br/>釋放資料列鎖定]
        Q --> R[回傳 201<br/>already_registered = false]
    end

    subgraph Database ["關聯式資料庫 (MySQL)"]
        K -. 鎖定 Event Row .-> K
        MAIL -. 同一交易寫入 .-> MAIL
    end
```

- 報名資料表以 (user_id, event_id) 唯一鍵保證同一人同一活動只有一列；取消後重新報名時更新原列並將 revision 加 1，而不是新增一列，因此不會違反唯一鍵 (SRD ER-US-E02)。被管理者移出的紀錄狀態為 removed，不可重新報名 (SRD ER-US-D08)。系統不另存狀態歷程：報名列保存目前狀態、cancelled_at 與 cancellation_reason，移出、名單匯出等管理操作另寫入 audit_logs (見設計議題 4)。
- 會改變名額或候補的操作 (報名、取消、改報名、移出、修改活動、排程結算) 都先鎖定 registration_workflow_locks 的單一資料列，再依活動 id 由小到大鎖定活動列，避免改報名同時鎖兩個活動時發生死結 (見設計議題 8)。
- 正式人數不另存欄位，在活動列鎖定期間以 COUNT(status = 'registered') 計算，避免計數欄位與實際紀錄不一致。
- 時間判斷一律以伺服器 UTC 時間比較，報名期間採「含開始、不含截止」(SRD 共通規則「時間基準」)；畫面與信件再轉為台灣時間顯示 (見 2.「時間與時區設計」)。

### 背景排程工作設計

worker.py 以單一迴圈每 5 秒依序執行：排程工作 (r3.process_scheduled) → 每日備份 (operations.run_daily_backup) → 寄信佇列 (operations.process_mail)。排程工作在同一筆交易中先鎖定全域報名流程鎖，因此同時啟動多個 worker 也會依序執行；各工作以結算欄位或去重鍵確保重跑不會重複處理。排程只挑出仍有待辦工作的活動：截止已到但 deadline_settled_at 為空、結束已到但 attendance_settled_at 為空、尚未開始且已截止或 24 小時內開始，以及仍有 pending 取消申請的活動；已結算完成的活動不再被掃描。R4 的關注通知另以 event_follows.notified_at 為空的資料列挑選。

| 工作 | 觸發頻率 | 處理內容 | 對應 SRD | 冪等依據 |
|---|---|---|---|---|
| 寄信佇列處理 | 每 5 秒 | 取出 next_attempt_at 已到的 pending 信件 (MySQL 以 FOR UPDATE SKIP LOCKED 取件)，先標為 sending 並給 5 分鐘租約再寄出；失敗寫入 email_attempts，依 1、2、4 分鐘間隔重試，首次寄送加 3 次重試仍失敗標為 failed；已因改期或重新報名而過時的提醒信標為 cancelled 不寄出 | FR-09-02、NFR-07-01 | outgoing_emails.deduplication_key 唯一、status |
| 每日備份 | 每 5 秒檢查一次 | 台灣日期當天尚無備份紀錄時執行：SQLite 使用 sqlite3 backup API，MySQL 使用 mysqldump；寫入 backup_records 並刪除 7 天前的備份，失敗時寄信給系統管理員 | FR-09-03、NFR-07-03 | 當天已有任一筆 backup_records 即跳過 |
| 活動前 24 小時提醒 | 每 5 秒 | starts_at − 24h ≤ 現在 < starts_at 時，對在 starts_at − 24h 之前已正式報名者寄提醒信 (附取消／申請入口)；改期後依新開始時間重新產生 | FR-06-06 | 去重鍵 reminder:{registration_id}:{revision}:{starts_at} |
| 報名截止結算 | 每 5 秒 | 有效截止已到且 deadline_settled_at 為空：仍在候補者改為 not_promoted 並寄未遞補通知，最後寫入 deadline_settled_at | FR-04-10、FR-06-05 | deadline_settled_at 有值即跳過；通知去重鍵 not-promoted:{registration_id}:{revision} |
| 取消申請提醒與自動核准 | 每 5 秒 | auto_approve_at − 24h 到達且未提醒者寄提醒給單位管理者 (送出到自動核准不足 24 小時者不提醒)；auto_approve_at 到達仍為 pending 者改為 auto_approved、報名改為 cancelled 並通知申請者；活動改期時依新開始時間重算 auto_approve_at | FR-04-15、FR-06-07、FR-06-08 | cancellation_requests.reminder_sent_at、status |
| 關注活動報名開始通知 (R4) | 每 5 秒 | 報名開始時間已到、活動未取消，且 event_follows.notified_at 為空的關注者，寄「報名開始」通知並寫入 notified_at。修改報名開始時間時以新時間為準，改到過去的時間會在下一輪立即通知。活動在報名開始前被取消時，由取消活動的交易寄「活動取消」通知給尚未通知的關注者並寫入 notified_at，不經排程 | ER-US-B15 | event_follows.notified_at；去重鍵 follow-open:{event_id}:{user_id}、follow-cancel:{event_id}:{user_id} |
| 缺席結算 | 每 5 秒 | ends_at 已到且 attendance_settled_at 為空：events.check_in_used 為真時，其餘出席狀態為 unrecorded 的正式報名者記為 absent，否則維持 unrecorded；最後寫入 attendance_settled_at | FR-07-05 | attendance_settled_at 有值即跳過 |

### 刪除帳號流程 (R4)

ER-US-A13 的刪除帳號 (POST /me/account-deletion) 依下列順序在同一筆交易中完成，任一步失敗整筆回復：

1. 驗證：confirm 須為 true (二次確認)，並重新驗證密碼；密碼錯誤回傳 PASSWORD_INCORRECT 並計入 login_throttles。
2. 角色檢查：系統管理員，或 unit_managers 仍有資料者，回傳 409 ACCOUNT_HAS_MANAGEMENT_ROLE，須先請系統管理員取消權限。
3. 鎖定：取得 registration_workflow_locks，再依活動 id 排序鎖定相關活動列 (同設計議題 8)，避免與報名、遞補或另一個分頁的刪除同時執行。
4. 報名檢查：有已截止但尚未結束的正式報名 (含取消申請審核中) 時回傳 409 ACCOUNT_HAS_LOCKED_REGISTRATIONS 與活動清單。
5. 取消報名：尚未截止的正式報名改為 cancelled 並觸發遞補 (ER-US-E05)，尚未截止的候補改為 cancelled，後方順位前進 (ER-US-E03)。已結束活動的報名與出席狀態保留，出席統計不變。
6. 去識別化：保留 users 資料列，使報名紀錄的外鍵不變。email 改為 deleted-{id}@invalid (唯一，原信箱可重新註冊)，name 改為「已刪除使用者」，password_hash 改為無法登入的隨機值，identity、department_id、grade、consent_at、privacy_version、privacy_locale、grade_confirmed_year 清空，is_active 與 email_verified 設為 FALSE，token_version 加 1。
7. 清除關聯資料：刪除 account_tokens、以原信箱為鍵的 account_requests 與 login_throttles、event_follows、user_sessions；撤銷目前的 jti。尚未寄出的信件標為 cancelled，已寄出信件的收件人改為占位值。
8. 稽核：寫入 audit_logs (action account.delete)，details 只記使用者編號，不記個資。刪除前已寫入的稽核紀錄依 FR-09-01 不可修改，保存期滿後再依 ER-US-J04 (未排定) 處理。

### 活動狀態轉換圖

活動狀態主要由伺服器時間與報名人數自動驅動，僅「已取消」由活動管理者手動觸發。管理者調高名額或延長報名截止時，狀態依新條件重新計算；已結束的活動不可取消 (SRD F07)。延長截止的兩條轉換只在 SRD ER-US-F06 (未排定) 釋出後才發生；報名截止前延後截止時間 (SRD ER-US-F01) 只改變截止時間，不經過這兩條轉換；F06 釋出前，截止後延後截止回傳 409 REGISTRATION_DEADLINE_LOCKED (SRD FR-03-04)。F06 釋出時需另行設計恢復候補：清除 deadline_settled_at，並將未自行取消的 not_promoted 紀錄改回候補並依原順位排列：

```mermaid
stateDiagram-v2
    [*] --> 報名未開始 : 管理者建立活動
    報名未開始 --> 開放中 : 到達報名開始時間
    開放中 --> 已額滿 : 正式人數達上限
    已額滿 --> 開放中 : 截止前有人取消報名
    已額滿 --> 開放中 : 管理者調高名額
    開放中 --> 已截止 : 到達報名截止時間
    已額滿 --> 已截止 : 到達報名截止時間
    已截止 --> 進行中 : 到達活動開始時間
    已截止 --> 開放中 : 延長報名截止 (未額滿，ER-US-F06 釋出後)
    已截止 --> 已額滿 : 延長報名截止 (已額滿，ER-US-F06 釋出後)
    進行中 --> 已結束 : 到達活動結束時間
    已結束 --> [*]

    報名未開始 --> 已取消 : 管理者取消活動
    開放中 --> 已取消 : 管理者取消活動
    已額滿 --> 已取消 : 管理者取消活動
    已截止 --> 已取消 : 管理者取消活動
    進行中 --> 已取消 : 管理者取消活動
    已取消 --> [*]
```

---

## 4. 使用者畫面設計 (User Interface Design)

畫面一：網頁主頁
 ![1_網頁主頁](https://hackmd.io/_uploads/ry3HmOcRGg.png)

畫面二：活動詳情頁
 ![2_活動詳情頁](https://hackmd.io/_uploads/r1xvX_5Czl.png)

畫面三：個人活動管理
 ![3_個人活動管理](https://hackmd.io/_uploads/Bkv_m_50Gx.png)

畫面四：活動建立者建立活動
 ![4_活動建立者建立活動](https://hackmd.io/_uploads/ryztX_cAfg.png)

畫面五：活動建立者活動管理
 ![5_活動建立者活動管理](https://hackmd.io/_uploads/rk5YmO5Afl.png)

畫面六：系統管理員系統管理
 ![6_系統管理員系統管理](https://hackmd.io/_uploads/Sk-cQu9RGg.png)

### 畫面與需求、介面對應

| 畫面 | 主要內容 | 對應 SRD | 使用 API | 前端檔案 |
|---|---|---|---|---|
| 畫面一 網頁主頁 | 活動卡片 (封面、名稱、時間、地點、主辦單位、人數)、關鍵字與類型／日期篩選、分頁；R4 起含只顯示可報名、包含已結束活動與月曆檢視 | FR-02-01～03、FR-02-07、ER-US-B06、ER-US-B13、ER-US-B14 | GET /events、GET /event-types、GET /units、II-20 | Home.vue、EventCard.vue、EventCalendar.vue |
| 畫面二 活動詳情頁 | 活動完整資訊、報名按鈕各狀態、取消報名、候補順位、取消申請、分享 QR Code；R4 起含活動地圖、關注按鈕、主辦單位連結，已結束活動不顯示報名按鈕 | FR-02-04～06、FR-04-01～15、FR-08-01、ER-US-B10、ER-US-B14、ER-US-B15 | GET /events/{id}、II-07、II-13、II-14、II-21、II-22 | EventDetail.vue、CancellationRequest.vue、EventMap.vue |
| 畫面三 個人活動管理 | 即將參加 (含候補與審核中)、歷史紀錄與出席狀態 | FR-05-01、FR-05-02 | GET /me/events、GET /me/events/history | MyEvents.vue |
| 畫面四 建立活動 | 主辦單位、名稱、類型、描述、聯絡方式、注意事項、活動與報名起訖、名額、候補與資格 (R3)；R4 起可在地圖點選地點座標 (選填) | FR-03-01～03、FR-03-06、FR-03-10～11、FR-03-14、FR-08-01 | POST /events、POST /organizer-terms/acknowledgements、II-22 | CreateEvent.vue、EventForm.vue、OrganizerTerms.vue、OrganizerTermsPanel.vue、OverlapWarningDialog.vue、MapPicker.vue |
| 畫面五 活動管理 | 所屬單位活動列表、修改、取消、名單、QR Code；R3 起含候補、匯出、移出、取消申請審核、報到 | FR-03-04～05、FR-03-07～09、FR-04-16、FR-04-19、FR-07-01～05 | II-06、II-13～II-15 | ManageEvents.vue、EditEvent.vue、Roster.vue、ManageCancellationRequests.vue、CheckIn.vue、ManageAttendance.vue |
| 單位活動列表 (R4) | 單位名稱與該單位的活動，預設包含已結束活動 | ER-US-B10、ER-US-B14 | GET /units/{id}、GET /events?unit_id= | UnitEvents.vue |
| 畫面六 系統管理 | 使用者搜尋與單位權限、單位與類型維護、文件發布、寄信失敗、備份；R3 起含身分別更正與稽核查詢 | FR-01-06～07、FR-01-10～11、FR-03-12～13、FR-09-01～03 | II-10～II-12、II-17 | Admin.vue、components/admin/ (含 AdminAuditLogs.vue、IdentityCorrectDialog.vue) |

登入、註冊、信箱驗證、忘記與重設密碼 (Login.vue 等，FR-01-01～05、FR-01-09) 與 FAQ (Faq.vue，FR-02-07)、個人資料修改 (Profile.vue，FR-01-08) 為標準表單頁，本版不另附畫面圖。R3 的取消申請 (CancellationRequest.vue)、取消申請審核 (ManageCancellationRequests.vue)、現場報到 (CheckIn.vue)、出席修正 (ManageAttendance.vue) 與稽核查詢 (AdminAuditLogs.vue) 前端已完成，畫面截圖待補。R4 的個人資料頁擴充 (修改密碼、刪除帳號、語言偏好，Profile.vue)、閒置登出提示 (IdleLogoutDialog.vue)、年級確認 (GradeConfirmDialog.vue) 與單位活動列表 (UnitEvents.vue) 為標準表單或對話框，畫面於實作後補上；全站文字改由 i18n 語系檔提供 (ER-US-B16)。

### 功能需求與介面追溯

| SRD 功能需求 | 介面 (II-xx) | 後端模組 | 備註 |
|---|---|---|---|
| FR-01-01～05、FR-01-09 帳號註冊、驗證、登入、重設密碼、鎖定 | II-02、II-03 | api.py → services.py、security.py | 鎖定與未驗證錯誤碼見登入介面 |
| FR-01-06～07 權限檢查與單位管理者 | II-11 (PUT／DELETE managers) | services.py | 每次請求即時查 unit_managers |
| FR-01-08 個人資料修改 | II-16 | r3.py | R3 |
| FR-01-10～11 使用者搜尋、身分別更正 | II-11 (GET /admin/users)、II-17 | services.py、r3.py | 更正寫入 audit_logs |
| FR-01-12 系統初始化 | 無 (init_db.py、init_data.py) | — | 部署腳本 |
| FR-02-01～05 活動列表、搜尋、篩選、詳情、個人狀態 | II-04、II-09 | services.py | 查詢參數見「介面通則」 |
| FR-02-06 分享連結與 QR Code | II-06 (GET /events/{id}/qr) | services.py | — |
| FR-02-07 FAQ | II-10、II-11 (POST /admin/documents/{kind}) | site.py | — |
| FR-03-01～03、FR-03-14 建立活動、時間檢查、重疊提醒、主辦規範 | II-05、II-10 | services.py、site.py | — |
| FR-03-04～05 修改與取消活動 | II-06 (PATCH、cancel) | services.py | 觸發 FR-06-02、FR-06-03 寄信 |
| FR-03-06、FR-03-10～11 資格、人數下限、候補設定 | II-05、II-06 (PATCH) | services.py、r3.py | R3 |
| FR-03-07～09 單位共管、名單、CSV 匯出 | II-06、II-15 | services.py、r3.py | 匯出寫入 audit_logs |
| FR-03-12～13 類型與單位維護 | II-11 | services.py | 已使用者回傳 409 *_IN_USE |
| FR-04-01～07、FR-04-11 報名與截止前取消 | II-07 | services.py、r3.py | 流程見 3.「核心活動報名與防超賣流程」 |
| FR-04-08～10、FR-04-12～14、FR-04-18～19 候補、遞補、改報名、移出 | II-13 | r3.py、worker.py | 截止結算由排程執行；被移出者不可再報名 |
| FR-04-15～17 截止後取消申請與改期取消 | II-14 | r3.py、worker.py | 72 小時自動核准由排程執行 |
| FR-05-01～02 個人專區 | II-08 | services.py | — |
| FR-06-01～09 通知信 | 無直接 API (寫入 outgoing_emails) | operations.py、worker.py | 寄送見 3.「背景排程工作設計」 |
| FR-07-01～05 報到、出席與統計 | II-15 | r3.py、worker.py | 缺席結算由排程執行 |
| FR-08-01 Google 地圖 | II-22 | services.py、前端 EventMap.vue、MapPicker.vue | R4；FR-08-02 (Google 日曆) 仍未排定，見第 9 章 |
| FR-01-13、FR-01-14、FR-01-16 閒置登出、修改密碼、刪除帳號 | II-18 | security.py、r4.py | R4 |
| FR-01-15、FR-02-12 年級確認、中英文介面 | II-19 | r4.py、前端 i18n | R4 |
| FR-02-08～11 只顯示可報名、單位活動列表、月曆、已結束活動 | II-20 | services.py | R4 |
| FR-06-10 關注活動與報名開始通知 | II-21 | r4.py、worker.py | R4；通知由排程寄送 |
| FR-09-01 稽核紀錄 | II-17 (GET /admin/audit-logs) | api.py、r3.py | 只可新增，保護方式見 5.1 輔助資料表 |
| FR-09-02～03 寄信失敗重寄、每日備份 | II-12 | operations.py、worker.py | — |

---

## 5. 資料設計 (Data Design)

### 5.1 資料庫 Schema

#### 實體關聯圖 (ERD)

1. 核心實體與關聯

```mermaid
flowchart LR
  units["單位<br/>units"]:::entity
  users["使用者<br/>users"]:::entity
  events["活動<br/>events"]:::entity
  regs["報名<br/>registrations"]:::entity

  r_belong{"隸屬"}:::rel
  r_manage{"管理<br/>unit_managers"}:::rel
  r_host{"主辦"}:::rel
  r_create{"建立<br/>owner_id"}:::rel
  r_submit{"提出"}:::rel
  r_reg{"被報名"}:::rel

  units ---|1| r_belong ---|N| users
  units ---|M| r_manage ---|N| users
  units ---|1| r_host ---|N| events
  users ---|1| r_create ---|N| events
  users ---|1| r_submit ---|N| regs
  events ---|1| r_reg ---|N| regs

  classDef entity fill:#EEEDFE,stroke:#534AB7,color:#3C3489
  classDef rel fill:#E1F5EE,stroke:#0F6E56,color:#085041
```

2. 使用者與單位的屬性

```mermaid
flowchart LR
  users["使用者<br/>users"]:::entity
  units["單位<br/>units"]:::entity

  users --- u1(["<u>編號 id</u>"]):::attr
  users --- u2(["信箱 email"]):::attr
  users --- u3(["姓名 name"]):::attr
  users --- u4(["密碼雜湊 password_hash"]):::attr
  users --- u5(["系統角色 role"]):::attr
  users --- u6(["是否啟用 is_active"]):::attr
  users --- u7(["身分別 identity"]):::attr
  users --- u8(["系所 department_id"]):::attr
  users --- u9(["年級 grade"]):::attr
  users --- u10(["信箱已驗證 email_verified"]):::attr
  users --- u11(["憑證版本 token_version"]):::attr
  users --- u12(["同意時間 consent_at"]):::attr
  users --- u13(["告知版本 privacy_version"]):::attr
  users --- u14(["確認年級學年 grade_confirmed_year (R4)"]):::attr
  users --- u15(["語言 locale (R4)"]):::attr
  users --- u16(["同意語言 privacy_locale (R4)"]):::attr

  units --- n1(["<u>編號 id</u>"]):::attr
  units --- n2(["名稱 name"]):::attr
  units --- n3(["類型 kind"]):::attr
  units --- n4(["是否啟用 is_active"]):::attr

  classDef entity fill:#EEEDFE,stroke:#534AB7,color:#3C3489
  classDef attr fill:#F1EFE8,stroke:#5F5E5A,color:#444441
```

3. 活動與報名的屬性

```mermaid
flowchart LR
  events["活動<br/>events"]:::entity
  regs["報名<br/>registrations"]:::entity

  events --- e1(["<u>編號 id</u>"]):::attr
  events --- e2(["名稱 name"]):::attr
  events --- e3(["類型 category"]):::attr
  events --- e4(["地點 location"]):::attr
  events --- e5(["描述 description"]):::attr
  events --- e6(["聯絡方式 contact_information"]):::attr
  events --- e7(["注意事項 notes"]):::attr
  events --- e8(["活動時間 starts_at / ends_at"]):::attr
  events --- e9(["報名期間 registration_opens_at / closes_at"]):::attr
  events --- e10(["名額 capacity"]):::attr
  events --- e11(["是否公開 is_public"]):::attr
  events --- e12(["是否取消 is_cancelled"]):::attr
  events --- e13(["取消原因 cancellation_reason"]):::attr
  events --- e14(["開放候補 waitlist_enabled"]):::attr
  events --- e15(["候補上限 waitlist_capacity"]):::attr
  events --- e16(["資格限制 eligibility_*"]):::attr
  events --- e17(["取消時間 cancelled_at"]):::attr
  events --- e18(["使用報到 check_in_used"]):::attr
  events --- e19(["通知版本 notification_revision"]):::attr
  events --- e20(["結算時間 deadline_settled_at / attendance_settled_at"]):::attr
  events --- e21(["座標 latitude / longitude (R4)"]):::attr

  regs --- g1(["<u>編號 id</u>"]):::attr
  regs --- g2(["報名時間 registered_at"]):::attr
  regs --- g3(["狀態 status"]):::attr
  regs --- g4(["取消時間 cancelled_at"]):::attr
  regs --- g5(["出席狀態 attendance_status"]):::attr
  regs --- g6(["候補時間 waitlisted_at"]):::attr
  regs --- g7(["報到時間 checked_in_at"]):::attr
  regs --- g8(["版本號 revision"]):::attr
  regs --- g9(["取消原因 cancellation_reason"]):::attr

  classDef entity fill:#EEEDFE,stroke:#534AB7,color:#3C3489
  classDef attr fill:#F1EFE8,stroke:#5F5E5A,color:#444441
```

4. 輔助資料表

```mermaid
flowchart TB
  users["使用者<br/>users"]:::entity
  revoked["已撤銷憑證<br/>revoked_tokens"]:::entity
  tokens["帳號憑證<br/>account_tokens"]:::entity
  audit["稽核紀錄<br/>audit_logs"]:::entity
  ack["主辦規範確認<br/>organizer_acknowledgements"]:::entity
  docs["發布文件<br/>published_documents"]:::entity
  outbox["寄信佇列<br/>outgoing_emails"]:::entity
  attempts["失敗歷程<br/>email_attempts"]:::entity
  events["活動<br/>events"]:::entity
  regs["報名<br/>registrations"]:::entity
  creq["截止後取消申請<br/>cancellation_requests"]:::entity
  throttle["登入節流<br/>login_throttles"]:::standalone
  backup["備份紀錄<br/>backup_records"]:::standalone
  requests["帳號請求<br/>account_requests"]:::standalone
  types["活動類型<br/>event_types"]:::standalone
  wlock["報名流程鎖<br/>registration_workflow_locks"]:::standalone
  follows["關注活動 (R4)<br/>event_follows"]:::entity
  sessions["登入工作階段 (R4)<br/>user_sessions"]:::entity

  r_logout{"登出"}:::rel
  r_hold{"持有"}:::rel
  r_op{"操作"}:::rel
  r_confirm{"確認"}:::rel
  r_agree{"同意"}:::rel
  r_confirmed{"被確認"}:::rel
  r_retry{"重試"}:::rel

  users ---|1| r_logout ---|N| revoked
  users ---|1| r_hold ---|N| tokens
  users ---|1| r_op ---|N| audit
  users ---|1| r_confirm ---|N| ack
  docs ---|1| r_agree ---|N| users
  docs ---|1| r_confirmed ---|N| ack
  outbox ---|1| r_retry ---|N| attempts

  r_req{"申請"}:::rel
  r_notify{"通知"}:::rel
  regs ---|1| r_req ---|N| creq
  regs ---|1| r_notify ---|N| outbox

  r_follow{"關注"}:::rel
  r_followed{"被關注"}:::rel
  r_session{"登入"}:::rel
  users ---|1| r_follow ---|N| follows
  events ---|1| r_followed ---|N| follows
  users ---|1| r_session ---|N| sessions
  classDef entity fill:#EEEDFE,stroke:#534AB7,color:#3C3489
  classDef standalone fill:#F1EFE8,stroke:#5F5E5A,color:#444441
  classDef rel fill:#E1F5EE,stroke:#0F6E56,color:#085041
```

#### 資料表綱要

本系統資料庫採用 MySQL (InnoDB 引擎、utf8mb4 編碼)。以下列出核心業務資料表之欄位定義與約束條件：

1. 使用者資料表 (users)
    儲存全校師生、訪客註冊帳號、身分屬性及個資同意紀錄

| 欄位名稱 | 資料型別 | 鍵值 / 約束條件 | 說明 |
|---|---|---|---|
| `id` | INT | `PK` | 使用者唯一識別碼 |
| `email` | VARCHAR(254) | `UNIQUE`, `NOT NULL` | 學校信箱 (登入帳號)；刪除帳號 (R4) 後改為唯一的占位值 deleted-{id}@invalid |
| `name` | VARCHAR(100) | `NOT NULL` | 使用者姓名 |
| `password_hash` | VARCHAR(255) | `NOT NULL` | 密碼雜湊 (pwdlib／Argon2id，含隨機鹽) |
| `role` | VARCHAR(20) | `DEFAULT 'member'`, `CHECK` | 系統角色 (member / manager / admin)。admin 由初始化腳本指定；manager 是 unit_managers 的衍生快取，指派或撤銷單位權限時同步更新，只供搜尋與顯示，權限判定一律查 unit_managers (見設計議題 3) |
| `is_active` | BOOLEAN | `DEFAULT TRUE` | 帳號是否啟用 (停用控管) |
| `identity` | VARCHAR(20) | `NULL`, `CHECK` | 身分別 (student / teacher / staff) |
| `department_id` | INT | `FK (units.id)`, `NULL` | 所屬系所／單位 ID |
| `grade` | INT | `NULL` | 年級 (身分別為學生時必填)。值域 1～6：1～4 為大學部 1～4 年級 (延修生選 4)，5～6 為研究所 1～2 年級 (延修生選 6) (SRD 共通規則「年級」)；由 API 驗證，資料庫不設 CHECK |
| `email_verified` | BOOLEAN | `DEFAULT FALSE` | 信箱是否已完成驗證 |
| `token_version` | INT | `DEFAULT 0` | 憑證版本號 (重設密碼時遞增以使舊登入失效) |
| `consent_at` | DATETIME | `NULL` | 同意個資告知事項之時間戳記 |
| `privacy_version` | INT | `NULL` | 同意之個資告知事項版本號 |
| `privacy_locale` | VARCHAR(10) | `NULL` | 同意個資告知時所看的語言 (zh-TW / en，R4，ER-US-B16) |
| `grade_confirmed_year` | INT | `NULL` | 最近一次確認年級的學年 (R4，ER-US-A11)。註冊、修改年級 (A10)、身分別更正為學生時寫入當學年；上線時既有學生補為當學年。身分別為學生且此值早於目前學年時，登入回應的 grade_confirmation_required 為 true |
| `locale` | VARCHAR(10) | `DEFAULT 'zh-TW'`, `CHECK` | 介面與信件語言 (zh-TW / en，R4，ER-US-B16) |

2. 單位資料表 (units)、單位管理者關聯表(unit_managers)
    實現「活動歸屬於單位而非個人」以及「一位管理者可跨多單位」的多對多權限設計

- 單位資料表

| 欄位名稱 | 資料型別 | 鍵值 / 約束條件 | 說明 |
|---|---|---|---|
| `id` | INT | `PK` | 單位唯一識別碼 |
| `name` | VARCHAR(100) | `NOT NULL` | 單位名稱 (系所、行政單位或社團名) |
| `kind` | VARCHAR(20) | `DEFAULT 'department'`, `CHECK` | 單位類型 (department / office / club) |
| `is_active` | BOOLEAN | `DEFAULT TRUE` | 單位是否啟用 |

- 單位管理者關聯表

| 欄位名稱 | 資料型別 | 鍵值 / 約束條件 | 說明 |
|---|---|---|---|
| `user_id` | INT | `PK`, `FK (users.id)` | 活動管理者帳號 ID |
| `unit_id` | INT | `PK`, `FK (units.id)`, `INDEX` | 授權管理之單位 ID |

3. 活動資料表 (events)
    儲存活動基本資訊、報名區間、名額與候補設定，並透過資料庫 CHECK 約束確保時間邏輯正確

| 欄位名稱 | 資料型別 | 鍵值 / 約束條件 | 說明 |
|---|---|---|---|
| `id` | INT | `PK` | 活動唯一識別碼 |
| `unit_id` | INT | `FK (units.id)`, `INDEX` | 主辦單位 ID (權限判斷依據) |
| `owner_id` | INT | `FK (users.id)` | 原始建立者 ID (僅作歷史紀錄保留) |
| `name` | VARCHAR(200) | `NOT NULL` | 活動名稱 |
| `category` | VARCHAR(100) | `NOT NULL` | 活動類型名稱。建立或變更類型時由 API 檢查須為 event_types 中啟用的名稱 (不設外鍵)；類型被活動使用後不可刪除，只能停用 (SRD FR-03-12) |
| `location` | VARCHAR(255) | `NOT NULL` | 活動地點 |
| `description` | TEXT | `NOT NULL` | 活動詳細描述 |
| `contact_information` | VARCHAR(255) | `NOT NULL` | 主辦單位聯絡方式 |
| `notes` | TEXT | NULL | 活動注意事項 |
| `starts_at` / `ends_at` | DATETIME | `INDEX`, `CHECK` | 活動起訖時間 (約束：ends_at > starts_at) |
| `registration_opens_at` / `closes_at` | DATETIME | `CHECK` | 報名起訖時間 (約束：opens < closes <= starts) |
| `capacity` | INT | `NULL`, `CHECK` | 名額上限 (NULL 為不限；否則須 > 0) |
| `is_public` | BOOLEAN | `DEFAULT TRUE` | 是否公開顯示於首頁 |
| `is_cancelled` | BOOLEAN | `DEFAULT FALSE` | 是否已取消活動 |
| `cancellation_reason` | TEXT | `NULL` | 取消原因 (取消時填寫) |
| `waitlist_enabled` | BOOLEAN | `DEFAULT FALSE` | 是否開放候補名單 (R3 擴充欄位) |
| `waitlist_capacity` | INT | `NULL`, `CHECK` | 候補人數上限 (R3 擴充欄位；約束：開放候補時 capacity 不可為 NULL 且 waitlist_capacity > 0) |
| `eligibility_identities` / `eligibility_department_ids` / `eligibility_grades` | JSON | `NOT NULL` | 資格限制清單 (身分別、系所或行政單位 id、年級)，空陣列代表不限；預設值由 ORM 於新增時補上空陣列 |
| `deadline_settled_at` | DATETIME | `NULL` | 報名截止結算完成時間 (背景排程冪等依據) |
| `attendance_settled_at` | DATETIME | `NULL` | 缺席結算完成時間 (背景排程冪等依據) |
| `check_in_used` | BOOLEAN | `DEFAULT FALSE` | 是否使用報到功能 (SRD FR-07-05)：活動結束前，報到、撤銷報到或取消報名時依「目前是否有正式報名者已報到」重新計算；結束後的出席修正不改變此值 |
| `notification_revision` | INT | `DEFAULT 0` | 活動異動版本號；修改活動並寄出異動通知時遞增，用於判斷已排入的提醒信是否過時 |
| `cancelled_at` | DATETIME | `NULL` | 活動取消時間 (is_cancelled 為 TRUE 時必填) |
| `latitude` / `longitude` | DECIMAL(9,6) | `NULL`, `CHECK` | 活動地點座標 (R4，FR-08-01)；兩者同時有值或同時為空，範圍分別為 -90～90 與 -180～180。為空時詳情頁不顯示內嵌地圖，只提供以地點文字搜尋的 Google 地圖連結 |

4. 報名紀錄資料表 (registrations)
    記錄使用者報名、候補與出席狀態，並透過唯一鍵防止重複報名。

| 欄位名稱 | 資料型別 | 鍵值 / 約束條件 | 說明 |
|---|---|---|---|
| `id` | INT | `PK` | 報名紀錄唯一識別碼 |
| `user_id` | INT | `FK (users.id)`, `UNIQUE(user, event)` | 報名者 ID (與 event_id 組成複合唯一鍵；同一人同一活動只保留一列，取消後重新報名時更新此列並將 revision 加 1；被移出者不可重新報名) |
| `event_id` | INT | `FK (events.id)`, `INDEX` | 活動 ID |
| `registered_at` | DATETIME | `NOT NULL` | 報名送出時間 |
| `status` | VARCHAR(20) | `DEFAULT 'registered'`, `INDEX`, `CHECK` | 報名狀態 (registered / waitlisted / cancelled / not_promoted / removed)。removed 為被活動管理者移出，該使用者不可再報名同一活動 (SRD ER-US-D08)；「取消申請審核中」以 cancellation_requests 的 pending 紀錄表示，報名本身維持 registered；「活動已取消」由 events.is_cancelled 推導。CHECK 另規定 waitlisted 時 waitlisted_at 不可為空 |
| `cancelled_at` | DATETIME | `NULL` | 取消報名時間 |
| `attendance_status` | VARCHAR(20) | `DEFAULT 'unrecorded'`, `CHECK` | 出席狀態 (unrecorded / present / absent / leave) |
| `waitlisted_at` | DATETIME | `NULL` | 加入候補之時間戳記 (候補排序依據) |
| `checked_in_at` | DATETIME | `NULL` | 現場報到時間 |
| `cancellation_reason` | TEXT | `NULL` | 取消或移出原因 (使用者取消、取消申請核准、管理者移出時填寫；重新報名時清空) |
| `revision` | INT | `DEFAULT 0` | 紀錄版本號；每次報名 (含重新報名) 加 1，作為通知信去重鍵的一部分，並用來判斷已排入的提醒信是否過時 |

5. 非同步寄信佇列表 (outgoing_emails) 、輔助資料表總覽
    為了確保信件發送可靠性與系統稽核，資料庫另包含以下輔助資料表：

| 資料表名稱 | 主要用途與設計亮點 |
|---|---|
| `event_types` | **活動類型**：`id`、`name` (UNIQUE)、`is_active`。`events.category` 存類型名稱，建立活動時由 API 檢查須為啟用中的類型；已被活動使用的類型不可刪除 (409 EVENT_TYPE_IN_USE)，只能停用 (SRD FR-03-12)；停用的類型不出現在建立活動選單。 |
| `registration_workflow_locks` | **報名流程鎖 (R3)**：只有一列。報名、取消、改報名、移出、修改活動與排程結算先以 SELECT ... FOR UPDATE 鎖定此列，再鎖定相關活動列，使跨活動操作依固定順序取得鎖 (見設計議題 8)。 |
| `cancellation_requests` | **截止後取消申請 (R3)**：`registration_id`、`active_registration_id` (UNIQUE，僅 pending 時等於 registration_id、處理後清空，確保同一筆報名同時只有一件 pending)、`reason`、`status` (pending / approved / rejected / auto_approved)、`submitted_at`、`auto_approve_at` (= min(送出 + 72 小時, 活動開始))、`reminder_sent_at`、`processed_at`、`reviewed_by`、`rejection_reason`。審核期間報名維持 registered，前端顯示「取消申請審核中」。 |
| `outgoing_emails` | **寄信 Outbox 佇列**：`recipient`、`subject`、`body`、`status` (pending / sending / sent / failed / cancelled)、`attempts`、`created_at`、`next_attempt_at`、`sent_at`、`deduplication_key` (UNIQUE，防止重複發信)；R3 新增 `kind`、`registration_id`、`event_revision`、`event_start_at`、`registration_revision`、`reschedule_notice`，用於寄出前判斷提醒信是否因改期或重新報名而過時 |
| `email_attempts` | **寄信失敗歷程**：記錄每次寄信失敗的時間與錯誤訊息 (關聯 `outgoing_emails.id`) |
| `account_tokens` / `account_requests` | **驗證與重設憑證**：僅儲存 Token 雜湊值 (`token_hash`) 與冷卻時間，避免資料庫明文外洩連結 |
| `revoked_tokens` / `login_throttles` | **安全控管**：記錄已登出之 JWT (`jti`) 確保立即失效，以及登入失敗次數 (`failed_count`) 執行 5 次鎖定 10 分鐘規則；重設密碼成功時清除該信箱的失敗紀錄 (見設計議題 5) |
| `published_documents` / `organizer_acknowledgements` | **法遵與規範版本控管**：儲存個資告知、主辦規範與 FAQ 的不可變版本，並記錄管理者確認時間；R4 起個資告知與 FAQ 以 content_en 存英文版 |
| `backup_records` / `audit_logs` | **維運與不可竄改稽核**：`backup_records` 記錄每日備份結果 (時間、狀態、檔名、錯誤)；`audit_logs` 記錄操作者、動作、對象、時間與明細 (JSON)，為 Append-only：ORM 事件監聽器 (`reject_audit_change`) 攔截 UPDATE 與 DELETE；資料庫層另有保護，SQLite 以觸發器 (`audit_logs_no_update`／`audit_logs_no_delete`) 拒絕直接下 SQL 修改或刪除，MySQL 由資料庫擁有者在建表後執行 `backend/docs/mysql-audit-guard.sql`，使應用程式帳號對 audit_logs 只有 SELECT 與 INSERT 權限 (執行後結構變更與還原備份須改用擁有者帳號)；系統也不提供修改或刪除稽核紀錄的 API。稽核紀錄不設自動刪除，至少保存 1 年 (SRD FR-09-01)。每日備份只保留 7 天，不作為稽核紀錄的保存手段 |
| `event_follows` | **關注活動 (R4)**：`user_id`、`event_id` (複合主鍵，同一人同一活動一筆)、`created_at`、`notified_at` (已寄出報名開始或取消通知的時間，排程冪等依據)。取消關注即刪除該列，刪除帳號時一併刪除 (ER-US-B15) |
| `user_sessions` | **登入工作階段 (R4)**：`jti` (PK)、`user_id` (INDEX)、`last_activity_at`、`expires_at`。伺服器以 last_activity_at 判斷閒置 30 分鐘登出 (ER-US-A06)；登出、閒置登出與換發 Token 時刪除舊列，使用者登入時一併刪除其已過期的列 |

### 5.2 檔案結構

```
📂 ntou-event/
├── 📂 backend/                        # 後端服務 (Python FastAPI)
│   ├── 📂 app/                        # 核心應用程式模組
│   │   ├── 📄 api.py                  # RESTful API 路由定義與請求處理
│   │   ├── 📄 config.py               # 系統環境參數與設定載入
│   │   ├── 📄 database.py             # SQLAlchemy 資料庫連線與 Session 管理
│   │   ├── 📄 models.py               # MySQL ORM 資料表模型與資料庫約束定義
│   │   ├── 📄 schemas.py              # Pydantic 請求與回應資料驗證模型
│   │   ├── 📄 security.py             # 密碼加鹽雜湊 (pwdlib／Argon2id) 與 JWT Token 驗證
│   │   ├── 📄 services.py             # 核心商業邏輯 (報名名額鎖定、活動管理、權限檢查)
│   │   ├── 📄 operations.py           # 非同步寄信 Outbox 佇列與每日備份維運邏輯
│   │   ├── 📄 site.py                 # 系統公告、FAQ 與規範文件管理邏輯
│   │   ├── 📄 r3.py                   # R3 候補、改報名、移出、取消申請、報到出席、稽核與背景排程邏輯
│   │   ├── 📄 r4.py                   # R4 閒置登出、修改密碼、刪除帳號、年級確認、語言偏好與關注活動 (設計)
│   │   └── 📄 mail_templates.py       # R4 中英文信件範本 (ER-US-B16，設計)
│   ├── 📂 docs/                       # 資料庫初始化 SQL 與開發交接文件
│   ├── 📂 scripts/                    # 系統壓力測試腳本 (load_test_mvp.py)
│   ├── 📂 tests/                      # 自動化單元與整合測試套件 (含 MySQL 併發與驗收測試)
│   ├── 📄 compose.yaml                # Docker Compose 資料庫容器部署設定
│   ├── 📄 init_db.py / init_data.py   # 資料庫建表與系統管理員/測試資料初始化腳本
│   ├── 📄 main.py                     # FastAPI Web 伺服器啟動入口
│   ├── 📄 worker.py                   # 背景程式 (排程工作、每日備份、寄信佇列，見 3. 背景排程工作設計；另提供 --backup-now 與 --restore)
│   └── 📄 requirements.txt / requirements-lock.txt # 後端 Python 相依套件清單 (lock 檔固定版本，供測試與部署)
│
└── 📂 frontend/                       # 前端單頁應用程式 (Vue 3 + Vite)
    ├── 📂 src/
    │   ├── 📂 components/             # 共用 UI 元件
    │   │   ├── 📂 admin/              # 系統管理後台子元件 (使用者、單位、類型、文件、寄信、備份、稽核紀錄與身分別更正)
    │   │   ├── 📄 EventCard.vue       # 活動列表卡片元件
    │   │   ├── 📄 EventForm.vue       # 建立與編輯活動共用表單元件
    │   │   ├── 📄 Navbar.vue          # 全域導覽列 (依登入與管理角色動態切換入口)
    │   │   ├── 📄 OrganizerTermsPanel.vue # 主辦規範內容與確認面板
│   │   ├── 📄 OverlapWarningDialog.vue # 同單位活動時間重疊確認對話框
    │   │   ├── 📄 ResendVerification.vue # 重新寄送驗證信元件
    │   │   ├── 📄 EventCalendar.vue   # 月曆檢視 (R4，設計)
    │   │   ├── 📄 EventMap.vue / MapPicker.vue # 詳情頁地圖與建立活動的座標點選 (R4，設計)
    │   │   └── 📄 IdleLogoutDialog.vue / GradeConfirmDialog.vue # 閒置登出提示與年級確認 (R4，設計)
    │   ├── 📂 router/
    │   │   └── 📄 index.js            # Vue Router 前端路由與登入/權限導頁守衛
    │   ├── 📂 views/                  # 頁面級視圖 (Views)
    │   │   ├── 📄 Home.vue            # 首頁 (活動探索、關鍵字搜尋與類型/日期篩選)
    │   │   ├── 📄 EventDetail.vue     # 活動詳情與報名、候補、改報名、取消、分享 QR Code
│   │   ├── 📄 CancellationRequest.vue # 截止後取消申請頁面 (R3)
    │   │   ├── 📄 Login.vue / Register.vue / VerifyEmail.vue # 登入、註冊與信箱驗證頁面
    │   │   ├── 📄 ForgotPassword.vue / ResetPassword.vue     # 忘記與重設密碼頁面
    │   │   ├── 📄 MyEvents.vue        # 個人專區 (即將參加、取消報名與歷史紀錄)
    │   │   ├── 📄 Profile.vue         # 個人資料修改 (系所、年級；R3)；R4 加入修改密碼、刪除帳號與語言偏好
    │   │   ├── 📄 CreateEvent.vue / EditEvent.vue / ManageEvents.vue # 活動建立與管理頁面
    │   │   ├── 📄 Roster.vue          # 活動報名與候補名單、CSV 匯出、移出
│   │   ├── 📄 ManageCancellationRequests.vue # 取消申請審核頁面 (R3)
│   │   ├── 📄 CheckIn.vue         # 現場報到頁面 (R3)
│   │   ├── 📄 ManageAttendance.vue # 活動結束後出席名單與修正 (R3)
    │   │   ├── 📄 OrganizerTerms.vue  # 主辦規範閱讀與確認頁面
    │   │   ├── 📄 Admin.vue           # 系統管理員後台主頁面
    │   │   ├── 📄 Faq.vue             # 常見問題頁面
    │   │   └── 📄 UnitEvents.vue      # 單位活動列表 (R4，設計)
    │   ├── 📂 i18n/                   # 中英文語系檔 zh-TW.json、en.json (R4，設計)
    │   ├── 📂 __tests__/              # 前端元件與流程測試 (Vitest)
    │   ├── 📄 api.js                  # fetch 封裝 (BASE = /api)，自動帶入 Bearer Token 並將錯誤轉為 ApiError
    │   ├── 📄 auth.js                 # 前端登入狀態與角色權限狀態管理
    │   ├── 📄 eventForm.js / format.js # 表單驗證輔助與日期時間格式化工具
    │   ├── 📄 App.vue                 # 根元件 (全域版面外框)
    │   └── 📄 main.js                 # Vue 應用程式掛載入口
    ├── 📄 index.html                  # SPA HTML 入口頁面
    ├── 📄 package.json                # 前端專案設定與 npm 套件清單
    └── 📄 vite.config.js              # Vite 建置與開發伺服器代理設定
```

### 5.3 XML / JSON 結構

本系統採用 RESTful API 進行前後端資料交換，傳輸格式統一為 `application/json`（UTF-8 編碼）。以下定義系統中最核心的三種 JSON 資料物件結構：

#### 1. 活動資料物件 (Event Object)

用於首頁活動列表 (`GET /events`) 的 EventSummary；活動詳情 (`GET /events/{event_id}`) 回傳完整的 EventResponse，範例見 2.「建立活動介面」的回應：

```json
{
  "id": 2,
  "name": "軟體工程期末專案分享會",
  "type": "講座",
  "unit": {
    "id": 1,
    "name": "資訊工程學系"
  },
  "location": "INS 201",
  "start_time": "2026-11-25T10:30:00Z",
  "end_time": "2026-11-25T12:30:00Z",
  "registration_count": 45,
  "capacity": 50,
  "status": "開放中",
  "my_registration_status": "未報名",
  "waitlist_position": null,
  "waitlist_count": 0,
  "waitlist_enabled": false
}
```

關鍵欄位設計說明：

- unit 採用巢狀物件 (Nested Object) 同時回傳單位 id 與 name，減少前端額外查詢
- 列表為縮小的回應，使用 MVP 欄位名稱 (type、start_time 等，見 2.「介面通則」)；時間為 UTC (範例為台灣時間 11/25 18:30～20:30)
- status 與 my_registration_status 由後端依伺服器時間、名額與登入者的報名紀錄即時計算 (未報名、已報名、候補中、已取消、未遞補、已移出)；can_register 只在活動詳情回傳

#### 2. 活動報名回應物件 (Registration Response Object)

用於使用者送出報名請求（`POST /events/{event_id}/registrations`）後，回傳之報名結果與即時名額狀態：

```json
{
  "message": "報名成功",
  "registration_id": 108,
  "event_id": 2,
  "status": "registered",
  "registered_at": "2026-11-11T06:30:44.229Z",
  "registration_status": "已報名",
  "registered_count": 46,
  "registration_count": 46,
  "capacity": 50,
  "waitlist_position": null,
  "waitlist_count": 0,
  "already_registered": false
}
```

關鍵欄位設計說明：

- already_registered 用於區分「首次報名成功 (false)」與「重複點擊報名 (true)」
- registered_count 回傳交易鎖定更新後的最新人數，讓前端可即時刷新畫面數字

#### 3. 登入憑證與使用者物件 (Auth Token & User Object)

用於身分驗證成功（POST /auth/login）時，回傳之 JWT 憑證與使用者角色權限資訊：

```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "token_type": "bearer",
  "expires_in": 3600,
  "user": {
    "id": 3,
    "email": "manager@ntou.edu.tw",
    "name": "豐川祥子",
    "role": "manager",
    "identity": "teacher",
    "department": {
      "id": 1,
      "name": "資訊工程學系"
    },
    "grade": null,
    "managed_units": [
      { "id": 1, "name": "資訊工程學系" }
    ],
    "locale": "zh-TW",
    "grade_confirmation_required": false
  }
}
```

關鍵欄位設計說明：

- 透過 managed_units 陣列直接提供該管理者可操作的單位清單，前端可據此動態渲染導覽列選單與建立活動時的單位下拉選項
- locale 與 grade_confirmation_required 為 R4 欄位 (ER-US-B16、ER-US-A11，尚未實作)：前端登入後以 locale 切換語言；grade_confirmation_required 為 true 時顯示年級確認對話框，確認後呼叫 POST /me/grade-confirmation

---

## 6. 類別圖設計 (Class Diagram)

本系統後端採用 Python FastAPI 框架，API 路由與商業邏輯以模組化函式 (`api.py`、`services.py`、`r3.py`、`operations.py`、`site.py`) 實作，核心領域實體結構、欄位約束與關聯關係則透過 SQLAlchemy ORM 類別 (`models.py`) 進行嚴格定義。

以下類別圖呈現系統核心領域模型 (Domain / ORM Models) 及其多重性關聯 (Multiplicity)：

```mermaid
classDiagram
    class User {
        +int id
        +string email
        +string name
        +string password_hash
        +string role
        +bool is_active
        +string identity
        +int department_id
        +int grade
        +bool email_verified
        +int token_version
    }

    class Unit {
        +int id
        +string name
        +string kind
        +bool is_active
    }

    class UnitManager {
        +int user_id
        +int unit_id
    }

    class Event {
        +int id
        +int unit_id
        +int owner_id
        +string name
        +string category
        +string location
        +datetime starts_at
        +datetime ends_at
        +datetime registration_opens_at
        +datetime registration_closes_at
        +int capacity
        +bool is_public
        +bool is_cancelled
        +bool waitlist_enabled
        +int waitlist_capacity
    }

    class Registration {
        +int id
        +int user_id
        +int event_id
        +datetime registered_at
        +string status
        +datetime cancelled_at
        +string attendance_status
        +datetime waitlisted_at
        +int revision
    }

    class OutgoingEmail {
        +int id
        +string recipient
        +string subject
        +text body
        +string status
        +int attempts
        +datetime next_attempt_at
        +string deduplication_key
    }

    class AuditLog {
        +int id
        +int actor_id
        +string action
        +string target
        +datetime recorded_at
        +json details
        +reject_audit_change()
    }

    Unit "1" --> "0..*" User : 隸屬系所 (department_id)
    User "1" --> "0..*" UnitManager : 擔任管理者
    Unit "1" --> "0..*" UnitManager : 授權單位
    Unit "1" --> "0..*" Event : 主辦活動 (unit_id)
    User "1" --> "0..*" Event : 建立活動歷史 (owner_id)
    User "1" --> "0..*" Registration : 報名紀錄
    Event "1" --> "0..*" Registration : 活動參加名單
    Registration "1" --> "0..*" OutgoingEmail : 觸發通知信件
    User "1" --> "0..*" AuditLog : 操作稽核紀錄
```

類別圖只列出各類別的主要欄位，完整欄位以 5.1 資料表綱要為準。圖中未列出的欄位如下：

- User：consent_at、privacy_version、grade_confirmed_year (R4)、locale (R4)、privacy_locale (R4)
- Event：description、contact_information、notes、cancellation_reason、cancelled_at、eligibility_identities、eligibility_department_ids、eligibility_grades、check_in_used、notification_revision、deadline_settled_at、attendance_settled_at、latitude (R4)、longitude (R4)
- Registration：checked_in_at、cancellation_reason
- OutgoingEmail：created_at、sent_at、kind、registration_id、event_revision、event_start_at、registration_revision、reschedule_notice
- 未畫出的類別：EventType、CancellationRequest、RegistrationWorkflowLock、R4 的 EventFollow 與 UserSession，以及其他輔助資料表 (RevokedToken、LoginThrottle、PublishedDocument、OrganizerAcknowledgement、AccountToken、AccountRequest、EmailAttempt、BackupRecord)，關聯見 5.1 輔助資料表 ERD

### 核心類別職責說明

- **`User` & `Unit` & `UnitManager` (帳號與多對多單位權限模型)**：透過中介關聯類別 UnitManager 實現「一位管理者可管理多個單位」與「活動歸屬於單位而非個人」之設計，便於社團或系所幹部交接。
- **`Event` (活動核心模型)**：內建資料庫層級的時間順序與名額上限檢查約束 (`CheckConstraint`)，並預留 R3 候補 (`waitlist_enabled`) 與資格限制 (`eligibility_*`) 擴充屬性。
- **`Registration` (報名狀態模型)**：透過 `(user_id, event_id)` 複合唯一約束 (`UniqueConstraint`) 從資料庫底層杜絕同一使用者重複報名；被移出者以 removed 狀態保留，阻止再次報名同一活動。
- **`OutgoingEmail` (非同步維護)**：支援 Outbox 佇列重試與去重鍵 (`deduplication_key`)。
- **`AuditLog` (不可竄改稽核模型)**：透過 SQLAlchemy 事件監聽器 (`reject_audit_change`) 攔截修改與刪除操作，資料庫層另以觸發器或帳號權限拒絕直接修改，系統也不提供修改或刪除稽核紀錄的 API，見 5.1 輔助資料表總覽。

---

## 7. 實作方案 (Implementation Languages and Platforms)

- **平台**：Web 網頁應用程式 (支援桌面與行動裝置 RWD 瀏覽器)。
- **前端技術與框架**：HTML5、CSS3、JavaScript (ES6+)、Vue 3 (Composition API)、Vite。
- **後端技術與框架**：Python 3、FastAPI、Uvicorn (ASGI Server)。
- **主要函式庫與服務**：前端使用 Vue Router 與瀏覽器原生 fetch API，測試使用 Vitest；後端使用 SQLAlchemy 2 (ORM)、PyMySQL、Pydantic (資料驗證)、pwdlib / Argon2id (密碼雜湊)、PyJWT (身分驗證)、qrcode (分享 QR Code)，測試使用 pytest；資料庫採用 MySQL 8.4 (InnoDB)，自動化測試使用 SQLite；外部整合校內/外部 SMTP 郵件服務。
- **部署方式**：GitHub 版本控制 (PR 審查機制)，預計部署於雲端 PaaS 平台 (如 Render / Zeabur) 或校內伺服器提供外部 HTTPS 存取。

---

## 8. 設計議題 (Design Issue)

### 議題 1：

- **議題內容 (Issue)**
   熱門活動報名之高併發名額扣減與防超賣機制 (短時間內處理大量請求的方式)
- **背景 (Context)**
   熱門活動開放時會瞬間湧入大量請求，直接頻繁讀寫 MySQL 容易造成資料庫鎖定過久或逾時。但是系統必須嚴格保證報名人數不超過名額上限 (不能超賣)，且目前團隊開發資源有限
- **考量方案 (Alternatives)**
  - 方案 A (MySQL 資料庫交易鎖定 / 悲觀鎖)：請求進入時利用資料庫交易依序扣減名額，如此可以保證資料絕對一致，但尖峰時使用者需要排隊等待
  - 方案 B (Redis 快取預扣 + 非同步訊息佇列)：利用 Redis 記憶體快取先瞬間扣掉名額，再將報名資料丟入背景佇列依序寫入 MySQL，速度極快但是系統架構較為複雜
- **決策與理由 (Decision and Rationale)**
   暫定使用方案 A。因為目前專案規模與校園活動人數在單一 MySQL 承受範圍內，此方案能維持現有架構單純性、降低開發與維運成本，且具備最高的資料可靠性
- **後果 (Consequences)**
   若瞬間流量過大，排隊等待鎖定可能導致API回應變慢或請求逾時，後端須設定合理的 Timeout 時間並提供友善的重試提示

### 議題 2：

- **議題內容 (Issue)**
   非同步通知信件發送與失敗重試機制 (系統發送信件時不拖慢前端 API 回應速度、可靠送達的方式)
- **背景 (Context)**
   使用者註冊、活動改期或取消時，系統必須自動寄送 Email 通知相關人員，且在寄信失敗時須自動重試至少 3 次並留存紀錄。然而，直接連線外部 SMTP 伺服器通常需要 1～3 秒的網路等待時間，且可能因網路波動或郵件伺服器限流而失敗；若讓主 API 直接同步等待寄信完成，不僅會造成前端畫面卡頓，甚至可能因寄信失敗而導致活動修改或註冊交易一起失敗
- **考量方案 (Alternatives)**
  - 方案 A (API 同步直接寄信 / Synchronous SMTP Call)：在處理註冊或修改活動的 API 請求當下，直接呼叫 SMTP 連線寄信，確認寄出後才回傳成功給前端。實作最直接，但使用者等待時間長，且一旦 SMTP 斷線會直接影響主業務流程
  - 方案 B (資料庫 Outbox 佇列 + 背景 Worker 非同步重試)：主 API 僅在資料庫交易中將待寄信件寫入 `outgoing_emails` 資料表即立刻回傳成功；另由獨立的背景程式 (`worker.py`) 定時撈取待寄信件透過 SMTP 發送，失敗時自動記錄錯誤 (`email_attempts`) 並排程重試最多 3 次。架構多一支背景程序，但能徹底隔離外部服務風險
- **決策與理由 (Decision and Rationale)**
   暫定採用方案 B。因為系統已使用 MySQL 作為核心資料庫，直接利用關聯式資料表作為任務佇列即可實現可靠的非同步寄信與失敗重試，無需額外引入 RabbitMQ 或 Celery 等訊息中介軟體；同時能確保「寫入待寄信件」與「活動異動／帳號建立」在同一個資料庫交易中完成，兼具效能與資料一致性
- **後果 (Consequences)**
   通知信件為近即時 (Near Real-Time) 而非絕對秒級送達，信件發送時間會取決於背景 Worker 的輪詢間隔 (約數秒延遲)
   此外，若連續重試 3 次仍失敗，信件將標記為失敗狀態，需依賴系統管理員定期至後台「寄信紀錄」頁面檢視並手動觸發重寄

### 議題 3：

- **議題內容 (Issue)**
   權限變更如何在「下一次操作」即時生效
- **背景 (Context)**
   SRD FR-01-07、FR-03-07 要求撤銷單位管理資格後，下一次操作即失去權限。若把角色與可管理單位寫進 JWT，撤銷後舊 Token 在到期前 (1 小時) 仍然有效。
- **考量方案 (Alternatives)**
   方案 A：權限寫入 JWT，撤銷時遞增 token_version 迫使重新登入。實作簡單，但會把使用者所有裝置都登出，且仍需查資料庫比對版本。
   方案 B：JWT 只放使用者識別，每次請求即時查詢 unit_managers。多一次索引查詢，但權限永遠以資料庫為準。
- **決策與理由 (Decision and Rationale)**
   採用方案 B。unit_managers 以 (user_id, unit_id) 為主鍵，查詢成本低；每次請求本來就要檢查 revoked_tokens 與 token_version，多一次查詢影響有限，且符合 SRD「後端檢查單位權限」的共通規則。
- **後果 (Consequences)**
   users.role 的 manager 只是衍生快取 (指派或撤銷時同步更新，供使用者搜尋篩選)，不作為權限依據；前端的入口顯示依 GET /auth/me 的結果，入口只影響畫面，實際權限一律由後端查 unit_managers 判定。

### 議題 4：

- **議題內容 (Issue)**
   取消後重新報名的資料模型
- **背景 (Context)**
   SRD ER-US-E02 允許取消後再次報名，同時要求同一人同一活動只能有一筆有效報名或候補 (FR-04-03)。
- **考量方案 (Alternatives)**
   方案 A：每次報名新增一列，以「同一人同一活動只能有一列有效狀態」的部分唯一索引防重。MySQL 不支援部分索引，須改用產生欄位模擬，較複雜。
   方案 B：(user_id, event_id) 唯一，重新報名時更新原列並將 revision 加 1，不另存狀態歷程。
- **決策與理由 (Decision and Rationale)**
   採用方案 B。唯一鍵可直接由資料庫杜絕併發重複報名，報名流程只需判斷「新增」或「更新」。
- **後果 (Consequences)**
   registered_at 代表最近一次報名時間，正式名單依此排序。報名列只保留目前狀態，不保存歷次取消與重新報名的歷程；管理者移出等操作可從 audit_logs 追查，各次通知可從 outgoing_emails 查得。被移出的紀錄保留 removed 狀態，因此可阻止再次報名 (SRD ER-US-D08)。日後若需要完整歷程，再新增歷程表。

### 議題 5：

- **議題內容 (Issue)**
   帳號鎖定可能被他人故意觸發
- **背景 (Context)**
   SRD ER-US-A04 規定同一信箱連續登入失敗 5 次鎖定 10 分鐘。任何人只要知道別人的信箱，就能故意輸錯密碼把對方鎖住。
- **考量方案 (Alternatives)**
   方案 A：改依來源 IP 計算失敗次數。無法防止分散式猜密碼，且校園網路多人共用出口 IP，容易誤鎖。
   方案 B：維持依信箱鎖定，但鎖定期間仍允許忘記密碼，重設成功即清除失敗紀錄；另對同一來源 IP 每分鐘的登入請求設上限。
- **決策與理由 (Decision and Rationale)**
   採用方案 B。符合 SRD 的鎖定規則，被惡意鎖定的使用者可透過自己的信箱立即解鎖，攻擊者無法收到重設信。
- **後果 (Consequences)**
   login_throttles 在重設密碼成功時清除 (已實作)；應用程式目前未實作 IP 上限，部署時於反向代理設定，數值依實際流量調整。IP 上限是設計層的額外保護，SRD 沒有對應需求，不列入驗收。

### 議題 6：

- **議題內容 (Issue)**
   關鍵字搜尋與單位簡稱比對的實作方式
- **背景 (Context)**
   SRD ER-US-B04 要求比對名稱、描述、地點、類型與主辦單位，主辦單位可用簡稱 (字依序出現)，並須在 1,000 筆活動、50 人同時搜尋時 3 秒內回傳。
- **考量方案 (Alternatives)**
   方案 A：MySQL FULLTEXT (ngram) 索引。中文分詞效果好，但無法表達「字依序出現」的簡稱規則，且 SQLite 測試環境不支援。
   方案 B：關鍵字以空白分隔為多個詞，每個詞分別以 LIKE '%詞%' (不分大小寫) 比對名稱、描述、地點與類型；主辦單位則以「字依序出現」的 LIKE 樣式 (例：「資工」→ '%資%工%') 在 units 子查詢中比對，再以 unit_id IN (子查詢) 篩選。所有詞都須符合。
- **決策與理由 (Decision and Rationale)**
   採用方案 B。資料量在千筆等級時 LIKE 預估可符合 NFR-01-01 的效能需求 (實際以測試驗證)，且 MySQL 與 SQLite 行為一致。
- **後果 (Consequences)**
   活動數量成長到數萬筆時需改用 FULLTEXT 或外部搜尋服務。結果依活動開始時間排序，不依相關度排序 (SRD v0.7 的 B04 不要求排序)。

### 議題 7：

- **議題內容 (Issue)**
   登入憑證的效期與閒置登出
- **背景 (Context)**
   SRD NFR-05-05 要求登入超過 1 小時後原憑證被拒；ER-US-A06 (R4) 要求閒置 30 分鐘後登出，閒置期間有操作就重新計時。JWT 本身無法延長效期，也無法記錄最後活動時間；前端計時器在分頁休眠或電腦睡眠時會失準。
- **考量方案 (Alternatives)**
   方案 A：短效 Access Token (1 小時) 加長效 Refresh Token，可實作閒置登出與無感續期，但需多一組 Token 與撤銷機制。
   方案 B：只核發 1 小時的 Access Token，到期後重新登入 (R1～R3 採用)。
   方案 C：維持 1 小時的 Access Token，伺服器以 user_sessions 記錄每個 jti 的最後活動時間並據以拒絕閒置請求；前端回報使用者操作，Token 快到期時由 POST /auth/keepalive 換發新 Token。
- **決策與理由 (Decision and Rationale)**
   R1～R3 採用方案 B，實作簡單，且登出撤銷 (revoked_tokens) 已能滿足公用電腦的安全需求。R4 改採方案 C：閒置以伺服器為準，才能滿足「閒置超過設定時間後再操作須重新登入」；換發新 Token 讓活躍使用者不會每小時被登出，原憑證仍在 1 小時後失效，符合 NFR-05-05；不需另一組 Refresh Token。
- **後果 (Consequences)**
   每次驗證多一次 user_sessions 查詢，並以「超過 60 秒才更新」限制寫入量；新增 keepalive API 與前端操作回報。自動化測試以可調整的閒置時間設定執行。

### 議題 8：

- **議題內容 (Issue)**
   跨活動操作 (改報名) 的鎖定順序與死結
- **背景 (Context)**
   R3 的撞期改報名 (SRD FR-04-12～14) 要在同一筆交易中取消原活動並報名新活動，且兩邊都可能觸發候補遞補；移出、取消與排程結算也會改變名額。若各操作各自鎖定不同活動列，兩個使用者對調改報名時可能互相等待而死結。
- **考量方案 (Alternatives)**
   方案 A：只鎖定相關活動列，並一律依活動 id 由小到大鎖定。併發度高，但所有程式路徑都必須遵守順序，遞補又可能牽動其他活動的撞期檢查，容易遺漏。
   方案 B：所有會改變名額或候補的操作先鎖定 registration_workflow_locks 的單一資料列 (全域鎖)，再依 id 排序鎖定活動列。
- **決策與理由 (Decision and Rationale)**
   採用方案 B。校園活動的報名量在單一資料庫可承受範圍內，以全域鎖換取正確性與簡單的程式路徑；背景排程也取得同一把鎖，因此多個 worker 同時執行也不會重複結算。
- **後果 (Consequences)**
   所有報名類寫入操作依序執行，尖峰時延遲會增加 (與議題 1 相同的取捨)；若日後流量超過負荷，再改為方案 A 或依活動分片的鎖。

---

## 9. 未排定功能的設計方向

以下為 SRD v0.8 中標示「未排定」的使用者故事，僅列出預計的設計方向與影響範圍；排入版本後再補上詳細的介面、資料與流程設計。R3 已實作的部分 (候補、改報名、取消申請、報到出席、個人資料、身分別更正與稽核) 與排入 R4 的故事 (A06、A09、A11、A13、B06、B10、B12～B16) 已併入第 2～8 章。

### A. 帳號與個人資料

|故事|設計方向|影響範圍|
|--|--|--|
|A12 查看個人資料|個人資料頁列出系統保存的所有欄位、同意的告知版本與時間，並可下載 JSON|`GET /me/data`|

### B. 探索與查詢活動

|故事|設計方向|影響範圍|
|--|--|--|
|B07 只顯示符合資格活動|`GET /events` 新增 `eligible_only` 參數，需登入，以登入者目前的身分別、系所、年級判斷，與 R4 的 open_only 等參數取交集；依賴的缺席限制 (C16) 一併排入後再實作|活動查詢|
|B08 報名前預先檢查|`GET /events/{id}/eligibility` 回傳資格、撞期與名額檢查結果，詳情頁先顯示原因再讓使用者送出|報名服務|

### C. 籌備活動

|故事|設計方向|影響範圍|
|--|--|--|
|C04 存為草稿、C05 預覽|`events` 新增 `published_at`，為 NULL 時視為草稿，不出現在首頁、不可報名；預覽重用詳情頁元件顯示表單資料|`events`、首頁查詢|
|C06 上傳封面|圖片上傳至物件儲存 (或伺服器檔案)，限制格式與大小，`events` 新增 `cover_url`；未上傳時顯示預設圖片|檔案儲存、`events`|
|C09 額外報名欄位、D06 填寫、E09 修改|新增 `event_fields` (欄位定義) 與 `registration_answers` (作答) 資料表；匯出名單時一併輸出|資料表、報名、匯出|
|C10 最低開辦人數、F10 未達提醒|`events` 新增 `min_participants`；報名截止處理時若未達下限，通知所屬單位的管理者 (FR-03-10)|`events`、定時工作|
|C13 多場次|新增 `event_sessions` 資料表，報名改為對應場次；名額與鎖定改以場次為單位。影響範圍大，需另行設計|資料表、報名流程|
|C14 活動可見範圍|沿用既有 `is_public` 欄位，提供「僅限知道連結者」選項|`events`|
|C16 缺席限制、D09 提示、D10 查看缺席紀錄|依近 N 個月的無故缺席次數限制報名，由單位設定門檻；報名前檢查並提示，個人專區列出缺席紀錄|報名服務、個人專區|
|C17 查看單位管理者|`GET /manage/units/{id}/managers` 列出同單位的管理者|活動管理|
|C18 凍結名單|`events` 新增 `roster_frozen_at`，凍結後不可報名、取消與遞補|`events`、報名服務|

### D～F. 報名與活動異動

|故事|設計方向|影響範圍|
|--|--|--|
|D07 同意活動條款|`events` 新增 `terms`；報名時須勾選同意，`registrations` 記錄同意時間|`events`、`registrations`|
|E10 日曆訂閱、B18 加入 Google 日曆 (FR-08-02)|「加入 Google 日曆」使用預填連結，不需 OAuth；日曆訂閱提供每位使用者專屬的 ICS 網址 (含可撤銷的隨機 Token)，活動取消時從訂閱中移除|前端、`GET /calendar/{token}.ics`|
|F06 延長報名截止|沿用修改活動 API，取消 REGISTRATION_DEADLINE_LOCKED 限制；延長後清除 `deadline_settled_at`，並將未自行取消的 not_promoted 紀錄依原候補順序改回 waitlisted，重新開放遞補|活動管理、定時工作|
|F08 刪除活動|僅限沒有任何報名紀錄的活動，否則只能取消；刪除寫入稽核紀錄|活動管理|
|F09 發送公告|管理者撰寫公告寄給正式報名者 (可選含候補者)，透過 Outbox 寄送並限制頻率|Outbox|

### G～H. 報到與活動結束後

|故事|設計方向|影響範圍|
|--|--|--|
|G03 列印簽到表|產生可列印的 HTML 簽到表 (瀏覽器列印為 PDF)|前端|
|G07 個人 QR Code 報到|為每筆正式報名產生簽章 Token 的 QR Code，顯示於個人專區；報到頁以相機掃描後呼叫報到 API|報到 API、前端相機掃描|
|G08 自助報到|活動現場顯示定時更換的報到碼，報名者於活動時間內輸入完成報到|報到 API|
|G09 現場報名|管理者於報到頁直接加入未報名者，不受截止時間限制但仍受名額限制|報名服務|
|G10 今日報到卡|個人專區於活動當天置頂顯示報到 QR Code 與活動資訊|前端|
|H02 標記請假|`attendance_status` 的 CHECK 約束已包含 `leave`，開放管理者標記即可，不計入缺席限制|出席管理|
|H04 出席報表 (FR-07-03)、H05 活動統計|新增報表 API，依單位與期間統計應到、出席人數與出席率，可匯出 CSV|報表 API|
|H06 出席申訴|新增 `attendance_appeals` 資料表，申訴送交所屬單位管理者處理|資料表、通知|

### I～J. 系統管理與維運

|故事|設計方向|影響範圍|
|--|--|--|
|I03 管理所有活動、I04 下架活動|系統管理員略過單位權限檢查；下架即設定 `is_public = false` 並記錄原因，寫入稽核紀錄|權限檢查、稽核|
|I08 停用帳號|沿用 `users.is_active`；停用時遞增 `token_version` 使登入立即失效|系統管理|
|I09 活動審核|`events` 新增 `approval_status`，審核通過才發布 (與 C04 草稿機制整合)|`events`、首頁查詢|
|I10 系統公告|沿用 `published_documents`，新增 `announcement` 類型，首頁顯示最新公告|文件發布|
|I11 系統統計|以唯讀查詢統計使用者、活動與報名數量，必要時加上快取|報表 API|
|I13 依帳號狀態篩選|使用者搜尋新增 `is_active`、`email_verified` 篩選條件|系統管理|
|I14 依 Email 預先授權|新增 `pending_unit_grants` 資料表，該信箱註冊並完成驗證後自動成為單位管理者|資料表、註冊流程|
|I15 批次更新單位權限|上傳 CSV 預覽變更結果，確認後在同一筆交易中套用，逐筆寫入稽核紀錄|系統管理、稽核|
|J04 資料保存期限|背景程式定期匿名化或刪除超過保存期限的個資 (依個資告知事項的期限)，稽核紀錄另依 1 年保存規定處理|定時工作|
|J05 錯誤警示|後端記錄未處理例外與寄信、備份失敗，同一類錯誤一段時間內只寄一次警示信給系統管理員|記錄、Outbox|
