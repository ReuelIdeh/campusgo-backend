-- ============================================================
-- CampusGo — Schema Addition: Push Notification Tokens (Phase 11)
-- ============================================================
-- Run this AFTER campusgo_schema.sql, campusgo_schema_addition.sql, and
-- campusgo_schema_phase10_settings.sql.
--
-- Adds one nullable column to passengers and drivers: their current Expo
-- push token. Nullable because a passenger/driver who hasn't opened the
-- app on a real device yet (or denied notification permission) simply
-- has no token — push sending skips them silently rather than erroring.
--
-- Admins are NOT included: the Admin Dashboard is a web app, and browser
-- push notifications are a different technology (service workers + the
-- Web Push API, not Expo push tokens) — out of scope here, noted as a
-- real limitation rather than built partially.
--
-- Run with: psql -U postgres -d campusgo -f campusgo_schema_phase11_push.sql
-- ============================================================

ALTER TABLE passengers ADD COLUMN push_token VARCHAR(255);
ALTER TABLE drivers ADD COLUMN push_token VARCHAR(255);

-- ============================================================
-- End of migration
-- ============================================================
