// Driver Assignment Suggestion Algorithm
// ----------------------------------------------------------------
// Reinterpreted from the original Phase 10 "Driver Matching Algorithm."
// CampusGo has no live, on-demand matching (trips are admin-scheduled,
// not requested per-ride) — so this algorithm doesn't dispatch a driver
// automatically. Instead, it RANKS available drivers by proximity to a
// trip's starting stop, so an admin scheduling a trip sees a recommended
// order rather than an alphabetical dropdown.
//
// Ranking rule (from the original spec, adapted): closest driver first;
// when two or more drivers are within `tieBreakKm` of each other,
// break the tie by workload — fewer completed trips ranks higher,
// spreading trips more evenly across the driver pool instead of always
// picking the same nearby driver.
//
// This is a pure function: it takes plain data in and returns plain data
// out, with no database or network access, so it can be unit-tested
// directly (see tests/logic_tests_phase10.js).

const { haversineKm } = require('../lib/geo');

/**
 * @param {Array} candidates - [{ driver_id, full_name, last_lat, last_lon, completed_trip_count }]
 *   last_lat/last_lon may be null if the driver has no recent location on record.
 * @param {number} targetLat - latitude of the trip's starting stop
 * @param {number} targetLon - longitude of the trip's starting stop
 * @param {number} tieBreakKm - distance threshold within which drivers are treated as equally close
 * @returns {Array} candidates, each augmented with `distance_km` (null if unknown),
 *   sorted: drivers with a known location first (closest-with-tie-break-by-workload),
 *   then drivers with no known location (alphabetical by name), last.
 */
function rankDriversByProximity(candidates, targetLat, targetLon, tieBreakKm = 0.5) {
  const withLocation = [];
  const withoutLocation = [];

  for (const c of candidates) {
    if (c.last_lat != null && c.last_lon != null) {
      const distance_km = haversineKm(targetLat, targetLon, c.last_lat, c.last_lon);
      withLocation.push({ ...c, distance_km: Math.round(distance_km * 100) / 100 });
    } else {
      withoutLocation.push({ ...c, distance_km: null });
    }
  }

  withLocation.sort((a, b) => {
    const diff = a.distance_km - b.distance_km;
    if (Math.abs(diff) > tieBreakKm) return diff; // clearly closer wins outright
    // Within the tie-break band — fewer completed trips ranks first
    return a.completed_trip_count - b.completed_trip_count;
  });

  withoutLocation.sort((a, b) => a.full_name.localeCompare(b.full_name));

  return [...withLocation, ...withoutLocation];
}

module.exports = { rankDriversByProximity };
