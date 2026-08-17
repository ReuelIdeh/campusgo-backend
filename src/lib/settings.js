// Small helper every algorithm uses to read its tunable parameters from
// the system_settings table, instead of hardcoding numbers into logic.
// Values are cached in-process for a short time so a hot path (like
// fare lookup on every booking) doesn't hit the database on every call.

const { pool } = require('../config/db');

let cache = null;
let cacheTime = 0;
const CACHE_TTL_MS = 30_000; // 30 seconds — long enough to matter, short enough that an admin's settings change takes effect quickly

async function getAllSettings() {
  const now = Date.now();
  if (cache && now - cacheTime < CACHE_TTL_MS) return cache;

  const result = await pool.query(`SELECT setting_key, setting_value FROM system_settings`);
  cache = {};
  for (const row of result.rows) {
    cache[row.setting_key] = row.setting_value;
  }
  cacheTime = now;
  return cache;
}

async function getSetting(key, fallback = null) {
  const settings = await getAllSettings();
  return key in settings ? settings[key] : fallback;
}

async function getNumberSetting(key, fallback) {
  const value = await getSetting(key, fallback);
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function invalidateCache() {
  cache = null;
}

module.exports = { getAllSettings, getSetting, getNumberSetting, invalidateCache };
