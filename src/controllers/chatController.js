const { pool } = require('../config/db');
const { sendPushNotification, truncateForPush } = require('../lib/push');

// Shared by both the REST send-message endpoint below and the live
// Socket.IO path (src/sockets/socketHandler.js) — notifies whichever
// party did NOT send the message. Kept in one place so the two delivery
// paths can't drift into inconsistent behavior.
//
// The push `data` payload intentionally sends trip_id (and passenger_id
// for the driver-facing case), NOT chat_id — both apps' ChatScreen re-opens
// a chat via openChat(tripId[, passengerId]), matching how the app already
// navigates into a chat from Trip Tracking / Trip Details. Sending chat_id
// here would silently break the tap-to-open flow, since neither screen
// reads a chatId param.
async function notifyOtherParty(chatId, senderType, messageText) {
  const chat = await pool.query(
    `SELECT c.passenger_id, c.driver_id, c.trip_id, p.full_name AS passenger_name
     FROM chats c JOIN passengers p ON c.passenger_id = p.passenger_id
     WHERE c.chat_id = $1`,
    [chatId]
  );
  if (chat.rows.length === 0) return;
  const { passenger_id, driver_id, trip_id, passenger_name } = chat.rows[0];

  const preview = truncateForPush(messageText);

  if (senderType === 'passenger') {
    const d = await pool.query(`SELECT push_token FROM drivers WHERE driver_id = $1`, [driver_id]);
    await sendPushNotification(d.rows[0]?.push_token, 'New message', preview, {
      screen: 'Chat',
      tripId: trip_id,
      passengerId: passenger_id,
      passengerName: passenger_name,
    });
  } else {
    const p = await pool.query(`SELECT push_token FROM passengers WHERE passenger_id = $1`, [passenger_id]);
    await sendPushNotification(p.rows[0]?.push_token, 'New message from your driver', preview, {
      screen: 'Chat',
      tripId: trip_id,
    });
  }
}

// Finds the chat thread for (trip, passenger), creating it the first time
// either side opens it. A chat only makes sense once the passenger has a
// confirmed booking on that trip with that driver.
async function getOrCreateChat(tripId, passengerId) {
  const existing = await pool.query(`SELECT * FROM chats WHERE trip_id = $1 AND passenger_id = $2`, [
    tripId,
    passengerId,
  ]);
  if (existing.rows.length > 0) return existing.rows[0];

  const tripResult = await pool.query(`SELECT driver_id FROM trips WHERE trip_id = $1`, [tripId]);
  if (tripResult.rows.length === 0) throw Object.assign(new Error('Trip not found.'), { status: 404 });

  const created = await pool.query(
    `INSERT INTO chats (trip_id, passenger_id, driver_id) VALUES ($1, $2, $3) RETURNING *`,
    [tripId, passengerId, tripResult.rows[0].driver_id]
  );
  return created.rows[0];
}

// GET /api/chats/trip/:tripId — open (or create) the chat for a trip.
// Passenger calls this with their own id; driver calls it and we look up
// the chat by trip + the passenger id they pass in ?passenger_id=.
async function openChat(req, res, next) {
  try {
    const tripId = req.params.tripId;
    const passengerId = req.user.role === 'passenger' ? req.user.id : req.query.passenger_id;
    if (!passengerId) return res.status(400).json({ error: 'passenger_id is required.' });

    const chat = await getOrCreateChat(tripId, passengerId);

    // Simple ownership check: only the two participants can open this chat
    if (req.user.role === 'passenger' && chat.passenger_id !== req.user.id) {
      return res.status(403).json({ error: 'Not your chat.' });
    }
    if (req.user.role === 'driver' && chat.driver_id !== req.user.id) {
      return res.status(403).json({ error: 'Not your chat.' });
    }

    res.json(chat);
  } catch (err) {
    next(err);
  }
}

// GET /api/chats/:chatId/messages — full message history for a chat
async function getMessages(req, res, next) {
  try {
    const result = await pool.query(`SELECT * FROM messages WHERE chat_id = $1 ORDER BY created_at ASC`, [
      req.params.chatId,
    ]);
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// POST /api/chats/:chatId/messages — send a message (also used as a fallback
// if the app isn't connected to Socket.IO; the live version is in socketHandler.js)
async function sendMessage(req, res, next) {
  try {
    const { message_text } = req.body;
    if (!message_text) return res.status(400).json({ error: 'message_text is required.' });

    const result = await pool.query(
      `INSERT INTO messages (chat_id, sender_type, sender_id, message_text)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [req.params.chatId, req.user.role, req.user.id, message_text]
    );
    await notifyOtherParty(req.params.chatId, req.user.role, message_text);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

module.exports = { getOrCreateChat, openChat, getMessages, sendMessage, notifyOtherParty };
