const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/routeController');

// Anyone logged in can browse stops/routes (needed to book a ride)
router.get('/stops', verifyToken, ctrl.listStops);
router.get('/routes', verifyToken, ctrl.listRoutes);

// admin-only management
router.post('/stops', verifyToken, requireRole('admin'), ctrl.createStop);
router.post('/routes', verifyToken, requireRole('admin'), ctrl.createRoute);
router.post('/routes/:id/stops', verifyToken, requireRole('admin'), ctrl.addStopToRoute);

module.exports = router;
