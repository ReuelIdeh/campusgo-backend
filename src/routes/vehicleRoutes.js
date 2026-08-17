const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/vehicleController');

// All vehicle management is admin-only
router.get('/', verifyToken, requireRole('admin'), ctrl.listVehicles);
router.post('/', verifyToken, requireRole('admin'), ctrl.createVehicle);
router.patch('/:id', verifyToken, requireRole('admin'), ctrl.updateVehicle);

module.exports = router;
