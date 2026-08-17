const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/fairplayController');

// Admin-only end to end — this is an internal moderation queue
router.post('/', verifyToken, requireRole('admin'), ctrl.createFlag);
router.get('/', verifyToken, requireRole('admin'), ctrl.listFlags);
router.patch('/:id', verifyToken, requireRole('admin'), ctrl.updateFlagStatus);
router.post('/scan', verifyToken, requireRole('admin'), ctrl.runAutoScan); // Phase 10

module.exports = router;
