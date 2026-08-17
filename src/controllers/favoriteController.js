const { pool } = require('../config/db');

// GET /api/favorites — passenger's saved quick-pick locations (FR11)
async function listMyFavorites(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT f.favorite_id, f.label, s.stop_id, s.stop_name, s.latitude, s.longitude
       FROM favorite_locations f JOIN stops s ON f.stop_id = s.stop_id
       WHERE f.passenger_id = $1 ORDER BY f.created_at DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// POST /api/favorites — save a stop as a favorite
async function addFavorite(req, res, next) {
  try {
    const { stop_id, label } = req.body;
    if (!stop_id) return res.status(400).json({ error: 'stop_id is required.' });
    const result = await pool.query(
      `INSERT INTO favorite_locations (passenger_id, stop_id, label) VALUES ($1, $2, $3) RETURNING *`,
      [req.user.id, stop_id, label || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// DELETE /api/favorites/:id — remove a favorite
async function removeFavorite(req, res, next) {
  try {
    const result = await pool.query(
      `DELETE FROM favorite_locations WHERE favorite_id = $1 AND passenger_id = $2 RETURNING favorite_id`,
      [req.params.id, req.user.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Favorite not found.' });
    res.json({ message: 'Removed.', favorite_id: result.rows[0].favorite_id });
  } catch (err) {
    next(err);
  }
}

module.exports = { listMyFavorites, addFavorite, removeFavorite };
