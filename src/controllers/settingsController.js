const { getNumberSetting } = require('../lib/settings');

// GET /api/settings/fare — any logged-in role can read the current flat
// fare, so the Passenger app can display it before a booking is confirmed.
// This is read-only and does not expose the other, admin-only tunable
// parameters (tie-break distance, FairPlay thresholds, etc.).
async function getFare(req, res, next) {
  try {
    const flat_fare = await getNumberSetting('flat_fare', 150);
    res.json({ flat_fare });
  } catch (err) {
    next(err);
  }
}

module.exports = { getFare };
