// Demand Analysis Algorithm (Decongestion)
// ----------------------------------------------------------------
// Reinterpreted from the original Phase 10 "Decongestion Algorithm."
// The original spec assumed idle cabs roaming zones that could be
// reassigned in real time; CampusGo's drivers run pre-scheduled trips,
// so there's nothing to "relocate" mid-shift. What DOES carry over
// directly: identifying where scheduled capacity doesn't match real
// demand, so an admin knows where to add or cut trips going forward.
//
// Pure function: takes per-route booking-fill statistics, returns each
// route classified as OVER_CAPACITY, UNDER_UTILIZED, or BALANCED.

/**
 * @param {Array} routeStats - [{ route_id, route_name, trip_count, avg_fill_rate }]
 *   avg_fill_rate is seats_booked / capacity, averaged across that route's
 *   completed trips, as a fraction (0–1).
 * @param {number} capacityThreshold - fraction at/above which a route is over-capacity
 * @param {number} minTripsSample - minimum completed trips before a route is judged at all
 * @param {number} underUtilizedThreshold - fraction at/below which a route is under-utilized
 */
function classifyRouteDemand(routeStats, capacityThreshold = 0.85, minTripsSample = 3, underUtilizedThreshold = 0.3) {
  return routeStats.map((r) => {
    if (r.trip_count < minTripsSample) {
      return { ...r, classification: 'INSUFFICIENT_DATA', recommendation: `Needs at least ${minTripsSample} completed trips before a recommendation can be made (has ${r.trip_count}).` };
    }
    if (r.avg_fill_rate >= capacityThreshold) {
      return { ...r, classification: 'OVER_CAPACITY', recommendation: `Averaging ${Math.round(r.avg_fill_rate * 100)}% full — consider scheduling additional trips on this route.` };
    }
    if (r.avg_fill_rate <= underUtilizedThreshold) {
      return { ...r, classification: 'UNDER_UTILIZED', recommendation: `Averaging only ${Math.round(r.avg_fill_rate * 100)}% full — consider reducing trip frequency or reassigning the vehicle elsewhere.` };
    }
    return { ...r, classification: 'BALANCED', recommendation: 'Demand and scheduled capacity are reasonably matched.' };
  });
}

module.exports = { classifyRouteDemand };
