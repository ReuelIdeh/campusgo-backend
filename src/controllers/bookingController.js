const { pool } = require('../config/db');
const { ensureWallet } = require('./walletController');
const { getNumberSetting } = require('../lib/settings');

// Looks up current seat counts for a trip — used both to answer the
// capacity check and, after a booking/cancellation, to broadcast the
// fresh count live (Phase 10 Seat Allocation real-time enhancement).
async function getSeatSnapshot(tripId, client = pool) {
  const result = await client.query(
    `SELECT v.capacity,
            (SELECT COUNT(*) FROM bookings b WHERE b.trip_id = t.trip_id AND b.booking_status != 'cancelled') AS seats_taken
     FROM trips t JOIN vehicles v ON t.vehicle_id = v.vehicle_id
     WHERE t.trip_id = $1`,
    [tripId]
  );
  return result.rows[0] || null;
}

// POST /api/bookings — passenger books a seat on a trip
// payment_method: 'cash' (default, pay the driver directly, no DB money movement)
//              or 'wallet' (fare is deducted from the passenger's CampusGo wallet now)
//
// Phase 10 fix: fare is NEVER taken from the client. CampusGo charges a
// single flat fare regardless of distance (system_settings.flat_fare) —
// previously the client-supplied fare_amount was trusted directly, which
// meant a modified app request could book a trip for any fare it chose,
// including zero. The server now determines the fare authoritatively.
function createBooking(io) {
  return async (req, res, next) => {
    const client = await pool.connect();
    try {
      const { trip_id, pickup_stop_id, dropoff_stop_id, payment_method } = req.body;
      if (!trip_id || !pickup_stop_id || !dropoff_stop_id) {
        return res.status(400).json({ error: 'trip_id, pickup_stop_id, and dropoff_stop_id are required.' });
      }
      if (pickup_stop_id === dropoff_stop_id) {
        return res.status(400).json({ error: 'Pickup and dropoff cannot be the same stop.' });
      }
      const method = payment_method === 'wallet' ? 'wallet' : 'cash';
      const fare = await getNumberSetting('flat_fare', 150);

      await client.query('BEGIN');

      // Check the vehicle isn't already full (capacity vs. active bookings)
      const capacityCheck = await client.query(
        `SELECT v.capacity,
                (SELECT COUNT(*) FROM bookings b WHERE b.trip_id = t.trip_id AND b.booking_status != 'cancelled') AS seats_taken
         FROM trips t JOIN vehicles v ON t.vehicle_id = v.vehicle_id
         WHERE t.trip_id = $1
         FOR UPDATE OF t`,
        [trip_id]
      );
      if (capacityCheck.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Trip not found.' });
      }
      const { capacity, seats_taken } = capacityCheck.rows[0];
      if (Number(seats_taken) >= Number(capacity)) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'This trip is fully booked.' });
      }

      // If paying by wallet, check balance and deduct BEFORE the booking is
      // confirmed, all inside the same transaction — either both succeed or neither does.
      let wallet = null;
      if (method === 'wallet' && fare > 0) {
        wallet = await ensureWallet(req.user.id, client);
        if (Number(wallet.balance) < Number(fare)) {
          await client.query('ROLLBACK');
          return res.status(402).json({ error: 'Insufficient wallet balance. Please top up.' });
        }
      }

      const result = await client.query(
        `INSERT INTO bookings (trip_id, passenger_id, pickup_stop_id, dropoff_stop_id, booking_status, payment_method, fare_amount)
         VALUES ($1, $2, $3, $4, 'confirmed', $5, $6) RETURNING *`,
        [trip_id, req.user.id, pickup_stop_id, dropoff_stop_id, method, fare]
      );
      const booking = result.rows[0];

      if (method === 'wallet' && fare > 0) {
        await client.query(`UPDATE wallets SET balance = balance - $1 WHERE wallet_id = $2`, [fare, wallet.wallet_id]);
        await client.query(
          `INSERT INTO wallet_transactions (wallet_id, type, amount, related_booking_id) VALUES ($1, 'debit', $2, $3)`,
          [wallet.wallet_id, fare, booking.booking_id]
        );
      }

      await client.query('COMMIT');

      // Seat Allocation real-time enhancement: broadcast the fresh seat
      // count to everyone watching this trip, so a passenger's Trip Map
      // updates instantly instead of only on next refresh.
      const snapshot = await getSeatSnapshot(trip_id);
      if (snapshot) {
        io.to(`trip:${trip_id}`).emit('trip:seats_updated', {
          trip_id: Number(trip_id),
          seats_taken: Number(snapshot.seats_taken),
          capacity: Number(snapshot.capacity),
        });
      }

      res.status(201).json(booking);
    } catch (err) {
      await client.query('ROLLBACK');
      next(err);
    } finally {
      client.release();
    }
  };
}

// PATCH /api/bookings/:id/cancel — passenger cancels their own booking
// If it was paid by wallet, the fare is refunded automatically.
function cancelBooking(io) {
  return async (req, res, next) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `UPDATE bookings SET booking_status = 'cancelled'
         WHERE booking_id = $1 AND passenger_id = $2 AND booking_status != 'cancelled'
         RETURNING *`,
        [req.params.id, req.user.id]
      );
      if (result.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Booking not found, already cancelled, or does not belong to you.' });
      }
      const booking = result.rows[0];

      if (booking.payment_method === 'wallet' && Number(booking.fare_amount) > 0) {
        const wallet = await ensureWallet(req.user.id, client);
        await client.query(`UPDATE wallets SET balance = balance + $1 WHERE wallet_id = $2`, [
          booking.fare_amount,
          wallet.wallet_id,
        ]);
        await client.query(
          `INSERT INTO wallet_transactions (wallet_id, type, amount, related_booking_id) VALUES ($1, 'refund', $2, $3)`,
          [wallet.wallet_id, booking.fare_amount, booking.booking_id]
        );
      }

      await client.query('COMMIT');

      const snapshot = await getSeatSnapshot(booking.trip_id);
      if (snapshot) {
        io.to(`trip:${booking.trip_id}`).emit('trip:seats_updated', {
          trip_id: booking.trip_id,
          seats_taken: Number(snapshot.seats_taken),
          capacity: Number(snapshot.capacity),
        });
      }

      res.json(booking);
    } catch (err) {
      await client.query('ROLLBACK');
      next(err);
    } finally {
      client.release();
    }
  };
}

// GET /api/trips/:id/bookings — driver/admin sees who's booked on a trip
async function listBookingsForTrip(req, res, next) {
  try {
    const result = await pool.query(
      `SELECT b.booking_id, b.booking_status, p.full_name, p.phone_number,
              ps.stop_name AS pickup_stop, ds.stop_name AS dropoff_stop
       FROM bookings b
       JOIN passengers p ON b.passenger_id = p.passenger_id
       JOIN stops ps ON b.pickup_stop_id = ps.stop_id
       JOIN stops ds ON b.dropoff_stop_id = ds.stop_id
       WHERE b.trip_id = $1 AND b.booking_status != 'cancelled'`,
      [req.params.id]
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

module.exports = { createBooking, cancelBooking, listBookingsForTrip, getSeatSnapshot };
