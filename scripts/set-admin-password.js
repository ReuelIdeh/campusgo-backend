// One-time helper: your database schema seeds a "System Super Admin" row
// with a placeholder password_hash (REPLACE_WITH_REAL_HASH) — that's not a
// real password, so you can't actually log in with it as-is. Run this once
// to set a real password you choose. Safe to run again later too (e.g. if
// you forget the password) — it always overwrites with whatever you pass in.
//
// Usage:
//   node scripts/set-admin-password.js "superadmin@campusgo.edu.ng" "YourNewPassword123"
//
// If you omit the arguments, it falls back to the seeded email and a
// default password (change it immediately after logging in).

require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool } = require('../src/config/db');

async function run() {
  const email = process.argv[2] || 'superadmin@campusgo.edu.ng';
  const password = process.argv[3] || 'ChangeMe123!';

  const password_hash = await bcrypt.hash(password, 10);

  const result = await pool.query(
    `UPDATE admins SET password_hash = $1 WHERE email = $2 RETURNING admin_id, email, role`,
    [password_hash, email]
  );

  if (result.rows.length === 0) {
    console.log(`⚠️  No admin found with email "${email}". Did you run campusgo_schema.sql yet?`);
  } else {
    console.log(`✅ Password set for ${result.rows[0].email} (role: ${result.rows[0].role}).`);
    console.log(`   You can now log in with:`);
    console.log(`   POST /api/auth/login/admin  { "email": "${email}", "password": "${password}" }`);
  }

  await pool.end();
}

run().catch((err) => {
  console.error('❌ Failed to set admin password:', err.message);
  process.exit(1);
});
