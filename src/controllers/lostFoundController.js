const { pool } = require('../config/db');

// POST /api/lost-found — passenger reports an item lost on a completed trip
async function createReport(req, res, next) {
  try {
    const { trip_id, item_type, description } = req.body;
    if (!trip_id || !item_type) {
      return res.status(400).json({ error: 'trip_id and item_type are required.' });
    }
    const result = await pool.query(
      `INSERT INTO lost_found_reports (trip_id, passenger_id, item_type, description)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [trip_id, req.user.id, item_type, description || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// GET /api/lost-found/me — passenger's own reports
async function getMyReports(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT * FROM lost_found_reports WHERE passenger_id = $1 ORDER BY created_at DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// GET /api/lost-found — driver/admin view of all reports (driver sees only
// reports tied to their own trips; admin sees everything)
async function listReports(req, res, next) {
  try {
    const query =
      req.user.role === 'driver'
        ? `SELECT lf.*, t.trip_id FROM lost_found_reports lf
           JOIN trips t ON lf.trip_id = t.trip_id
           WHERE t.driver_id = $1 ORDER BY lf.created_at DESC`
        : `SELECT * FROM lost_found_reports ORDER BY created_at DESC`;
    const result = await pool.query(query, req.user.role === 'driver' ? [req.user.id] : []);
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/lost-found/:id — driver marks "returned"; passenger confirms "confirmed"
async function updateReportStatus(req, res, next) {
  try {
    const { status } = req.body; // 'returned' (driver) | 'confirmed' (passenger)
    const allowed = ['returned', 'confirmed'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${allowed.join(', ')}` });
    }

    const resolvedAt = status === 'confirmed' ? ', resolved_at = NOW()' : '';
    const result = await pool.query(
      `UPDATE lost_found_reports SET status = $1 ${resolvedAt} WHERE report_id = $2 RETURNING *`,
      [status, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Report not found.' });
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

module.exports = { createReport, getMyReports, listReports, updateReportStatus };
