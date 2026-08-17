const express = require('express');
const { verifyToken, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/sosController');

module.exports = function (io) {
  const router = express.Router();

  router.post('/', verifyToken, requireRole('passenger', 'driver'), ctrl.createAlert(io));
  router.get('/', verifyToken, requireRole('admin'), ctrl.listAlerts);
  router.patch('/:id', verifyToken, requireRole('admin'), ctrl.updateAlertStatus);

  return router;
};
