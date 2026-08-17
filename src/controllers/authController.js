// Handles: passenger registration, passenger login, driver login, admin login.
// Drivers and admins are created BY an admin (Phase 1's recruitment flow),
// not via public self-registration — so there's no "driver register" route here.

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
require('dotenv').config();

function generateToken(id, role) {
  return jwt.sign({ id, role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN,
  });
}

// POST /api/auth/register  (passengers only)
async function registerPassenger(req, res, next) {
  try {
    const { full_name, email, phone_number, password, id_number, passenger_type, department } = req.body;

    if (!full_name || !email || !phone_number || !password || !id_number || !passenger_type) {
      return res.status(400).json({ error: 'Missing required fields.' });
    }

    const password_hash = await bcrypt.hash(password, 10);

    const result = await pool.query(
      `INSERT INTO passengers (full_name, email, phone_number, password_hash, id_number, passenger_type, department)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING passenger_id, full_name, email, passenger_type`,
      [full_name, email, phone_number, password_hash, id_number, passenger_type, department || null]
    );

    const passenger = result.rows[0];
    const token = generateToken(passenger.passenger_id, 'passenger');

    res.status(201).json({ message: 'Registration successful.', token, user: passenger });
  } catch (err) {
    next(err);
  }
}

// Shared login logic for passengers, drivers, admins — the only difference
// is which table we look the email up in.
async function loginWithTable(tableName, idColumn, role, req, res, next) {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const result = await pool.query(`SELECT * FROM ${tableName} WHERE email = $1`, [email]);
    const user = result.rows[0];

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Driver-specific rule (Phase 1 FR14): a driver's account exists in the
    // drivers table only once approved, so no extra status check needed here —
    // but we DO block suspended drivers from logging in.
    if (role === 'driver' && user.driver_status === 'suspended') {
      return res.status(403).json({ error: 'Your driver account has been suspended.' });
    }
    if ((role === 'passenger' || role === 'driver') && user.is_active === false) {
      return res.status(403).json({ error: 'This account has been deactivated.' });
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = generateToken(user[idColumn], role);
    delete user.password_hash; // never send the hash back to the client

    res.json({ message: 'Login successful.', token, user });
  } catch (err) {
    next(err);
  }
}

const loginPassenger = (req, res, next) => loginWithTable('passengers', 'passenger_id', 'passenger', req, res, next);
const loginDriver = (req, res, next) => loginWithTable('drivers', 'driver_id', 'driver', req, res, next);
const loginAdmin = (req, res, next) => loginWithTable('admins', 'admin_id', 'admin', req, res, next);

module.exports = { registerPassenger, loginPassenger, loginDriver, loginAdmin };
