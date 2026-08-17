const { pool } = require('../config/db');

// GET /api/passengers/me — the logged-in passenger's own profile
async function getMyProfile(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT passenger_id, full_name, email, phone_number, id_number, passenger_type,
              department, profile_photo_url, is_verified, created_at
       FROM passengers WHERE passenger_id = $1`,
      [req.user.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Passenger not found.' });
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// PUT /api/passengers/me — update own profile
async function updateMyProfile(req, res, next) {
  try {
    const { full_name, phone_number, department, profile_photo_url } = req.body;
    const result = await pool.query(
      `UPDATE passengers
       SET full_name = COALESCE($1, full_name),
           phone_number = COALESCE($2, phone_number),
           department = COALESCE($3, department),
           profile_photo_url = COALESCE($4, profile_photo_url)
       WHERE passenger_id = $5
       RETURNING passenger_id, full_name, email, phone_number, department, profile_photo_url`,
      [full_name, phone_number, department, profile_photo_url, req.user.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/passengers/me/push-token — Phase 11: register/update this
// passenger's Expo push token, called once on login and again whenever
// Expo issues a new token (tokens can rotate). Sending push_token: null
// clears it (e.g. on logout, so a shared/reset device stops receiving
// notifications for the previous account).
async function updateMyPushToken(req, res, next) {
  try {
    const { push_token } = req.body;
    await pool.query(`UPDATE passengers SET push_token = $1 WHERE passenger_id = $2`, [
      push_token || null,
      req.user.id,
    ]);
    res.json({ message: 'Push token updated.' });
  } catch (err) {
    next(err);
  }
}

// GET /api/passengers/me/bookings — ride history for the logged-in passenger
async function getMyBookings(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT b.booking_id, b.booking_status, b.created_at,
              t.trip_id, t.scheduled_departure, t.trip_status,
              ps.stop_name AS pickup_stop, ds.stop_name AS dropoff_stop,
              r.route_name
       FROM bookings b
       JOIN trips t ON b.trip_id = t.trip_id
       JOIN routes r ON t.route_id = r.route_id
       JOIN stops ps ON b.pickup_stop_id = ps.stop_id
       JOIN stops ds ON b.dropoff_stop_id = ds.stop_id
       WHERE b.passenger_id = $1
       ORDER BY b.created_at DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// --- Admin-only ---

// GET /api/passengers — list all passengers (admin)
async function listPassengers(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT passenger_id, full_name, email, phone_number, passenger_type, is_verified, is_active, created_at
       FROM passengers ORDER BY created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/passengers/:id/status — suspend/reactivate a passenger (admin)
async function setPassengerActiveStatus(req, res, next) {
  try {
    const { is_active } = req.body;
    const result = await pool.query(
      `UPDATE passengers SET is_active = $1 WHERE passenger_id = $2 RETURNING passenger_id, full_name, is_active`,
      [is_active, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Passenger not found.' });
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

module.exports = { getMyProfile, updateMyProfile, updateMyPushToken, getMyBookings, listPassengers, setPassengerActiveStatus };
