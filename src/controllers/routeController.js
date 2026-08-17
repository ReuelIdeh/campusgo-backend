const { pool } = require('../config/db');

// GET /api/stops — every predefined campus location (Phase 1: fixed locations only)
async function listStops(req, res, next) {
  try {
    const result = await pool.query(`SELECT * FROM stops ORDER BY stop_name`);
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// POST /api/stops — admin adds a campus location
async function createStop(req, res, next) {
  try {
    const { stop_name, latitude, longitude, description } = req.body;
    if (!stop_name || latitude === undefined || longitude === undefined) {
      return res.status(400).json({ error: 'stop_name, latitude, and longitude are required.' });
    }
    const result = await pool.query(
      `INSERT INTO stops (stop_name, latitude, longitude, description) VALUES ($1, $2, $3, $4) RETURNING *`,
      [stop_name, latitude, longitude, description || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// GET /api/routes — every route, with its ordered stops
async function listRoutes(req, res, next) {
  try {
    const routesResult = await pool.query(`SELECT * FROM routes WHERE is_active = true ORDER BY route_name`);
    const routes = routesResult.rows;

    // attach each route's stops in order
    for (const route of routes) {
      const stopsResult = await pool.query(
        `SELECT s.stop_id, s.stop_name, s.latitude, s.longitude, rs.stop_order, rs.eta_minutes
         FROM route_stops rs
         JOIN stops s ON rs.stop_id = s.stop_id
         WHERE rs.route_id = $1
         ORDER BY rs.stop_order ASC`,
        [route.route_id]
      );
      route.stops = stopsResult.rows;
    }
    res.json(routes);
  } catch (err) {
    next(err);
  }
}

// POST /api/routes — admin creates a route
async function createRoute(req, res, next) {
  try {
    const { route_name, description } = req.body;
    if (!route_name) return res.status(400).json({ error: 'route_name is required.' });
    const result = await pool.query(
      `INSERT INTO routes (route_name, description) VALUES ($1, $2) RETURNING *`,
      [route_name, description || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// POST /api/routes/:id/stops — admin attaches a stop to a route, in order
async function addStopToRoute(req, res, next) {
  try {
    const { stop_id, stop_order, eta_minutes } = req.body;
    if (!stop_id || stop_order === undefined) {
      return res.status(400).json({ error: 'stop_id and stop_order are required.' });
    }
    const result = await pool.query(
      `INSERT INTO route_stops (route_id, stop_id, stop_order, eta_minutes)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [req.params.id, stop_id, stop_order, eta_minutes || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

module.exports = { listStops, createStop, listRoutes, createRoute, addStopToRoute };
