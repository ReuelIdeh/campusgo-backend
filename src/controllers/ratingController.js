const { pool } = require('../config/db');

// POST /api/ratings — passenger rates a driver after a completed trip
async function createRating(req, res, next) {
  try {
    const { trip_id, driver_id, rating_value, comment } = req.body;
    if (!trip_id || !driver_id || !rating_value) {
      return res.status(400).json({ error: 'trip_id, driver_id, and rating_value are required.' });
    }
    if (rating_value < 1 || rating_value > 5) {
      return res.status(400).json({ error: 'rating_value must be between 1 and 5.' });
    }

    const result = await pool.query(
      `INSERT INTO ratings (trip_id, passenger_id, driver_id, rating_value, comment)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [trip_id, req.user.id, driver_id, rating_value, comment || null]
    );

    // Recalculate the driver's rolling average rating (FR29)
    const avgResult = await pool.query(
      `SELECT ROUND(AVG(rating_value)::numeric, 1) AS avg FROM ratings WHERE driver_id = $1`,
      [driver_id]
    );
    await pool.query(`UPDATE drivers SET rating_average = $1 WHERE driver_id = $2`, [
      avgResult.rows[0].avg,
      driver_id,
    ]);

    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// GET /api/drivers/:id/ratings — all ratings for one driver
async function listRatingsForDriver(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT r.rating_value, r.comment, r.created_at, p.full_name AS passenger_name
       FROM ratings r JOIN passengers p ON r.passenger_id = p.passenger_id
       WHERE r.driver_id = $1 ORDER BY r.created_at DESC`,
      [req.params.id]
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

module.exports = { createRating, listRatingsForDriver };
