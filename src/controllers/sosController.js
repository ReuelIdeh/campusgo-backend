const { pool } = require('../config/db');
const { sendPushNotification } = require('../lib/push');

// POST /api/sos — passenger or driver raises an emergency alert.
// `io` is injected so admins watching the dashboard get it instantly.
function createAlert(io) {
  return async (req, res, next) => {
    try {
      const { trip_id, alert_type, description } = req.body;
      if (!alert_type) return res.status(400).json({ error: 'alert_type is required.' });

      const isDriver = req.user.role === 'driver';
      const result = await pool.query(
        `INSERT INTO sos_alerts (trip_id, passenger_id, driver_id, alert_type, description)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [
          trip_id || null,
          isDriver ? null : req.user.id,
          isDriver ? req.user.id : null,
          alert_type,
          description || null,
        ]
      );

      const alert = result.rows[0];
      // Push to a room every admin dashboard client joins on connect — see sockets/socketHandler.js
      io.to('admins').emit('sos:new_alert', alert);

      res.status(201).json(alert);
    } catch (err) {
      next(err);
    }
  };
}

// GET /api/sos — admin views all alerts (optionally filter by status).
// Phase 10 Emergency Priority Algorithm: when listing OPEN alerts (the
// admin's actual triage queue), they're sorted by severity then age —
// see src/algorithms/emergencyPriority.js — instead of raw creation
// order, so the most urgent, longest-waiting alert surfaces first.
// Resolved/dismissed alerts (a historical log, not a triage queue) keep
// simple newest-first ordering, since priority no longer matters once closed.
async function listAlerts(req, res, next) {
  try {
    const { status } = req.query;
    const query = status
      ? `SELECT * FROM sos_alerts WHERE status = $1 ORDER BY created_at DESC`
      : `SELECT * FROM sos_alerts ORDER BY created_at DESC`;
    const result = await pool.query(query, status ? [status] : []);

    if (status === 'open') {
      const { sortAlertsByPriority } = require('../algorithms/emergencyPriority');
      return res.json(sortAlertsByPriority(result.rows));
    }
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/sos/:id — admin resolves or dismisses an alert.
// Phase 11: the passenger or driver who originally raised it gets a push
// notification — after raising an emergency, they're not necessarily
// staring at the app waiting; a push is how "help is confirmed" actually
// reaches them.
async function updateAlertStatus(req, res, next) {
  try {
    const { status } = req.body; // 'resolved' | 'dismissed'
    const allowed = ['resolved', 'dismissed'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${allowed.join(', ')}` });
    }
    const result = await pool.query(
      `UPDATE sos_alerts SET status = $1, resolved_at = NOW() WHERE alert_id = $2 RETURNING *`,
      [status, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Alert not found.' });
    const alert = result.rows[0];

    if (status === 'resolved') {
      if (alert.passenger_id) {
        const p = await pool.query(`SELECT push_token FROM passengers WHERE passenger_id = $1`, [alert.passenger_id]);
        await sendPushNotification(p.rows[0]?.push_token, 'Emergency alert resolved', 'Campus admins have marked your alert as resolved.', { screen: 'Home' });
      } else if (alert.driver_id) {
        const d = await pool.query(`SELECT push_token FROM drivers WHERE driver_id = $1`, [alert.driver_id]);
        await sendPushNotification(d.rows[0]?.push_token, 'Emergency alert resolved', 'Campus admins have marked your alert as resolved.', { screen: 'Home' });
      }
    }

    res.json(alert);
  } catch (err) {
    next(err);
  }
}

module.exports = { createAlert, listAlerts, updateAlertStatus };
