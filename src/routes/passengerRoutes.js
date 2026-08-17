const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/passengerController');

router.get('/me', verifyToken, ctrl.getMyProfile);
router.put('/me', verifyToken, ctrl.updateMyProfile);
router.patch('/me/push-token', verifyToken, ctrl.updateMyPushToken);
router.get('/me/bookings', verifyToken, ctrl.getMyBookings);

// admin-only
router.get('/', verifyToken, requireRole('admin'), ctrl.listPassengers);
router.patch('/:id/status', verifyToken, requireRole('admin'), ctrl.setPassengerActiveStatus);

module.exports = router;
