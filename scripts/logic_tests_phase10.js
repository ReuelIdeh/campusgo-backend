// Genuine, executable unit tests for the Phase 10 Smart Algorithms.
// Each algorithm module is imported directly from the real backend source
// (no reimplementation, no mocking of the logic under test) — only the
// database is out of scope here, since these are pure functions by design.
// Run with: node scripts/logic_tests_phase10.js (from the project root)

const assert = require('assert');
const path = require('path');

// This file lives in campusgo-backend/scripts/ — algorithms are one level up, in src/.
const ALGO_DIR = path.join(__dirname, '..', 'src', 'algorithms');
const { haversineKm } = require(path.join(__dirname, '..', 'src', 'lib', 'geo'));
const { rankDriversByProximity } = require(path.join(ALGO_DIR, 'driverAssignment'));
const { classifyRouteDemand } = require(path.join(ALGO_DIR, 'demandAnalysis'));
const { sortAlertsByPriority } = require(path.join(ALGO_DIR, 'emergencyPriority'));
const { detectPassengerViolations, detectDriverViolations } = require(path.join(ALGO_DIR, 'fairplayDetection'));

let passed = 0, failed = 0;
const results = [];

function test(id, description, fn) {
  try {
    fn();
    passed++;
    results.push({ id, description, result: 'PASS' });
  } catch (err) {
    failed++;
    results.push({ id, description, result: 'FAIL', error: err.message });
  }
}

// ---- Haversine distance ----
test('P10-01', 'Haversine distance between identical points is ~0 km', () => {
  const d = haversineKm(7.1167, 6.2833, 7.1167, 6.2833);
  assert.ok(d < 0.001, `expected ~0, got ${d}`);
});
test('P10-02', 'Haversine distance between Lagos and Abuja is approximately 480-560 km (known real-world reference)', () => {
  // Lagos: 6.5244 N, 3.3792 E | Abuja: 9.0765 N, 7.3986 E — real, publicly known coordinates
  const d = haversineKm(6.5244, 3.3792, 9.0765, 7.3986);
  assert.ok(d > 480 && d < 560, `expected 480-560km, got ${d.toFixed(1)}km`);
});
test('P10-03', 'Haversine distance is symmetric (A→B equals B→A)', () => {
  const d1 = haversineKm(7.10, 6.28, 7.12, 6.30);
  const d2 = haversineKm(7.12, 6.30, 7.10, 6.28);
  assert.strictEqual(d1, d2);
});

// ---- Driver Assignment Suggestion ----
test('P10-04', 'Closest driver (clearly outside tie-break band) ranks first', () => {
  const candidates = [
    { driver_id: 1, full_name: 'Far Driver', last_lat: 7.20, last_lon: 6.40, completed_trip_count: 0 },
    { driver_id: 2, full_name: 'Near Driver', last_lat: 7.1170, last_lon: 6.2836, completed_trip_count: 50 },
  ];
  const ranked = rankDriversByProximity(candidates, 7.1167, 6.2833, 0.5);
  assert.strictEqual(ranked[0].driver_id, 2, 'the physically closer driver should rank first despite higher workload');
});
test('P10-05', 'Within tie-break distance, fewer completed trips ranks first', () => {
  const candidates = [
    { driver_id: 1, full_name: 'Busy Driver', last_lat: 7.1168, last_lon: 6.2834, completed_trip_count: 40 },
    { driver_id: 2, full_name: 'Idle Driver', last_lat: 7.1169, last_lon: 6.2835, completed_trip_count: 2 },
  ];
  // Both drivers are within ~20m of each other and of the target — well inside a 0.5km tie-break band
  const ranked = rankDriversByProximity(candidates, 7.1167, 6.2833, 0.5);
  assert.strictEqual(ranked[0].driver_id, 2, 'the less-busy driver should win the tie-break');
});
test('P10-06', 'Drivers with no known location are ranked after all located drivers, alphabetically', () => {
  const candidates = [
    { driver_id: 1, full_name: 'Zack', last_lat: null, last_lon: null, completed_trip_count: 0 },
    { driver_id: 2, full_name: 'Amina', last_lat: null, last_lon: null, completed_trip_count: 0 },
    { driver_id: 3, full_name: 'Located Driver', last_lat: 7.1167, last_lon: 6.2833, completed_trip_count: 10 },
  ];
  const ranked = rankDriversByProximity(candidates, 7.1167, 6.2833, 0.5);
  assert.strictEqual(ranked[0].driver_id, 3);
  assert.strictEqual(ranked[1].full_name, 'Amina');
  assert.strictEqual(ranked[2].full_name, 'Zack');
});

