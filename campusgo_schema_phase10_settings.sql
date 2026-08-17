-- ============================================================
-- CampusGo — Schema Addition: System Settings (Phase 10 — Smart Algorithms)
-- ============================================================
-- Run this AFTER campusgo_schema.sql and campusgo_schema_addition.sql.
-- Adds ONE table: a generic key-value settings store, seeded with the
-- tunable parameters the Phase 10 algorithms need. Using one generic
-- table (rather than a narrow "fare_settings" table) means any future
-- tunable parameter can be added with an INSERT, not a migration.
--
-- Run with: psql -U postgres -d campusgo -f campusgo_schema_phase10_settings.sql
-- ============================================================

CREATE TABLE system_settings (
    setting_key   VARCHAR(50) PRIMARY KEY,
    setting_value VARCHAR(100) NOT NULL,
    description   TEXT,
    updated_at    TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_system_settings_updated_at
  BEFORE UPDATE ON system_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Seed the defaults every Phase 10 algorithm reads. All are admin-editable
-- at runtime via GET/PATCH /api/admin/settings — nothing here is hardcoded
-- into application logic.
INSERT INTO system_settings (setting_key, setting_value, description) VALUES
  ('flat_fare', '150', 'Fare charged per booking, in Naira. Same for every trip regardless of distance — CampusGo does not use distance-based pricing.'),
  ('driver_tie_break_distance_km', '0.5', 'When ranking available drivers by distance to a trip''s start stop, drivers within this many km of each other are treated as "similarly close" and ranked by workload instead (fewer completed trips = higher priority).'),
  ('decongestion_capacity_threshold', '0.85', 'A route whose recent trips average at or above this fraction of seats filled is flagged as over-capacity (recommend adding trips).'),
  ('decongestion_min_trips_sample', '3', 'Minimum number of completed trips a route needs before it is included in demand analysis — avoids flagging a route based on one unrepresentative trip.'),
  ('fairplay_no_show_threshold', '3', 'Number of no_show or passenger-cancelled bookings within the lookback window that auto-raises a FairPlay flag for a passenger.'),
  ('fairplay_lookback_days', '30', 'Rolling window, in days, that FairPlay auto-detection looks back over for passenger no-show/cancellation counts.'),
  ('fairplay_min_driver_rating', '2.5', 'A driver whose rating_average falls at or below this value (with at least 3 ratings) is auto-flagged for FairPlay review.');

-- ============================================================
-- End of migration
-- ============================================================
