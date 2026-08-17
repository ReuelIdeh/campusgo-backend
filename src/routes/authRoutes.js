const express = require('express');
const router = express.Router();
const { registerPassenger, loginPassenger, loginDriver, loginAdmin } = require('../controllers/authController');

router.post('/register', registerPassenger);      // POST /api/auth/register
router.post('/login/passenger', loginPassenger);   // POST /api/auth/login/passenger
router.post('/login/driver', loginDriver);         // POST /api/auth/login/driver
router.post('/login/admin', loginAdmin);           // POST /api/auth/login/admin

module.exports = router;
