const { pool } = require('../config/db');

// POST /api/fairplay — admin raises a flag against a passenger or driver
// (e.g. repeated no-shows, reported misconduct) for review (FR30).
async function createFlag(req, res, next) {
  try {
    const { target_type, target_id, reason } = req.body;
    if (!target_type || !target_id || !reason) {
      return res.status(400).json({ error: 'target_type, target_id, and reason are required.' });
    }
    const result = await pool.query(
      `INSERT INTO fairplay_flags (target_type, target_id, raised_by_admin_id, reason)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [target_type, target_id, req.user.id, reason]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// GET /api/fairplay — admin reviews the flag queue (optional ?status= filter)
async function listFlags(req, res, next) {
  try {
    const { status } = req.query;
    const query = status
      ? `SELECT * FROM fairplay_flags WHERE status = $1 ORDER BY created_at DESC`
      : `SELECT * FROM fairplay_flags ORDER BY created_at DESC`;
    const result = await pool.query(query, status ? [status] : []);
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/fairplay/:id — admin marks a flag reviewed/dismissed
async function updateFlagStatus(req, res, next) {
  try {
    const { status } = req.body; // 'reviewed' | 'dismissed'
    const allowed = ['reviewed', 'dismissed'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${allowed.join(', ')}` });
    }
    const result = await pool.query(
      `UPDATE fairplay_flags SET status = $1, reviewed_at = NOW() WHERE flag_id = $2 RETURNING *`,
      [status, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Flag not found.' });
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// POST /api/fairplay/scan — FairPlay Auto-Detection Algorithm (Phase 10).
// Admin-triggered rather than a background cron job (the project has no
// job-scheduling infrastructure yet — noted as a real limitation, not
// hidden). Scans for the two abuse patterns CampusGo's schema can
// actually support today (see src/algorithms/fairplayDetection.js for
// why only these two, not the full original spec's list) and auto-raises
// a flag for anything newly detected that doesn't already have an open
// flag for the same target — so re-running the scan is safe and won't
// create duplicates.
async function runAutoScan(req, res, next) {
  try {
    const { detectPassengerViolations, detectDriverViolations } = require('../algorithms/fairplayDetection');
    const { getNumberSetting } = require('../lib/settings');

    const [noShowThreshold, lookbackDays, minDriverRating] = await Promise.all([
      getNumberSetting('fairplay_no_show_threshold', 3),
      getNumberSetting('fairplay_lookback_days', 30),
      getNumberSetting('fairplay_min_driver_rating', 2.5),
    ]);

    const passengerStats = await pool.query(
      `SELECT p.passenger_id, p.full_name,
              COUNT(*) FILTER (WHERE b.booking_status IN ('no_show', 'cancelled')) AS no_show_or_cancelled_count
       FROM passengers p
       JOIN bookings b ON b.passenger_id = p.passenger_id
       WHERE b.created_at >= NOW() - ($1 || ' days')::interval
       GROUP BY p.passenger_id, p.full_name`,
      [lookbackDays]
    );

    const driverStats = await pool.query(
      `SELECT d.driver_id, d.full_name, d.rating_average,
              (SELECT COUNT(*) FROM ratings r WHERE r.driver_id = d.driver_id) AS rating_count
       FROM drivers d
       WHERE d.rating_average > 0`
    );

    const passengerViolations = detectPassengerViolations(
      passengerStats.rows.map((p) => ({ ...p, no_show_or_cancelled_count: Number(p.no_show_or_cancelled_count) })),
      noShowThreshold
    );
    const driverViolations = detectDriverViolations(
      driverStats.rows.map((d) => ({ ...d, rating_count: Number(d.rating_count) })),
      minDriverRating
    );
    const allViolations = [...passengerViolations, ...driverViolations];

    // Don't duplicate a flag that's already open for the same target.
    const existingOpen = await pool.query(`SELECT target_type, target_id FROM fairplay_flags WHERE status = 'open'`);
    const openKeys = new Set(existingOpen.rows.map((r) => `${r.target_type}:${r.target_id}`));

    const newlyFlagged = [];
    for (const v of allViolations) {
      const key = `${v.target_type}:${v.target_id}`;
      if (openKeys.has(key)) continue;
      const inserted = await pool.query(
        `INSERT INTO fairplay_flags (target_type, target_id, raised_by_admin_id, reason)
         VALUES ($1, $2, NULL, $3) RETURNING *`,
        [v.target_type, v.target_id, `[Auto-detected] ${v.reason}`]
      );
      newlyFlagged.push(inserted.rows[0]);
    }

    res.json({
      scanned_passengers: passengerStats.rows.length,
      scanned_drivers: driverStats.rows.length,
      violations_found: allViolations.length,
      new_flags_created: newlyFlagged.length,
      new_flags: newlyFlagged,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { createFlag, listFlags, updateFlagStatus, runAutoScan };
