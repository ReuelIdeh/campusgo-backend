const express = require('express');
const { verifyToken, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/tripController');
const bookingCtrl = require('../controllers/bookingController');

// This route file is a function (not a plain router) because updateTripStatus
// needs access to the live Socket.IO server, which only exists once server.js
// has started. server.js calls tripRoutes(io) and mounts the result.
module.exports = function (io) {
  const router = express.Router();

  router.get('/', verifyToken, ctrl.listTrips);
  router.get('/:id', verifyToken, ctrl.getTrip);
  router.get('/:id/bookings', verifyToken, bookingCtrl.listBookingsForTrip);

  router.post('/', verifyToken, requireRole('admin'), ctrl.createTrip);
  router.patch('/:id/status', verifyToken, requireRole('driver', 'admin'), ctrl.updateTripStatus(io));

  return router;
};
