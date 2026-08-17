const express = require('express');
const { verifyToken, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/bookingController');

// Now a function (like tripRoutes.js/sosRoutes.js) because booking/cancelling
// needs `io` to broadcast a live seat-count update (Phase 10 Seat Allocation
// enhancement) — see trip:seats_updated below.
module.exports = function (io) {
  const router = express.Router();

  router.post('/', verifyToken, requireRole('passenger'), ctrl.createBooking(io));
  router.patch('/:id/cancel', verifyToken, requireRole('passenger'), ctrl.cancelBooking(io));

  return router;
};
