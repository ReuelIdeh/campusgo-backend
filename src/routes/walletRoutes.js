const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/walletController');

router.get('/me', verifyToken, requireRole('passenger'), ctrl.getMyWallet);
router.post('/topup', verifyToken, requireRole('passenger'), ctrl.topUp);
router.get('/me/transactions', verifyToken, requireRole('passenger'), ctrl.listMyTransactions);

// admin-only oversight (Phase 9 / Admin Dashboard)
router.get('/admin/search', verifyToken, requireRole('admin'), ctrl.searchWallets);
router.get('/admin/summary', verifyToken, requireRole('admin'), ctrl.getWalletSummary);
router.get('/admin/passenger/:passengerId', verifyToken, requireRole('admin'), ctrl.getWalletForPassenger);

module.exports = router;
