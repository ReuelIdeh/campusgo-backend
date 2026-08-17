-- ============================================================
-- CampusGo — Schema Addition: Wallet, Chat, Lost & Found,
-- Favorite Locations, FairPlay Flags
-- ============================================================
-- This is a MIGRATION file, not a replacement for campusgo_schema.sql.
-- Run this AFTER your original schema is already loaded — it only
-- ADDS new tables/columns, it does not touch your existing 13 tables
-- or any data already in them.
--
-- How to run it (same method you used for the original schema):
--   psql -U postgres -d campusgo -f campusgo_schema_addition.sql
-- ============================================================

-- ---------- NEW ENUM TYPES ----------
CREATE TYPE payment_method_enum    AS ENUM ('cash', 'wallet');
CREATE TYPE wallet_txn_type_enum   AS ENUM ('topup', 'debit', 'refund');
CREATE TYPE sender_type_enum       AS ENUM ('passenger', 'driver');
CREATE TYPE lost_found_status_enum AS ENUM ('reported', 'returned', 'confirmed');
CREATE TYPE fairplay_status_enum   AS ENUM ('open', 'reviewed', 'dismissed');
CREATE TYPE fairplay_target_enum   AS ENUM ('passenger', 'driver');

-- ---------- EXTEND bookings (fare + payment method) ----------
-- Your original bookings table didn't carry a fare or payment method,
-- since the shuttle model doesn't require one — but a wallet payment
-- needs something to debit against, so we add both here.
ALTER TABLE bookings
  ADD COLUMN payment_method payment_method_enum NOT NULL DEFAULT 'cash',
  ADD COLUMN fare_amount    NUMERIC(8,2) NOT NULL DEFAULT 0;

-- ============================================================
-- WALLET MODULE
-- ============================================================

-- One wallet per passenger. Drivers/admins don't have wallets in this design.
CREATE TABLE wallets (
    wallet_id     SERIAL PRIMARY KEY,
    passenger_id  INTEGER NOT NULL UNIQUE REFERENCES passengers(passenger_id) ON DELETE CASCADE,
    balance       NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
    created_at    TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Every top-up, debit, or refund is logged here — this is the ledger,
-- wallets.balance is just the running total for quick reads.
CREATE TABLE wallet_transactions (
    transaction_id   SERIAL PRIMARY KEY,
    wallet_id         INTEGER NOT NULL REFERENCES wallets(wallet_id) ON DELETE CASCADE,
    type              wallet_txn_type_enum NOT NULL,
    amount            NUMERIC(10,2) NOT NULL CHECK (amount > 0),
    related_booking_id INTEGER REFERENCES bookings(booking_id) ON DELETE SET NULL,
    created_at        TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- CHAT MODULE
-- ============================================================

-- One chat thread per (trip, passenger) pair — the passenger booked on
-- that trip can message the assigned driver, and vice versa.
CREATE TABLE chats (
    chat_id       SERIAL PRIMARY KEY,
    trip_id       INTEGER NOT NULL REFERENCES trips(trip_id) ON DELETE CASCADE,
    passenger_id  INTEGER NOT NULL REFERENCES passengers(passenger_id) ON DELETE CASCADE,
    driver_id     INTEGER NOT NULL REFERENCES drivers(driver_id) ON DELETE CASCADE,
    created_at    TIMESTAMP NOT NULL DEFAULT NOW(),
    UNIQUE (trip_id, passenger_id)
);

CREATE TABLE messages (
    message_id    BIGSERIAL PRIMARY KEY,
    chat_id       INTEGER NOT NULL REFERENCES chats(chat_id) ON DELETE CASCADE,
    sender_type   sender_type_enum NOT NULL,
    sender_id     INTEGER NOT NULL,
    message_text  TEXT NOT NULL,
    is_read       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- LOST & FOUND MODULE
-- ============================================================

CREATE TABLE lost_found_reports (
    report_id     SERIAL PRIMARY KEY,
    trip_id       INTEGER NOT NULL REFERENCES trips(trip_id) ON DELETE CASCADE,
    passenger_id  INTEGER NOT NULL REFERENCES passengers(passenger_id) ON DELETE CASCADE,
    item_type     VARCHAR(100) NOT NULL,
    description   TEXT,
    status        lost_found_status_enum NOT NULL DEFAULT 'reported',
    created_at    TIMESTAMP NOT NULL DEFAULT NOW(),
    resolved_at   TIMESTAMP
);

-- ============================================================
-- FAVORITE LOCATIONS (FR11 — quick-select pickup/destination)
-- ============================================================

CREATE TABLE favorite_locations (
    favorite_id   SERIAL PRIMARY KEY,
    passenger_id  INTEGER NOT NULL REFERENCES passengers(passenger_id) ON DELETE CASCADE,
    stop_id       INTEGER NOT NULL REFERENCES stops(stop_id) ON DELETE CASCADE,
    label         VARCHAR(50),   -- e.g. "Hostel", "Faculty" — passenger's own nickname
    created_at    TIMESTAMP NOT NULL DEFAULT NOW(),
    UNIQUE (passenger_id, stop_id)
);

-- ============================================================
-- FAIRPLAY MODULE (FR30 — abuse/misuse flag review queue)
-- ============================================================

CREATE TABLE fairplay_flags (
    flag_id       SERIAL PRIMARY KEY,
    target_type   fairplay_target_enum NOT NULL,
    target_id     INTEGER NOT NULL,          -- passenger_id or driver_id, depending on target_type
    raised_by_admin_id INTEGER REFERENCES admins(admin_id) ON DELETE SET NULL,
    reason        TEXT NOT NULL,
    status        fairplay_status_enum NOT NULL DEFAULT 'open',
    created_at    TIMESTAMP NOT NULL DEFAULT NOW(),
    reviewed_at   TIMESTAMP
);

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX idx_wallet_txn_wallet        ON wallet_transactions(wallet_id);
CREATE INDEX idx_chats_trip               ON chats(trip_id);
CREATE INDEX idx_messages_chat            ON messages(chat_id);
CREATE INDEX idx_messages_created         ON messages(created_at);
CREATE INDEX idx_lost_found_status        ON lost_found_reports(status);
CREATE INDEX idx_lost_found_passenger     ON lost_found_reports(passenger_id);
CREATE INDEX idx_favorites_passenger      ON favorite_locations(passenger_id);
CREATE INDEX idx_fairplay_status          ON fairplay_flags(status);

-- ============================================================
-- TRIGGERS (reuses the set_updated_at() function from your original schema)
-- ============================================================
CREATE TRIGGER trg_wallets_updated_at BEFORE UPDATE ON wallets FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================
-- End of migration
-- ============================================================
