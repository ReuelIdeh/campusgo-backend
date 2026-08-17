const { pool } = require('../config/db');

// GET /api/drivers/me
async function getMyProfile(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT driver_id, full_name, email, phone_number, employee_id, license_number,
              license_expiry, profile_photo_url, driver_status, rating_average, created_at
       FROM drivers WHERE driver_id = $1`,
      [req.user.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Driver not found.' });
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/drivers/me/status — driver toggles available/offline
async function updateMyStatus(req, res, next) {
  try {
    const { driver_status } = req.body; // 'available' | 'offline'
    const allowed = ['available', 'offline'];
    if (!allowed.includes(driver_status)) {
      return res.status(400).json({ error: `driver_status must be one of: ${allowed.join(', ')}` });
    }
    const result = await pool.query(
      `UPDATE drivers SET driver_status = $1 WHERE driver_id = $2 RETURNING driver_id, driver_status`,
      [driver_status, req.user.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/drivers/me/push-token — Phase 11: same pattern as the
// passenger equivalent — see passengerController.js for the full comment.
async function updateMyPushToken(req, res, next) {
  try {
    const { push_token } = req.body;
    await pool.query(`UPDATE drivers SET push_token = $1 WHERE driver_id = $2`, [push_token || null, req.user.id]);
    res.json({ message: 'Push token updated.' });
  } catch (err) {
    next(err);
  }
}

// GET /api/drivers/me/trips — a driver's assigned trips
async function getMyTrips(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT t.trip_id, t.trip_status, t.scheduled_departure, t.actual_departure,
              r.route_name, v.plate_number
       FROM trips t
       JOIN routes r ON t.route_id = r.route_id
       JOIN vehicles v ON t.vehicle_id = v.vehicle_id
       WHERE t.driver_id = $1
       ORDER BY t.scheduled_departure DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// --- Admin-only ---

// POST /api/drivers — admin creates an approved driver account
// (This is the "account provisioning" step at the end of Phase 1's
// recruitment flow — the admin has already reviewed the applicant elsewhere.)
async function createDriver(req, res, next) {
  try {
    const bcrypt = require('bcryptjs');
    const { full_name, email, phone_number, password, employee_id, license_number, license_expiry } = req.body;

    if (!full_name || !email || !phone_number || !password || !employee_id || !license_number || !license_expiry) {
      return res.status(400).json({ error: 'Missing required fields.' });
    }

    const password_hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO drivers (full_name, email, phone_number, password_hash, employee_id, license_number, license_expiry)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING driver_id, full_name, email, employee_id`,
      [full_name, email, phone_number, password_hash, employee_id, license_number, license_expiry]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// GET /api/drivers — list all drivers (admin)
async function listDrivers(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT driver_id, full_name, email, phone_number, driver_status, rating_average, is_active, created_at
       FROM drivers ORDER BY created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/drivers/:id/status — admin suspends/reactivates a driver
async function setDriverStatus(req, res, next) {
  try {
    const { driver_status } = req.body;
    const result = await pool.query(
      `UPDATE drivers SET driver_status = $1 WHERE driver_id = $2 RETURNING driver_id, full_name, driver_status`,
      [driver_status, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Driver not found.' });
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// GET /api/drivers/:id/ratings is handled by ratingController — not duplicated here.

// GET /api/drivers/suggest?route_id=X — Driver Assignment Suggestion Algorithm
// (Phase 10; see src/algorithms/driverAssignment.js for the ranking logic itself).
// Ranks currently-available drivers by proximity to the given route's first
// stop, so an admin scheduling a trip sees a recommended order instead of
// an alphabetical dropdown. Ties (drivers within driver_tie_break_distance_km
// of each other) are broken by workload — fewer completed trips ranks first.
async function suggestDriversForTrip(req, res, next) {
  try {
    const { route_id } = req.query;
    if (!route_id) return res.status(400).json({ error: 'route_id is required.' });

    const { rankDriversByProximity } = require('../algorithms/driverAssignment');
    const { getNumberSetting } = require('../lib/settings');

    // The route's first stop is what "proximity" is measured against —
    // that's where the vehicle actually needs to be to start the trip.
    const startStop = await pool.query(
      `SELECT s.latitude, s.longitude
       FROM route_stops rs JOIN stops s ON rs.stop_id = s.stop_id
       WHERE rs.route_id = $1 ORDER BY rs.stop_order ASC LIMIT 1`,
      [route_id]
    );
    if (startStop.rows.length === 0) {
      return res.status(404).json({ error: 'Route has no stops yet — add stops before requesting driver suggestions.' });
    }
    const { latitude: targetLat, longitude: targetLon } = startStop.rows[0];

    // Each available driver's most recent known GPS position (from their
    // most recent trip's live_locations, if any) plus their completed-trip
    // count for the workload tie-break.
    const candidates = await pool.query(
      `SELECT d.driver_id, d.full_name,
              ll.latitude AS last_lat, ll.longitude AS last_lon,
              (SELECT COUNT(*) FROM trips t2 WHERE t2.driver_id = d.driver_id AND t2.trip_status = 'completed') AS completed_trip_count
       FROM drivers d
       LEFT JOIN LATERAL (
         SELECT loc.latitude, loc.longitude
         FROM live_locations loc
         JOIN trips t ON loc.trip_id = t.trip_id
         WHERE t.driver_id = d.driver_id
         ORDER BY loc.recorded_at DESC LIMIT 1
       ) ll ON true
       WHERE d.driver_status = 'available' AND d.is_active = true`
    );

    const tieBreakKm = await getNumberSetting('driver_tie_break_distance_km', 0.5);
    const ranked = rankDriversByProximity(
      candidates.rows.map((c) => ({ ...c, completed_trip_count: Number(c.completed_trip_count) })),
      Number(targetLat),
      Number(targetLon),
      tieBreakKm
    );

    res.json(ranked);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getMyProfile,
  updateMyStatus,
  updateMyPushToken,
  getMyTrips,
  createDriver,
  listDrivers,
  setDriverStatus,
  suggestDriversForTrip,
};
