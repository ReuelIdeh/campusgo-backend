const { pool } = require('../config/db');

// GET /api/admin/analytics — headline numbers for the admin dashboard home screen
async function getAnalytics(req, res, next) {
  try {
    const [passengers, drivers, trips, activeSos, ratingsAvg] = await Promise.all([
      pool.query(`SELECT COUNT(*) FROM passengers WHERE is_active = true`),
      pool.query(`SELECT COUNT(*) FROM drivers WHERE is_active = true`),
      pool.query(`SELECT COUNT(*) FROM trips WHERE trip_status = 'completed'`),
      pool.query(`SELECT COUNT(*) FROM sos_alerts WHERE status = 'open'`),
      pool.query(`SELECT ROUND(AVG(rating_average)::numeric, 2) AS avg FROM drivers WHERE rating_average > 0`),
    ]);

    res.json({
      total_active_passengers: Number(passengers.rows[0].count),
      total_active_drivers: Number(drivers.rows[0].count),
      total_completed_trips: Number(trips.rows[0].count),
      open_sos_alerts: Number(activeSos.rows[0].count),
      average_driver_rating: ratingsAvg.rows[0].avg || 0,
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/admin/trips/active — every trip currently in progress, for a live map view
async function getActiveTrips(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT t.trip_id, t.trip_status, r.route_name, v.plate_number, d.full_name AS driver_name
       FROM trips t
       JOIN routes r ON t.route_id = r.route_id
       JOIN vehicles v ON t.vehicle_id = v.vehicle_id
       JOIN drivers d ON t.driver_id = d.driver_id
       WHERE t.trip_status = 'in_progress'`
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// GET /api/admin/demand-analysis — Demand Analysis Algorithm (Phase 10,
// reinterpreted from the original "Decongestion Algorithm" — see
// src/algorithms/demandAnalysis.js for why and how it was adapted).
// Computes each route's average seat-fill rate across its completed trips
// and classifies it as over-capacity, under-utilized, or balanced.
async function getDemandAnalysis(req, res, next) {
  try {
    const { classifyRouteDemand } = require('../algorithms/demandAnalysis');
    const { getNumberSetting } = require('../lib/settings');

    const stats = await pool.query(
      `SELECT r.route_id, r.route_name,
              COUNT(t.trip_id) AS trip_count,
              COALESCE(AVG(
                (SELECT COUNT(*) FROM bookings b WHERE b.trip_id = t.trip_id AND b.booking_status != 'cancelled')::numeric
                / NULLIF(v.capacity, 0)
              ), 0) AS avg_fill_rate
       FROM routes r
       JOIN trips t ON t.route_id = r.route_id AND t.trip_status = 'completed'
       JOIN vehicles v ON t.vehicle_id = v.vehicle_id
       GROUP BY r.route_id, r.route_name`
    );

    const [capacityThreshold, minTripsSample] = await Promise.all([
      getNumberSetting('decongestion_capacity_threshold', 0.85),
      getNumberSetting('decongestion_min_trips_sample', 3),
    ]);

    const classified = classifyRouteDemand(
      stats.rows.map((r) => ({ ...r, trip_count: Number(r.trip_count), avg_fill_rate: Number(r.avg_fill_rate) })),
      capacityThreshold,
      minTripsSample
    );

    res.json(classified);
  } catch (err) {
    next(err);
  }
}

// GET /api/admin/settings — every tunable Phase 10 algorithm parameter
async function getSettings(req, res, next) {
  try {
    const result = await pool.query(`SELECT setting_key, setting_value, description, updated_at FROM system_settings ORDER BY setting_key`);
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/admin/settings/:key — update one tunable parameter
async function updateSetting(req, res, next) {
  try {
    const { value } = req.body;
    if (value === undefined || value === null || value === '') {
      return res.status(400).json({ error: 'value is required.' });
    }
    const result = await pool.query(
      `UPDATE system_settings SET setting_value = $1 WHERE setting_key = $2 RETURNING *`,
      [String(value), req.params.key]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Unknown setting key.' });

    const { invalidateCache } = require('../lib/settings');
    invalidateCache(); // so the next booking/ranking/etc. picks up the change immediately, not after the 30s cache window

    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

module.exports = { getAnalytics, getActiveTrips, getDemandAnalysis, getSettings, updateSetting };
