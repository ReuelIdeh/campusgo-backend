const { pool } = require('../config/db');

// GET /api/notifications — the logged-in user's own notifications
// (works for passengers, drivers, and admins — recipient_type comes from their role)
async function getMyNotifications(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT * FROM notifications WHERE recipient_type = $1 AND recipient_id = $2 ORDER BY created_at DESC`,
      [req.user.role, req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/notifications/:id/read — mark one notification as read
async function markAsRead(req, res, next) {
  try {
    const result = await pool.query(
      `UPDATE notifications SET is_read = true
       WHERE notification_id = $1 AND recipient_type = $2 AND recipient_id = $3
       RETURNING *`,
      [req.params.id, req.user.role, req.user.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Notification not found.' });
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

module.exports = { getMyNotifications, markAsRead };
