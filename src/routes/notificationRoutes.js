const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const ctrl = require('../controllers/notificationController');

router.get('/', verifyToken, ctrl.getMyNotifications);
router.patch('/:id/read', verifyToken, ctrl.markAsRead);

module.exports = router;
