const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/driverController');
const ratingCtrl = require('../controllers/ratingController');

router.get('/me', verifyToken, ctrl.getMyProfile);
router.patch('/me/status', verifyToken, ctrl.updateMyStatus);
router.patch('/me/push-token', verifyToken, ctrl.updateMyPushToken);
router.get('/me/trips', verifyToken, ctrl.getMyTrips);
router.get('/suggest', verifyToken, requireRole('admin'), ctrl.suggestDriversForTrip); // Phase 10 — must come before /:id routes
router.get('/:id/ratings', verifyToken, ratingCtrl.listRatingsForDriver);

// admin-only
router.post('/', verifyToken, requireRole('admin'), ctrl.createDriver);
router.get('/', verifyToken, requireRole('admin'), ctrl.listDrivers);
router.patch('/:id/status', verifyToken, requireRole('admin'), ctrl.setDriverStatus);

module.exports = router;
