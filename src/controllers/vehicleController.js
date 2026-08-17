const { pool } = require('../config/db');

// GET /api/vehicles
async function listVehicles(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT v.*, d.full_name AS assigned_driver_name
       FROM vehicles v
       LEFT JOIN drivers d ON v.assigned_driver_id = d.driver_id
       ORDER BY v.created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// POST /api/vehicles — admin adds a vehicle to the fleet
async function createVehicle(req, res, next) {
  try {
    const { plate_number, vehicle_type, capacity, model, year, assigned_driver_id } = req.body;
    if (!plate_number || !vehicle_type || !capacity) {
      return res.status(400).json({ error: 'plate_number, vehicle_type, and capacity are required.' });
    }
    const result = await pool.query(
      `INSERT INTO vehicles (plate_number, vehicle_type, capacity, model, year, assigned_driver_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [plate_number, vehicle_type, capacity, model || null, year || null, assigned_driver_id || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/vehicles/:id — update status or reassign driver
async function updateVehicle(req, res, next) {
  try {
    const { status, assigned_driver_id } = req.body;
    const result = await pool.query(
      `UPDATE vehicles
       SET status = COALESCE($1, status),
           assigned_driver_id = COALESCE($2, assigned_driver_id)
       WHERE vehicle_id = $3 RETURNING *`,
      [status, assigned_driver_id, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Vehicle not found.' });
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

module.exports = { listVehicles, createVehicle, updateVehicle };