// ---- Demand Analysis ----
test('P10-07', 'Route averaging 90% fill with enough trips is classified OVER_CAPACITY', () => {
  const result = classifyRouteDemand([{ route_id: 1, route_name: 'Main Loop', trip_count: 10, avg_fill_rate: 0.90 }], 0.85, 3, 0.3);
  assert.strictEqual(result[0].classification, 'OVER_CAPACITY');
});
test('P10-08', 'Route averaging 15% fill with enough trips is classified UNDER_UTILIZED', () => {
  const result = classifyRouteDemand([{ route_id: 2, route_name: 'Quiet Route', trip_count: 8, avg_fill_rate: 0.15 }], 0.85, 3, 0.3);
  assert.strictEqual(result[0].classification, 'UNDER_UTILIZED');
});
test('P10-09', 'Route averaging 50% fill is classified BALANCED', () => {
  const result = classifyRouteDemand([{ route_id: 3, route_name: 'Steady Route', trip_count: 6, avg_fill_rate: 0.50 }], 0.85, 3, 0.3);
  assert.strictEqual(result[0].classification, 'BALANCED');
});
test('P10-10', 'Route with too few completed trips is classified INSUFFICIENT_DATA regardless of fill rate', () => {
  const result = classifyRouteDemand([{ route_id: 4, route_name: 'New Route', trip_count: 1, avg_fill_rate: 0.99 }], 0.85, 3, 0.3);
  assert.strictEqual(result[0].classification, 'INSUFFICIENT_DATA');
});

// ---- Emergency Priority ----
test('P10-11', 'Emergency alert type ranks before harassment, breakdown, and other', () => {
  const alerts = [
    { alert_id: 1, alert_type: 'other', created_at: '2026-01-01T10:00:00Z' },
    { alert_id: 2, alert_type: 'emergency', created_at: '2026-01-01T10:05:00Z' },
    { alert_id: 3, alert_type: 'breakdown', created_at: '2026-01-01T09:00:00Z' },
  ];
  const sorted = sortAlertsByPriority(alerts);
  assert.strictEqual(sorted[0].alert_id, 2, 'emergency should be first despite being raised most recently');
});
test('P10-12', 'Within the same severity, older alert ranks before newer one', () => {
  const alerts = [
    { alert_id: 1, alert_type: 'harassment', created_at: '2026-01-01T10:05:00Z' },
    { alert_id: 2, alert_type: 'harassment', created_at: '2026-01-01T10:00:00Z' },
  ];
  const sorted = sortAlertsByPriority(alerts);
  assert.strictEqual(sorted[0].alert_id, 2, 'the alert raised 5 minutes earlier should come first');
});
test('P10-13', 'sortAlertsByPriority does not mutate the original array', () => {
  const original = [{ alert_id: 1, alert_type: 'other', created_at: '2026-01-01T10:00:00Z' }];
  const originalCopy = JSON.stringify(original);
  sortAlertsByPriority(original);
  assert.strictEqual(JSON.stringify(original), originalCopy);
});

// ---- FairPlay Auto-Detection ----
test('P10-14', 'Passenger at exactly the no-show threshold is flagged', () => {
  const violations = detectPassengerViolations([{ passenger_id: 1, full_name: 'Test Passenger', no_show_or_cancelled_count: 3 }], 3);
  assert.strictEqual(violations.length, 1);
});
test('P10-15', 'Passenger one below the no-show threshold is NOT flagged', () => {
  const violations = detectPassengerViolations([{ passenger_id: 1, full_name: 'Test Passenger', no_show_or_cancelled_count: 2 }], 3);
  assert.strictEqual(violations.length, 0);
});
test('P10-16', 'Driver at/below rating floor WITH enough ratings is flagged', () => {
  const violations = detectDriverViolations([{ driver_id: 1, full_name: 'Test Driver', rating_average: 2.0, rating_count: 5 }], 2.5, 3);
  assert.strictEqual(violations.length, 1);
});
test('P10-17', 'Driver below rating floor but with too FEW ratings is NOT flagged (avoids punishing one bad rating)', () => {
  const violations = detectDriverViolations([{ driver_id: 1, full_name: 'New Driver', rating_average: 1.0, rating_count: 1 }], 2.5, 3);
  assert.strictEqual(violations.length, 0);
});
test('P10-18', 'Driver above the rating floor is NOT flagged regardless of rating count', () => {
  const violations = detectDriverViolations([{ driver_id: 1, full_name: 'Good Driver', rating_average: 4.2, rating_count: 20 }], 2.5, 3);
  assert.strictEqual(violations.length, 0);
});

console.log('\n=== CampusGo Phase 10 Smart Algorithms — Test Results ===\n');
results.forEach((r) => console.log(`${r.id} | ${r.result.padEnd(4)} | ${r.description}`));
console.log(`\nTOTAL: ${passed + failed}  PASSED: ${passed}  FAILED: ${failed}  PASS RATE: ${((passed / (passed + failed)) * 100).toFixed(1)}%`);
