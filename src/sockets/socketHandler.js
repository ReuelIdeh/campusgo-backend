// This file defines what happens when an app (passenger, driver, or admin
// dashboard) opens a live Socket.IO connection to the server. Socket.IO is
// what lets the driver's location update on the passenger's map instantly,
// without the app having to keep asking the server "any updates yet?".

const { pool } = require('../config/db');
const { notifyOtherParty } = require('../controllers/chatController');

function registerSocketHandlers(io) {
  io.on('connection', (socket) => {
    console.log('🔌 Client connected:', socket.id);

    // The admin dashboard calls this once on load, so sosController can
    // later do io.to('admins').emit(...) to reach every admin instantly.
    socket.on('admin:join', () => {
      socket.join('admins');
    });

    // A passenger app calls this after booking, so it can receive
    // trip:status_changed events for that specific trip (see tripController).
    socket.on('trip:join', (tripId) => {
      socket.join(`trip:${tripId}`);
    });

    // The DRIVER app calls this repeatedly (e.g. every 3-5 seconds) while
    // a trip is in progress, sending its current GPS position.
    socket.on('driver:location_update', async ({ trip_id, latitude, longitude, heading, speed_kmh }) => {
      try {
        // 1. Save it, so there's a history / it survives a server restart
        await pool.query(
          `INSERT INTO live_locations (trip_id, latitude, longitude, heading, speed_kmh)
           VALUES ($1, $2, $3, $4, $5)`,
          [trip_id, latitude, longitude, heading || null, speed_kmh || null]
        );

        // 2. Immediately broadcast it to everyone watching this trip
        //    (passengers who booked it, admins on the heat map).
        io.to(`trip:${trip_id}`).emit('trip:location', { trip_id, latitude, longitude, heading, speed_kmh });
      } catch (err) {
        console.error('Failed to save/broadcast location update:', err.message);
      }
    });

    // A passenger or driver app calls this after opening a chat (see
    // GET /api/chats/trip/:tripId) so it receives new messages live.
    socket.on('chat:join', (chatId) => {
      socket.join(`chat:${chatId}`);
    });

    // Live chat send — the REST endpoint (POST /api/chats/:chatId/messages)
    // does the same insert as a fallback, but this is what makes messages
    // appear instantly for both sides without refreshing.
    socket.on('chat:send_message', async ({ chat_id, sender_type, sender_id, message_text }) => {
      try {
        const result = await pool.query(
          `INSERT INTO messages (chat_id, sender_type, sender_id, message_text)
           VALUES ($1, $2, $3, $4) RETURNING *`,
          [chat_id, sender_type, sender_id, message_text]
        );
        io.to(`chat:${chat_id}`).emit('chat:new_message', result.rows[0]);
        // Phase 11: push notification too — the recipient may not have the
        // chat screen open (or the app open at all) to receive the socket
        // event above; this is what reaches them regardless.
        notifyOtherParty(chat_id, sender_type, message_text).catch((err) =>
          console.error('Chat push notification failed:', err.message)
        );
      } catch (err) {
        console.error('Failed to save/broadcast chat message:', err.message);
      }
    });

    socket.on('disconnect', () => {
      console.log('🔌 Client disconnected:', socket.id);
    });
  });
}

module.exports = registerSocketHandlers;
