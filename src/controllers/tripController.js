const { pool } = require('../config/db');
const { sendPushNotificationBatch } = require('../lib/push');

// GET /api/trips — upcoming/active trips (passengers browse these to book)
async function listTrips(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT t.trip_id, t.trip_status, t.scheduled_departure, t.scheduled_arrival,
              r.route_name, v.plate_number, v.capacity,
              d.full_name AS driver_name,
              (SELECT COUNT(*) FROM bookings b WHERE b.trip_id = t.trip_id AND b.booking_status != 'cancelled') AS seats_booked
       FROM trips t
       JOIN routes r ON t.route_id = r.route_id
       JOIN vehicles v ON t.vehicle_id = v.vehicle_id
       JOIN drivers d ON t.driver_id = d.driver_id
       WHERE t.trip_status IN ('scheduled', 'in_progress')
       ORDER BY t.scheduled_departure ASC`
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// GET /api/trips/:id
async function getTrip(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT t.*, r.route_name, v.plate_number, d.full_name AS driver_name
       FROM trips t
       JOIN routes r ON t.route_id = r.route_id
       JOIN vehicles v ON t.vehicle_id = v.vehicle_id
       JOIN drivers d ON t.driver_id = d.driver_id
       WHERE t.trip_id = $1`,
      [req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Trip not found.' });
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// POST /api/trips — admin schedules a trip (assigns route + vehicle + driver + time)
async function createTrip(req, res, next) {
  try {
    const { route_id, vehicle_id, driver_id, scheduled_departure, scheduled_arrival } = req.body;
    if (!route_id || !vehicle_id || !driver_id || !scheduled_departure) {
      return res.status(400).json({ error: 'route_id, vehicle_id, driver_id, and scheduled_departure are required.' });
    }
    const result = await pool.query(
      `INSERT INTO trips (route_id, vehicle_id, driver_id, scheduled_departure, scheduled_arrival)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [route_id, vehicle_id, driver_id, scheduled_departure, scheduled_arrival || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
}

// PATCH /api/trips/:id/status — driver starts/ends a trip; admin can cancel one.
// `io` (Socket.IO server) is injected from server.js so this controller can
// push a real-time update to every passenger booked on the trip.
function updateTripStatus(io) {
  return async (req, res, next) => {
    try {
      const { trip_status } = req.body; // 'in_progress' | 'completed' | 'cancelled'
      const allowed = ['in_progress', 'completed', 'cancelled'];
      if (!allowed.includes(trip_status)) {
        return res.status(400).json({ error: `trip_status must be one of: ${allowed.join(', ')}` });
      }

      const timestampColumn = trip_status === 'in_progress' ? 'actual_departure' : trip_status === 'completed' ? 'actual_arrival' : null;
      const query = timestampColumn
        ? `UPDATE trips SET trip_status = $1, ${timestampColumn} = NOW() WHERE trip_id = $2 RETURNING *`
        : `UPDATE trips SET trip_status = $1 WHERE trip_id = $2 RETURNING *`;

      const result = await pool.query(query, [trip_status, req.params.id]);
      if (result.rows.length === 0) return res.status(404).json({ error: 'Trip not found.' });
      const trip = result.rows[0];

      // Notify every passenger booked on this trip in real time (Socket.IO room "trip:<id>")
      io.to(`trip:${trip.trip_id}`).emit('trip:status_changed', {
        trip_id: trip.trip_id,
        trip_status: trip.trip_status,
      });

      // Also store a durable notification row for each booked passenger,
      // so they still see it later even if they weren't connected live —
      // and (Phase 11) send a push notification too, which is the only
      // one of these three channels that reaches a passenger whose app
      // is fully closed, not just backgrounded.
      const bookings = await pool.query(
        `SELECT b.passenger_id, p.push_token
         FROM bookings b JOIN passengers p ON b.passenger_id = p.passenger_id
         WHERE b.trip_id = $1 AND b.booking_status != 'cancelled'`,
        [trip.trip_id]
      );
      const STATUS_LABEL = { in_progress: 'has started', completed: 'has completed', cancelled: 'has been cancelled' };
      for (const b of bookings.rows) {
        await pool.query(
          `INSERT INTO notifications (recipient_type, recipient_id, title, message, notification_type)
           VALUES ('passenger', $1, 'Trip update', $2, 'trip_update')`,
          [b.passenger_id, `Your trip status is now: ${trip.trip_status}`]
        );
      }
      await sendPushNotificationBatch(
        bookings.rows.map((b) => b.push_token),
        'Trip update',
        `Your trip ${STATUS_LABEL[trip.trip_status] || `is now ${trip.trip_status}`}.`,
        { screen: 'TripTracking', tripId: trip.trip_id }
      );

      res.json(trip);
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { listTrips, getTrip, createTrip, updateTripStatus };
