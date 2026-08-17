const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/ratingController');

router.post('/', verifyToken, requireRole('passenger'), ctrl.createRating);

module.exports = router;
