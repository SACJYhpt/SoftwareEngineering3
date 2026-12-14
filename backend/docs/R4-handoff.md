# R4 後端交接（契約修正版）

目前直接在組員最新分支 `fix/srd-v07-alignment` 的 `team-r3-backend` 工作目錄接續處理，基底為 `34b3a2f`。R4 後端範圍已完成本機驗證，前端與實際 MySQL 整合由對應組員驗收。

以 `docs/SRD-v0_8.md`、`docs/SDD-v0_4.md` 及 Trello 後端卡為準。完整 13 卡／76 項驗收清單見 [R4-acceptance.md](R4-acceptance.md)。

| 範圍 | API 與行為 |
| --- | --- |
| A06 | `POST /auth/keepalive`；閒置超時撤銷 jti 並刪除 session，回 401 `SESSION_IDLE_TIMEOUT`。一般請求超過 60 秒才更新活動時間。keepalive 明確更新；token 剩餘不到 10 分鐘時換發並回 200，否則 204 |
| A09 | `PATCH /me/password`；錯誤密碼回 400 `PASSWORD_INCORRECT`，共用登入鎖定；換發本裝置 token，其他憑證失效。通知去重鍵為 `password-changed:{user_id}:{token_version}` |
| A11 | `POST /me/grade-confirmation`；台灣時間每年 8/1 切學年；非學生回 `GRADE_CONFIRMATION_NOT_APPLICABLE` |
| A13 | `POST /me/account-deletion`；需密碼與 `confirm:true`。admin 或仍有單位資格者回 `ACCOUNT_HAS_MANAGEMENT_ROLE`；有已截止未結束的正式報名回 `ACCOUNT_HAS_LOCKED_REGISTRATIONS` 與活動清單。取消、遞補、去識別化、清除 token/session/follow、撤銷本憑證與匿名 `account.delete` 稽核同一交易完成 |
| B06/B10/B14 | `GET /events` 參數 `q/type/date_from/date_to/open_only/include_past/unit_id/limit/offset`。條件取交集，排除已取消活動；預設由近到遠，`include_past=true` 改由新到舊。列表批次取得人數、單位及本人狀態；總數在 `X-Total-Count` |
| B10 | `GET /units/{unit_id}` 公開回傳 id/name/kind/is_active；停用單位仍可讀，不存在回 `UNIT_NOT_FOUND`。單位前端頁預設帶 `include_past=true` |
| B12 | 建立／修改接受選填 latitude/longitude，必須成對且在值域內；否則 `COORDINATES_INVALID`。詳情回傳座標與地圖連結，無座標時用原地點字串搜尋；不呼叫付費地圖 API |
| B13 | `GET /events/calendar?year=2030&month=2`；另接受 q/type/open_only/include_past/unit_id。回傳 `[{date,count,events:[EventSummary]}]`，台灣日期分組、不分頁 |
| B15 | `PUT /events/{id}/follow`、`DELETE /events/{id}/follow`；不允許時回 `FOLLOW_NOT_ALLOWED`。開放通知固定鍵 `follow-open:{event_id}:{user_id}`；取消通知固定鍵 `follow-cancel:{event_id}:{user_id}`。取消通知在取消活動的交易內建立，排程不補發取消通知 |
| B16 | `PATCH /me/preferences` 儲存語言；登入／個資回傳 locale，信件依收件人語言產生。業務錯誤 `detail.code/message/附加參數`，message 保持中文，由前端依 code 翻譯。個資告知及 FAQ 發布必須同時中英，主辦規範只收中文；GET 文件支援 locale=en。註冊記錄 locale/privacy_locale |

這次沒有納入未排定的 A12/B07/B08/B18。前端畫面、地圖封鎖後的呈現、全站語系掃描及 375px 驗收需和前端共同完成。

## 資料庫

保留 `migrate_r4.py` 的新增式升級工具，預設只列計畫，`--apply` 才增加欄位／資料表。既有資料先備份，由資料庫負責人操作。MySQL 升級後重新套用 `mysql-audit-guard.sql`，稽核表仍只授 SELECT/INSERT。

新增 user_sessions、event_follows；users 的 locale/privacy_locale/grade_confirmed_year；events 的 latitude/longitude；published_documents.content_en。

設定：`IDLE_TIMEOUT_SECONDS=1800`、`SESSION_TOUCH_SECONDS=60`、`TOKEN_REFRESH_SECONDS=600`，可調短以驗證時間邊界。升級前 token 仍僅沿用原到期時間；新版登入建立 session。

## 驗證結果

2026-12-11，在組員分支 `fix/srd-v07-alignment` 的工作目錄完成：

- 完整回歸：**345 passed、1 skipped**，199.64 秒；略過的是未設定專用 `MYSQL_TEST_URL` 的 MySQL 測試。
- 最後追加／重跑契約與英文信件：**26 passed**，15.42 秒，包含跨年、閏年、座標錯誤碼與原文保留。此 26 項與完整回歸有重疊，不相加作為一次完整執行的數量。
- 實際本機 HTTP 壓測：1,000 活動、50 併發、500 請求；首頁 249 次、p95 **0.279 秒**，詳情 251 次、p95 **0.198 秒**，100% 在 3 秒內、零非 200 回應。
- 另以 ASGI / SQLite 檢查新增 open_only 與組合篩選，p95 **0.332～0.399 秒**、零錯誤。
- 新增式資料庫升級 dry-run／保留資料／重跑與 MySQL DDL 編譯測試通過。
- 前端目錄沒有變更；沒有修改團隊資料庫或執行權限 SQL。

```powershell
python -m pytest -q
python scripts/load_test_mvp.py --events 1000 --users 50 --requests 10
```

本機 loopback 的 HTTP 壓測不使用環境代理，避免把 localhost 流量送往外部 SOCKS 代理；測試遠端部署時仍保留環境代理設定。`scripts/benchmark_r4.py` 提供不含網路傳輸的 ASGI 篩選壓測。

本機 SMTP 測試伺服器的實際寄信、重試與失敗處理均已通過，沒有對外寄信。正式 MySQL／SMTP、前端完整英文化、375px 呈現及地圖載入失敗的畫面仍由對應環境與組員共同驗收；不能用 SQLite 結果取代 MySQL 驗收。
