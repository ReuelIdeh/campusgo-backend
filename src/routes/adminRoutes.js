const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/adminController');

router.get('/analytics', verifyToken, requireRole('admin'), ctrl.getAnalytics);
router.get('/trips/active', verifyToken, requireRole('admin'), ctrl.getActiveTrips);
router.get('/demand-analysis', verifyToken, requireRole('admin'), ctrl.getDemandAnalysis);
router.get('/settings', verifyToken, requireRole('admin'), ctrl.getSettings);
router.patch('/settings/:key', verifyToken, requireRole('admin'), ctrl.updateSetting);

module.exports = router;
