# 海大活動報名系統

[開啟展示站](https://ntou-event.onrender.com) · [Trello 分工與進度](https://trello.com/b/9KOerBeJ) · [Miro 使用者故事地圖](https://tiny.cc/ntou-event-miro) · [GitHub](https://github.com/SACJYhpt/SoftwareEngineering3)

學生可以查詢活動、報名、追蹤候補順位與活動異動。主辦單位可設定資格、審核取消申請及現場報到。系統管理員負責單位授權、公告與稽核。

期末說明依據 2026/12/20 的 SRD v0.9、SDD v0.5、STD v0.2。儲存庫內的 [SRD v0.8](docs/SRD-v0_8.md) 與 [SDD v0.4](docs/SDD-v0_4.md) 是開發時使用的版本。

## 系統展示後的改善

| 使用情境 | R2 的操作 | R3、R4 的改善 |
| --- | --- | --- |
| 找到能參加的活動 | 用關鍵字、類型與日期搜尋 | R4 可只看開放報名的活動，從月曆選日期，或從單位頁查詢過往活動 |
| 報名與候補 | 查看名額、報名或取消 | R3 增加資格與撞期提示。額滿可排候補，有人取消時，系統重新檢查資格及時段後依序遞補 |
| 活動異動 | 已報名者收到異動通知 | R3 支援改期後取消與截止後申請。R4 可在開放前先關注，在我的活動查看清單，關注不占名額 |
| 主辦單位管理 | 建立活動、修改資料、查看名單 | R3 可匯出 CSV、報到及修正出席紀錄。R4 可標示地點，未填座標時仍可用地址開啟地圖 |
| 語言與帳號 | 登入、重設密碼 | R4 加入中英文切換、24 小時制、閒置提醒及刪除帳號前的權限檢查。FAQ 與個資告知提供英文版，主辦規範維持中文 |

### 現場操作範例｜最後一個名額

依 SRD 情境 1～3，將企業參訪的 40 個名額縮成 1 個，讓觀眾能同時核對學生畫面和主辦名單。

1. **主辦單位**先建立一場報名中的企業參訪，正式名額 1 人，開放候補。依 SRD 限資工系三、四年級時，須準備兩名符合資格且未撞期的學生。
2. **訪客**從月曆找到活動，查看地點及報名資格。點選報名後登入，確認回到原活動頁。
3. **學生甲、乙**用不同瀏覽器登入。甲先報名，乙加入候補，兩人應分別看到已報名及候補第 1 位。
4. **甲在截止前取消**，乙重新整理我的活動後應轉為已報名。主辦名單應只剩乙，正式人數仍是 1 人。

本機示範可用 `manager` 建立活動，開放資工系與航管系、不限年級，讓 `student1` 和 `student3` 操作，再用電機系的 `student2` 驗證資格不符。完整流程見 [展示腳本](docs/R3-R4-demo錄影腳本.md) 與 [手動測試清單](docs/R3-R4-手動測試清單.md)。

## 開發流程與系統品質

| 要處理的問題 | 實作方式 | 驗證方式與效果 |
| --- | --- | --- |
| 前後端對同一規則理解不同 | 以故事代號整理 [R4 後端驗收清單](backend/docs/R4-acceptance.md)，在 [API 交接文件](backend/docs/R4-handoff.md) 列出欄位、狀態碼與錯誤代碼 | 後端用 pytest 驗證 API，前端用 Vitest 模擬操作。例如只填一個座標時，API 應拒絕儲存 |
| 同時報名或取消造成超收 | 在交易中檢查剩餘名額、已有紀錄與候補資格，取消與遞補一起更新 | 核對正式、候補人數與順位，避免只看請求成功與否 |
| 帳號遭他人沿用或跨單位操作 | 用 JWT 驗證身分，後端檢查管理單位與工作階段。改密碼後換發本裝置憑證，讓其他裝置的舊憑證失效 | 以不同單位、閒置逾時及改密碼前後的憑證測試存取結果 |
| 寄信失敗或重複通知 | 先將通知寫入寄信佇列，依活動、收件人與通知種類去重，由背景程序處理重試 | 可在寄信紀錄查詢失敗原因並重寄。驗收時分別確認佇列紀錄及實際收件 |

開發時在本機執行自動化測試與前端建置，再透過 PR 整合。展示站由 Render 從 GitHub 取得部署版本，人工觸發 Docker 部署。展示站閒置後可能休眠，首次載入及排程通知可能延遲。

## AI 協作方式

後端以活動地圖（B12）為例，從需求到驗收分成四步。

1. **訂出限制**　提供 SRD、SDD 和 Trello 驗收項目。主辦單位自行標示地點，座標選填，後端不呼叫付費地圖查詢服務。
2. **產生實作與案例**　請 AI 整理新增、修改與讀取活動時的欄位，協助撰寫 API 與測試。組員比對前端送出的欄位、資料庫型別和 API 回應。
3. **驗證邊界**　有效座標須能定位，兩欄都空時改用地點文字搜尋。只填一欄或超出範圍時，API 應回傳 HTTP 422 和 `COORDINATES_INVALID`。
4. **修正後重測**　若結果不符，把輸入、預期回應、實際回應和錯誤訊息交回 AI。先重跑失敗案例，再跑相關回歸測試，由組員檢查程式差異及畫面。

可對照 [後端 API 測試](backend/tests/test_r4_contract.py) 與 [前端地圖及關注測試](frontend/src/__tests__/r4MapAndFollows.spec.js)。瀏覽器封鎖地圖服務後能否照常報名，另列在 B12 手動驗收項目。

## 測試結果與缺失處理

STD v0.2 追蹤 83 項功能需求與 20 項非功能需求。開發庫和部署版測試使用不同程式副本，結果分列如下。

| 測試對象 | 結果 | 限制或後續處理 |
| --- | --- | --- |
| 開發庫 `a93eda2`，12/21 本機 pytest | 359 通過、1 跳過、0 失敗 | 缺少專用 MySQL 測試庫，另有 1 則相依套件警告。本機缺少 Vitest，Vite 建置中止 |
| Render 版工作副本，STD v0.2 | pytest 首輪 362 通過、1 失敗、1 跳過。隔離環境變數後 363 通過、1 跳過 | 測試殘留正式環境設定，影響下一個案例。修補只在副本驗證，待合併。MySQL 測試仍跳過 |
| 同一工作副本的 Vitest | 15 個檔案、102 項通過 | 含模擬雙語發布，展示站未執行公告寫入測試 |
| 本機併發報名 | 32 個執行緒送出 1,000 筆報名，100 人正式、900 人候補，順位連續。另案取消 10 人後遞補 10 人 | 已核對名額與順位，雲端尖峰流量、P95 回應時間及錯誤率仍待驗證 |
| 展示站 `f1d3ea1` | 首次出現 502，重試後可讀取 42 個系所、活動列表及中英文文件 | 502 原因尚未確認，長期可用率待測 |

- **已修正**　編輯活動時，停用單位曾讓整份表單無法儲存。現在保留可取消勾選的停用單位，並用 `editEvent.spec.js` 驗證修改流程。
- **部署版已調整**　雙語發布按鈕曾未啟用，部署版建置前已開啟 `VITE_B16_BACKEND`。仍需在可寫入的測試環境驗證發布與讀回。
- **待修正**　FAQ 和註冊頁可能同時顯示英文正文及缺少英文的警告。需補齊回應的語系資訊，再分別測試有英文與缺英文兩種情況。

## 團隊分工與進度

團隊成員為柯岳昇、王冠閔、黃俊捷、高揚、蔡承翰。部分 Trello 卡片未指派成員，下表按 GitHub 提交帳號列出可查證的工作。

| GitHub 帳號 | 主要貢獻 |
| --- | --- |
| Bigggwatermelon | MVP 至 R4 後端、單位管理權限、API 規格與整合測試 |
| gaoyang820 | R4 前後端串接、關注清單、地圖測試、雙語修正與手動測試工具 |
| Ryder1207 | 截止後取消申請與審核、改期取消、活動提醒的前端流程 |
| SACJYhpt | 現場報到、名單匯出、系統管理、單位統計及 MySQL 資料表 |
| Timmy945 | R3 候補流程、R4 前端與英文介面 |

依 [Trello](https://trello.com/b/9KOerBeJ) 匯出紀錄，R4 前端 **12/12** 張、後端 **13/13** 張、資料庫／文件／維運 **3/7** 張標記完成。剩下 4 張共 7 個未勾選項目，涵蓋 [閒置登出](https://trello.com/c/B6eaTMC7)、[刪除帳號後的資料保存說明](https://trello.com/c/pHUSibMO)、[地圖設定與測試](https://trello.com/c/rRFWWyUz) 和 [雙語文件及語系欄位](https://trello.com/c/fk35TaP7)。[R4 資料表](backend/docs/schema-r4-mysql.sql) 已有 `user_sessions`、座標與語系欄位，仍需逐項核對驗收條件。

## 版本控制

以開發庫 [main 在 a93eda2 的紀錄](https://github.com/SACJYhpt/SoftwareEngineering3/commits/a93eda2) 為準，含合併共 **67 筆提交**，其中 15 筆為 PR 合併紀錄。本機當時追蹤 18 個遠端分支（含 main，排除 HEAD）。[分支](https://github.com/SACJYhpt/SoftwareEngineering3/branches) 與 [全部 PR](https://github.com/SACJYhpt/SoftwareEngineering3/pulls?q=is%3Apr) 的即時數量以 GitHub 為準。

- 按功能或修正建立分支，再以 PR 合併至 main。例如 [#17](https://github.com/SACJYhpt/SoftwareEngineering3/pull/17) 整理 MySQL 結構，[#18](https://github.com/SACJYhpt/SoftwareEngineering3/pull/18) 整合 R4 前端與測試。
- 常用的提交訊息格式為 `類型(範圍): 摘要`，範圍可省略。例如 `fix(i18n): 英文介面補上單位與活動類型名稱`。52 筆非合併提交中，32 筆使用這類前綴，另 20 筆未依此格式撰寫。

## 本機執行

前端使用 Vue 3 與 Vite，後端使用 FastAPI 與 SQLAlchemy。本機示範使用 SQLite。請準備 Python 3.10 以上及 Node.js 22.12 以上，從專案根目錄開啟 Windows PowerShell。

1. 首次執行 `.\backend\run.ps1` 建立虛擬環境及 `.env`，看到伺服器啟動後按 Ctrl+C 停止。
2. 執行 `.\start-test.ps1` 啟動 API、背景程序、前端與測試信箱。預設沿用 `backend/r4-test.db`，如需全新資料可指定 `-Database demo-new.db`。請勿對共用資料庫執行 `--reset`。
3. 開啟 [本機網站](http://localhost:5173)、[測試信箱](http://127.0.0.1:8025) 或 [API 文件](http://127.0.0.1:8000/docs)。本機信件只送到測試信箱。

<details>
<summary>本機示範帳號與環境設定</summary>

示範帳號的密碼都是 `DemoOnly!2026`（只供本機測試，已完成信箱驗證）：

| 帳號 | 角色 | 用途 |
|---|---|---|
| `student1@demo.ntou.edu.tw` | 學生（資工系 1 年級） | 一般報名 |
| `student2@demo.ntou.edu.tw` | 學生（電機系 3 年級） | 已報名已額滿參訪 |
| `student3@demo.ntou.edu.tw`、`grad@demo.ntou.edu.tw` | 學生（航管系 4 年級、海生所研究生） | 其他系所與年級 |
| `teacher@demo.ntou.edu.tw`、`staff@demo.ntou.edu.tw` | 教師、行政人員 | 其他身分別 |
| `manager@demo.ntou.edu.tw` | 資工系活動管理者（一個單位） | 活動管理，建立活動時自動帶入主辦單位 |
| `multi@demo.ntou.edu.tw` | 吉他社、學生會的活動管理者（兩個單位） | 活動管理，建立活動時選擇主辦單位 |
| `admin@demo.ntou.edu.tw` | 系統管理員 | `/admin` 系統管理 |

### 環境限制

- 詳情頁內嵌地圖與建立活動時的地圖點選，須在 `frontend/.env.local` 設定 `VITE_GOOGLE_MAPS_API_KEY`（見 `frontend/.env.example`），未設定時可直接輸入經緯度，在 Google 地圖開啟連結仍可使用。
- R3 升級 R4 可使用 `backend/migrate_r4.py`，更舊的資料庫先依 R2／R3 交接升級。團隊資料庫由負責人執行，應用程式不會自行改表。
- 正式 SMTP、MySQL 驗收、跨瀏覽器（NFR-04-01、NFR-05-01）與易用性測試（NFR-03-02）要在部署環境另外進行。
- `init_data.py --demo` 建立的個資告知、主辦規範與常見問題是開發草案，正式上線前須由團隊確認內容後在 `/admin` 發布。

</details>

<details>
<summary>重跑自動化測試、效能測試與前端建置</summary>

從專案根目錄執行，先確認前端開發伺服器已停止。

```powershell
cd backend
.\venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\venv\Scripts\python.exe -m pytest -q -rs
.\venv\Scripts\python.exe scripts\load_test_mvp.py
cd ..\frontend
npm.cmd ci
npm.cmd test
npm.cmd run build
```

MySQL 整合測試需設定專用測試資料庫的 `MYSQL_TEST_URL`，未設定時會自動略過。效能測試預設以 1,000 筆活動資料模擬 50 人同時瀏覽，僅計算 API 回應時間。

</details>
