const { Pool } = require('pg');
require('dotenv').config();

// Phase 13 (Deployment): hosted Postgres providers (Neon, Render, etc.)
// give you ONE connection string and require SSL — this stays backward-
// compatible with local dev (DB_HOST etc., no DATABASE_URL) below.
const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
    })
  : new Pool({
      host: process.env.DB_HOST,
      port: process.env.DB_PORT,
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
    });

// Quick sanity check on startup — tells you immediately if your .env
// values are wrong, instead of failing silently on the first request.
pool
  .connect()
  .then((client) => {
    console.log('✅ Connected to PostgreSQL database:', process.env.DATABASE_URL ? 'neondb (via DATABASE_URL)' : process.env.DB_NAME);
    client.release();
  })
  .catch((err) => {
    console.error('❌ Could not connect to the database. Check your .env file.');
    console.error(err.message);
  });

module.exports = { pool };