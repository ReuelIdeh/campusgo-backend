// Push Notification utility (Phase 11) — sends a push notification to a
// single Expo push token via Expo's push API. No API key or paid account
// needed for this volume of traffic; it's a public HTTPS endpoint that
// Expo-built apps can receive notifications through automatically once
// the client has registered for a push token.
//
// Requires Node 18+ for global fetch. If your Node version is older,
// install node-fetch and replace the fetch call below.
//
// Payload-building is deliberately separated from the actual network call
// (buildPushMessages / truncateForPush are pure functions) so the logic
// that decides WHAT gets sent can be unit-tested without a network
// connection — see scripts/logic_tests_phase11.js.

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const MAX_PREVIEW_LENGTH = 80;

// Truncates a message body for a push notification preview — long chat
// messages shouldn't blow out a lock-screen notification.
function truncateForPush(text, maxLength = MAX_PREVIEW_LENGTH) {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 3) + '...';
}

// Builds the Expo push message array for a batch send, filtering out any
// null/undefined tokens (passengers/drivers who never registered one, or
// explicitly cleared it on logout). Pure — no I/O.
function buildPushMessages(tokens, title, body, data = {}) {
  return tokens
    .filter(Boolean)
    .map((to) => ({ to, sound: 'default', title, body, data }));
}

/**
 * @param {string|null} token - an Expo push token, or null/undefined to skip silently
 */
async function sendPushNotification(token, title, body, data = {}) {
  const messages = buildPushMessages([token], title, body, data);
  if (messages.length === 0) return { skipped: true, reason: 'no token on file' };

  try {
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate', 'Content-Type': 'application/json' },
      body: JSON.stringify(messages[0]),
    });
    return await response.json();
  } catch (err) {
    // Push failures should never break the request that triggered them
    // (e.g. a trip status update) — log and move on.
    console.error('Push notification failed:', err.message);
    return { error: err.message };
  }
}

/**
 * Sends the same notification to a list of tokens in one batched Expo
 * request (Expo supports up to 100 recipients per call) — used for
 * broadcast-style notifications like "trip cancelled" reaching every
 * booked passenger at once instead of one HTTP call per passenger.
 * @param {Array<string|null|undefined>} tokens
 */
async function sendPushNotificationBatch(tokens, title, body, data = {}) {
  const messages = buildPushMessages(tokens, title, body, data);
  if (messages.length === 0) return { skipped: true, reason: 'no valid tokens' };

  try {
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate', 'Content-Type': 'application/json' },
      body: JSON.stringify(messages),
    });
    return await response.json();
  } catch (err) {
    console.error('Batch push notification failed:', err.message);
    return { error: err.message };
  }
}

module.exports = { sendPushNotification, sendPushNotificationBatch, buildPushMessages, truncateForPush };
