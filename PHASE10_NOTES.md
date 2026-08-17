# Phase 10 — Smart Algorithms (Backend Additions)

This backend now includes the Phase 10 Smart Algorithms. If you already
deployed an earlier version of this backend, here's exactly what changed.

## 1. Run the new migration

After your existing schema (`campusgo_schema.sql` +
`campusgo_schema_addition.sql`), run:

```
psql -U postgres -d campusgo -f campusgo_schema_phase10_settings.sql
```

This adds one table, `system_settings` — a generic key-value store seeded
with 7 tunable parameters (flat fare, driver tie-break distance, demand
analysis thresholds, FairPlay thresholds). All are viewable/editable at
`GET`/`PATCH /api/admin/settings` (also has a UI in the Admin Dashboard's
Settings page).

## 2. What each algorithm actually does

The original Phase 10 prompt was written for the old on-demand ride-hailing
concept. Two of its seven algorithms don't apply to CampusGo's actual
scheduled-trip model and were intentionally not built — **Passenger
Ride-Sharing** (already solved structurally: passengers booking the same
scheduled trip already share it) and **Wallet fare-splitting** (no shared
trip cost to split, since bookings are individual seats).

The other five, reinterpreted and implemented for real:

| Original name | What's actually implemented | Where |
|---|---|---|
| Seat Allocation | Already existed (capacity check); added live seat-count broadcast | `bookingController.js`, `trip:seats_updated` socket event |
| Wallet (fare) | Fare is now server-determined and flat (never trusted from the client — this closed a real integrity gap) | `bookingController.js`, `system_settings.flat_fare` |
| Driver Matching → **Driver Assignment Suggestion** | Ranks available drivers by Haversine distance to a trip's start stop, tie-broken by workload | `src/algorithms/driverAssignment.js`, `GET /api/drivers/suggest?route_id=` |
| Decongestion → **Demand Analysis** | Classifies each route as over-capacity / under-utilized / balanced based on real booking fill rates | `src/algorithms/demandAnalysis.js`, `GET /api/admin/demand-analysis` |
| Emergency Priority | Open SOS alerts sorted by severity then age | `src/algorithms/emergencyPriority.js`, wired into `GET /api/sos?status=open` |
| FairPlay | Auto-detects repeated passenger no-shows/cancellations and low driver ratings, auto-raises a flag | `src/algorithms/fairplayDetection.js`, `POST /api/fairplay/scan` |

## 3. A real bug this closed

`bookingController.js` previously accepted `fare_amount` directly from the
client's `POST /api/bookings` request body and trusted it. Since CampusGo's
fare is meant to be flat regardless of distance, this meant a modified app
request could book a trip for any fare — including zero. The server now
looks up `system_settings.flat_fare` itself and ignores anything the client
sends. If you're calling this endpoint directly (e.g. via Postman), you no
longer need to (and can't) pass `fare_amount`.

## 4. New/changed endpoints

```
GET   /api/settings/fare                    (any role — display-only)
GET   /api/drivers/suggest?route_id=         (admin)
GET   /api/admin/demand-analysis             (admin)
GET   /api/admin/settings                    (admin)
PATCH /api/admin/settings/:key               (admin)
POST  /api/fairplay/scan                     (admin)
```

`POST /api/bookings` no longer accepts `fare_amount` in the request body
(silently ignored if sent — the server-determined value is always used).

## 5. Verify it yourself

```
node scripts/logic_tests_phase10.js
```

18 genuine, executable unit tests against the real algorithm modules — no
database or network required. All pass on a correct install.
