-- ER-US-J01 / FR-09-01：稽核紀錄不可修改或刪除（MySQL 資料庫層保護）
--
-- 用途：讓應用程式使用的資料庫帳號 (event_app) 對 audit_logs 只有 SELECT 與 INSERT，
--       其他資料表維持一般讀寫。即使有人繞過應用程式直接用該帳號下 SQL，也無法改刪稽核紀錄。
--
-- 執行時機：先用 init_db.py 建好資料表，再由資料庫擁有者 (root 或 DBA) 執行一次：
--   docker compose --env-file mysql.env exec -T mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" event_registration' < docs/mysql-audit-guard.sql
--
-- 注意：
-- 1. 執行後 event_app 不再有 CREATE / DROP / ALTER，結構變更 (migration) 與還原備份須改用擁有者帳號。
--    還原 (restore_to_empty_database) 的目標資料庫連線請使用擁有者帳號。
-- 2. 新增資料表時，須在下方補上對應的 GRANT，否則應用程式無法存取該表。
-- 3. 資料庫名稱或帳號名稱不同時，請先替換 event_registration 與 'event_app'@'%'。
-- 4. 驗證：以 event_app 登入後執行 UPDATE audit_logs SET action='x'; 應回傳 ERROR 1142 (UPDATE command denied)。

REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'event_app'@'%';

GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.user_sessions TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.event_follows TO 'event_app'@'%';

GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.account_requests TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.account_tokens TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.backup_records TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.cancellation_requests TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.email_attempts TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.event_types TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.events TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.login_throttles TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.organizer_acknowledgements TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.outgoing_emails TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.published_documents TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.registration_workflow_locks TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.registrations TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.revoked_tokens TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.unit_managers TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.units TO 'event_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON event_registration.users TO 'event_app'@'%';

-- 稽核紀錄：只能新增與查詢
GRANT SELECT, INSERT ON event_registration.audit_logs TO 'event_app'@'%';

-- 每日備份使用 mysqldump --single-transaction；LOCK TABLES 供 mysqldump 使用
GRANT LOCK TABLES ON event_registration.* TO 'event_app'@'%';

FLUSH PRIVILEGES;
