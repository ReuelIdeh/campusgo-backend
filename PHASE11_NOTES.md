# Phase 11 — Real-Time Features

The original Phase 11 prompt asked for six real-time features: live driver
locations, live passenger tracking, instant ride requests, chat, push
notifications, and ride status updates. Five of these already existed by
the time this phase started — built incrementally across Phases 6, 9, and
10 as the features they support were implemented. This document
consolidates all six into one reference: event names, payload shapes, and
exactly which backend module/algorithm triggers each one.

One feature needed real reinterpretation, and one was a genuine gap that
got built here for the first time. Both are called out below rather than
glossed over.

---

## 1. Live Driver Locations

**Triggered by:** the Driver app's `NavigationScreen`, which reads real
device GPS via `expo-location` and emits this every ~4 seconds while a
trip is `in_progress`.

**Event:** `driver:location_update` (client → server)
```json
{ "trip_id": 12, "latitude": 7.1167, "longitude": 6.2833, "heading": 84, "speed_kmh": 22.5 }
```

**Server behavior** (`src/sockets/socketHandler.js`): saves the point to
`live_locations`, then rebroadcasts it.

**Event:** `trip:location` (server → clients in room `trip:<id>`)
```json
{ "trip_id": 12, "latitude": 7.1167, "longitude": 6.2833, "heading": 84, "speed_kmh": 22.5 }
```

Received by: the Passenger app's Trip Tracking screen, the Admin
Dashboard's Live Map and Dashboard pages (all three join the trip's room
via `trip:join` first).

---

## 2. Live Passenger Tracking

This is the receiving side of #1, plus two more events that complete the
"what's happening with my trip right now" picture:

**Event:** `trip:status_changed` (server → `trip:<id>` room)
— triggered by `tripController.updateTripStatus()` whenever a driver
starts/ends a trip or an admin cancels one.
```json
{ "trip_id": 12, "trip_status": "in_progress" }
```

**Event:** `trip:seats_updated` (server → `trip:<id>` room) — **Phase 10's
Seat Allocation enhancement**, triggered by `bookingController.js` on
every booking or cancellation.
```json
{ "trip_id": 12, "seats_taken": 9, "capacity": 14 }
```

---

## 3. Instant Ride Requests → Reinterpreted

