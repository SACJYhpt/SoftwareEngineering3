# 候補功能前後端整合備註

本專案後端已實作候補流程，前端已依實際 FastAPI 路由與 schema 對齊。候補順位、遞補結果、名額及衝突判斷均由後端負責；前端只呈現回傳資料。

## 實際使用的 API

- `POST /events/{event_id}/registrations`：報名入口。若正式名額已滿且候補開放，後端會建立 `waitlisted` 狀態，不需要額外的 `/waitlist` 路由。
- `DELETE /events/{event_id}/registrations/me`：本人取消有效報名或候補；後端會處理候補順位及遞補。
- `GET /events/{event_id}`：活動詳情及本人狀態。
- `GET /me/events`：個人即將參加活動，包含 `registered`、`waitlisted`；本次同步後也包含尚未結束活動的 `not_promoted`。
- `GET /events/{event_id}/registrations`：管理者名單，回傳 `registrations`、`waitlist_count`、`waitlist`。候補項目包含 `registration_id`、`waitlist_position`、`waitlisted_at` 等欄位。
- `POST /events/{event_id}/registrations/{registration_id}/remove`：管理者移出正式報名者或候補者，JSON body 必須包含 `{ "reason": "移出原因", "confirmed": true }`。
- `POST /events/{event_id}/registrations/switch`：D11 / E07 切換活動，body 使用 `source_event_ids`、`source_status`（`registered` 或 `waitlisted`）、`confirmed: true`。

## 重要回傳欄位與狀態

`GET /events/{event_id}` 回傳：

- `waitlist_enabled`、`waitlist_capacity`、`waitlist_count`
- `my_registration_status`：例如 `已報名`、`候補第 2 位`、`未遞補`、`未報名`
- `waitlist_position`：本人目前順位，非候補時為 `null`
- `can_register`：後端判斷目前登入者是否可進入報名流程

`POST /events/{event_id}/registrations` 回傳 `status`（`registered` 或 `waitlisted`）、`registration_status`、`waitlist_position`、`waitlist_count`。前端依 `status` 顯示「報名成功」或候補順位。

## 狀態同步

- 遞補成功：後端將狀態改為 `registered`，詳情頁及個人專區重新讀取後顯示「已報名」。
- 未遞補：後端狀態為 `not_promoted`，詳情頁及個人專區顯示「未遞補」。個人即將參加 API 已同步納入未結束活動的此狀態。
- 取消候補：使用既有本人取消路由；後端取消後會依規則遞補下一位。
- 管理者移出：使用既有 `remove` 路由，原因及 `confirmed: true` 都是必要欄位。

## 啟動與驗收提醒

前端先確認 `.env` 的 `VITE_API_BASE` 指向後端 API base（若 Vite proxy 已設定則可沿用 `/api`）。後端背景 worker 需依部署文件啟動，否則定時候補截止結算、提醒及通知郵件不會自行執行。
