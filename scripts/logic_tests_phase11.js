// Genuine, executable unit tests for Phase 11's push notification logic.
// Only the pure payload-building functions are tested here — the actual
// network call to Expo's push API is deliberately NOT tested (that would
// require either hitting the real network or mocking fetch, and the
// project's testing philosophy throughout has been: test what can be
// verified deterministically, and say plainly what can't).
// Run with: node scripts/logic_tests_phase11.js (from the project root)

const assert = require('assert');
const path = require('path');
const { buildPushMessages, truncateForPush } = require(path.join(__dirname, '..', 'src', 'lib', 'push'));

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

// ---- truncateForPush ----
test('P11-01', 'Short message is returned unchanged', () => {
  assert.strictEqual(truncateForPush('Hello there'), 'Hello there');
});
test('P11-02', 'Message exactly at the limit is returned unchanged', () => {
  const exact = 'x'.repeat(80);
  assert.strictEqual(truncateForPush(exact), exact);
});
test('P11-03', 'Message over the limit is truncated with an ellipsis and stays within maxLength', () => {
  const long = 'x'.repeat(120);
  const result = truncateForPush(long);
  assert.strictEqual(result.length, 80);
  assert.ok(result.endsWith('...'));
});
test('P11-04', 'Custom maxLength is respected', () => {
  const result = truncateForPush('this is a longer message than ten chars', 10);
  assert.strictEqual(result.length, 10);
});

// ---- buildPushMessages ----
test('P11-05', 'Null and undefined tokens are filtered out, valid ones kept', () => {
  const messages = buildPushMessages([null, 'ExponentPushToken[abc]', undefined, 'ExponentPushToken[def]'], 'Title', 'Body');
  assert.strictEqual(messages.length, 2);
});
test('P11-06', 'All-null token list produces an empty message array (caller treats this as "skip")', () => {
  const messages = buildPushMessages([null, undefined], 'Title', 'Body');
  assert.strictEqual(messages.length, 0);
});
test('P11-07', 'Each built message has the correct Expo payload shape', () => {
  const messages = buildPushMessages(['tok1'], 'Trip update', 'Your trip has started.', { screen: 'TripTracking', tripId: 5 });
  assert.deepStrictEqual(messages[0], {
    to: 'tok1',
    sound: 'default',
    title: 'Trip update',
    body: 'Your trip has started.',
    data: { screen: 'TripTracking', tripId: 5 },
  });
});
test('P11-08', 'data defaults to an empty object when not provided', () => {
  const messages = buildPushMessages(['tok1'], 'Title', 'Body');
  assert.deepStrictEqual(messages[0].data, {});
});
test('P11-09', 'Batch of 3 valid tokens produces 3 independently addressed messages', () => {
  const messages = buildPushMessages(['a', 'b', 'c'], 'Title', 'Body');
  assert.strictEqual(messages.length, 3);
  assert.deepStrictEqual(messages.map((m) => m.to), ['a', 'b', 'c']);
});

console.log('\n=== CampusGo Phase 11 Push Notification Logic — Test Results ===\n');
results.forEach((r) => console.log(`${r.id} | ${r.result.padEnd(4)} | ${r.description}`));
console.log(`\nTOTAL: ${passed + failed}  PASSED: ${passed}  FAILED: ${failed}  PASS RATE: ${((passed / (passed + failed)) * 100).toFixed(1)}%`);
