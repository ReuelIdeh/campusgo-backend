const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/lostFoundController');

router.post('/', verifyToken, requireRole('passenger'), ctrl.createReport);
router.get('/me', verifyToken, requireRole('passenger'), ctrl.getMyReports);
router.get('/', verifyToken, requireRole('driver', 'admin'), ctrl.listReports);
router.patch('/:id', verifyToken, requireRole('passenger', 'driver'), ctrl.updateReportStatus);

module.exports = router;
