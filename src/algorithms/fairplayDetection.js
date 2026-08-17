// FairPlay Auto-Detection Algorithm
// ----------------------------------------------------------------
// The original Phase 10 spec describes automatic detection of abuse
// patterns (frequent cancellations, fake bookings, payment avoidance,
// drivers ignoring requests). CampusGo's fairplay_flags table (added in
// the wallet/chat/lost-found migration) already supports admin-raised
// flags; this algorithm is what was missing — automatic detection that
// raises a flag for review instead of requiring an admin to notice a
// pattern manually.
//
// Two independent checks, matching what CampusGo's actual schema can
// support today (no "fake booking" or "payment avoidance" detection is
// implemented, since the system has no fraud signal for either yet —
// noted explicitly rather than fabricated):
//   1. Passengers with too many no_show / cancelled bookings in a
//      rolling window.
//   2. Drivers whose rating has fallen to or below a floor, with enough
//      ratings to be statistically meaningful (not one bad rating).

/**
 * @param {Array} passengerStats - [{ passenger_id, full_name, no_show_or_cancelled_count }]
 * @param {number} noShowThreshold
 * @returns {Array} passengers that cross the threshold, each with a reason string
 */
function detectPassengerViolations(passengerStats, noShowThreshold = 3) {
  return passengerStats
    .filter((p) => p.no_show_or_cancelled_count >= noShowThreshold)
    .map((p) => ({
      target_type: 'passenger',
      target_id: p.passenger_id,
      full_name: p.full_name,
      reason: `${p.no_show_or_cancelled_count} no-show/cancelled bookings in the review window (threshold: ${noShowThreshold}).`,
    }));
}

/**
 * @param {Array} driverStats - [{ driver_id, full_name, rating_average, rating_count }]
 * @param {number} minRating
 * @param {number} minRatingCount - don't flag a driver on too few ratings to be meaningful
 */
function detectDriverViolations(driverStats, minRating = 2.5, minRatingCount = 3) {
  return driverStats
    .filter((d) => d.rating_count >= minRatingCount && Number(d.rating_average) <= minRating)
    .map((d) => ({
      target_type: 'driver',
      target_id: d.driver_id,
      full_name: d.full_name,
      reason: `Rating average ${d.rating_average} across ${d.rating_count} ratings, at or below the review floor of ${minRating}.`,
    }));
}

module.exports = { detectPassengerViolations, detectDriverViolations };
