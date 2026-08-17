const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const ctrl = require('../controllers/settingsController');

router.get('/fare', verifyToken, ctrl.getFare);

module.exports = router;