The original spec assumed an on-demand model: a passenger requests a ride,
the request goes out to nearby drivers instantly, one accepts. CampusGo
doesn't have this — passengers book a seat on an already-scheduled trip
(Phase 3's working principle), so there is no "request" that goes out to
be accepted.

What actually serves the same underlying need — a passenger acting and
immediately seeing system-wide effect — is **Seat Allocation** (#2 above,
`trip:seats_updated`): the moment a passenger books, every other passenger
looking at that trip sees the seat count update live. That's the
structural equivalent of an "instant" interaction in a pre-scheduled
model, and it was already built (Phase 10) before this phase started.

---

## 4. Chat

**Event:** `chat:join` (client → server) — room `chat:<id>`, joined by
both parties after opening a chat via `GET /api/chats/trip/:tripId`.

**Event:** `chat:send_message` (client → server)
```json
{ "chat_id": 7, "sender_type": "passenger", "sender_id": 3, "message_text": "I'm at the gate" }
```

**Event:** `chat:new_message` (server → `chat:<id>` room) — the inserted
message row, broadcast to both participants instantly.

A REST fallback (`POST /api/chats/:chatId/messages`) exists for when a
client isn't connected to the socket — both paths now also trigger a push
notification (see #5) to whichever party didn't send it.

---

## 5. Push Notifications — New in This Phase

Everything above only reaches an app that's open and connected. Nothing
before this phase reached a closed app. This was the one real gap in
Phase 11's scope, and it's built for real here — not just documented
around.

**How it works:** each passenger/driver device registers an Expo push
token on login (`usePushNotifications` hook in both mobile apps),
`PATCH`ed to `/api/passengers/me/push-token` or `/api/drivers/me/push-token`
and stored in the new `push_token` column (migration:
`campusgo_schema_phase11_push.sql`). The backend sends via `src/lib/push.js`,
which calls Expo's public push API — no paid account or API key needed.

**Wired into three real trigger points:**

| Trigger | Sent to | Payload `data` |
|---|---|---|
| Trip status changes (`tripController.updateTripStatus`) | Every booked passenger | `{ screen: "TripTracking", tripId }` |
| SOS alert resolved (`sosController.updateAlertStatus`) | The passenger/driver who raised it | `{ screen: "Home" }` |
| New chat message (both `chatController.sendMessage` and the socket path) | Whichever party didn't send it | `{ screen: "Chat", tripId, ...passengerId/passengerName for drivers }` |

**Tap-to-navigate:** each app has a `navigationRef.js` that lets a
notification-tap handler (which runs outside the React component tree)
call `navigate()` anyway. It also translates tab-nested screens (e.g.
`"Home"`) into React Navigation's nested-navigator form automatically —
see the code comments for why this has to be a client-side concern, not
something baked into the push payload.

**Scope decision:** admins are NOT included. The Admin Dashboard is a
browser app; browser push uses a completely different technology (service
workers + the Web Push API), not Expo push tokens. Building that would
have been a different feature wearing the same name — noted here as
future work, not silently skipped.

**What's NOT tested:** the actual network call to Expo's push API isn't
covered by the unit tests (`scripts/logic_tests_phase11.js`) — that would
require either hitting the real network or mocking `fetch`, neither of
which this project's testing approach does. What IS tested (9/9 passing):
the payload-building logic — token filtering, message truncation, correct
Expo message shape — since that's the part with real decision logic.

**A bug caught building this:** the push payload originally sent `chatId`
in its data, but both apps' Chat screens actually navigate via `tripId`
(the driver's also needs `passengerId`) — sending `chatId` would have
silently broken tap-to-open. Fixed in `chatController.js`. Separately,
the SOS-resolved push originally targeted `"Home"` directly, which is a
tab screen nested inside `MainTabs`, not a top-level route — the same
nested-navigator issue documented in the FYP report's Chapter 4 findings.
Fixed via the `navigationRef.js` translation described above.

**Two more caught in a second verification pass:** neither app cleared
its push token from the backend on logout — on a shared device, logging
out and having someone else log in would leave the previous account's
`push_token` row still pointing at that device, misdelivering the
previous account's future notifications to whoever's using it next.
Fixed in both apps' `AuthContext.js`: `logout()` now calls
`updateMyPushToken(null)` before discarding the local session (best-effort
— logout still succeeds locally even if this call fails, e.g. no network).
Separately, neither `app.json` registered the `expo-notifications` config
plugin or an EAS project ID, unlike the existing `YOUR_GOOGLE_MAPS_API_KEY`
placeholder pattern already used elsewhere in both files — added
`"plugins": ["expo-notifications"]` and a matching `YOUR_EAS_PROJECT_ID`
placeholder to both, so the gap is visible and consistent with how this
project already flags configuration you need to fill in yourself.

---

## 6. Ride Status Updates

Same as `trip:status_changed` in #2 — one event, serving both the "live
tracking" and "status updates" halves of the original spec, since they're
the same underlying signal. Now also triggers a push notification (#5),
so it's the one feature that reached all three delivery channels: durable
DB row (`notifications` table), live socket event, and push.

---

## Compulsory Checklist

- [x] Live driver locations
- [x] Live passenger tracking
- [x] Instant ride requests — *reinterpreted; see Section 3 for why the original doesn't apply*
- [x] Chat
- [x] Push notifications — *new in this phase*
- [x] Ride status updates

## Carried Forward to Next Phase

- All six real-time features are implemented and cross-referenced against
  their exact trigger points — Phase 12 (Testing) can write test cases
  directly against the event names and payloads documented above.
- Push notification payloads are now the authoritative contract between
  backend and both mobile apps — any future notification-triggering event
  should follow the same `{ screen, ...params }` shape so
  `navigateFromNotification` keeps working without per-notification-type
  special-casing.
- Browser push for the Admin Dashboard remains unbuilt and should be
  scoped as its own item if needed — it is a different technology, not an
  extension of the Expo push work done here.
