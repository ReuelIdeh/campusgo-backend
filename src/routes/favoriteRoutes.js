const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/favoriteController');

router.get('/', verifyToken, requireRole('passenger'), ctrl.listMyFavorites);
router.post('/', verifyToken, requireRole('passenger'), ctrl.addFavorite);
router.delete('/:id', verifyToken, requireRole('passenger'), ctrl.removeFavorite);

module.exports = router;
