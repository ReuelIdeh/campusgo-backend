const { pool } = require('../config/db');

// Wallets are created lazily — the first time a passenger touches wallet
// features, we create their row if it doesn't exist yet. This avoids
// needing a separate "create wallet" step during registration.
async function ensureWallet(passengerId, client = pool) {
  const existing = await client.query(`SELECT * FROM wallets WHERE passenger_id = $1`, [passengerId]);
  if (existing.rows.length > 0) return existing.rows[0];
  const created = await client.query(
    `INSERT INTO wallets (passenger_id, balance) VALUES ($1, 0) RETURNING *`,
    [passengerId]
  );
  return created.rows[0];
}

// GET /api/wallet/me — balance
async function getMyWallet(req, res, next) {
  try {
    const wallet = await ensureWallet(req.user.id);
    res.json(wallet);
  } catch (err) {
    next(err);
  }
}

// POST /api/wallet/topup — add funds
// In a real deployment this would sit behind a payment gateway (Paystack/Flutterwave);
// for the student-project stage, this endpoint credits the wallet directly so you
// can demo the full flow end-to-end without a live payment integration.
async function topUp(req, res, next) {
  const client = await pool.connect();
  try {
    const { amount } = req.body;
    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'amount must be a positive number.' });
    }

    await client.query('BEGIN');
    const wallet = await ensureWallet(req.user.id, client);

    await client.query(`UPDATE wallets SET balance = balance + $1 WHERE wallet_id = $2`, [amount, wallet.wallet_id]);
    const txn = await client.query(
      `INSERT INTO wallet_transactions (wallet_id, type, amount) VALUES ($1, 'topup', $2) RETURNING *`,
      [wallet.wallet_id, amount]
    );
    await client.query('COMMIT');

    res.status(201).json(txn.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
}

// GET /api/wallet/me/transactions — full ledger for the logged-in passenger
async function listMyTransactions(req, res, next) {
  try {
    const wallet = await ensureWallet(req.user.id);
    const result = await pool.query(
      `SELECT * FROM wallet_transactions WHERE wallet_id = $1 ORDER BY created_at DESC`,
      [wallet.wallet_id]
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// --- Admin-only oversight (added for Phase 9 / Admin Dashboard) ---

// GET /api/wallet/admin/search?query=  — admin searches passengers by name/email to find their wallet
async function searchWallets(req, res, next) {
  try {
    const { query } = req.query;
    const result = await pool.query(
      `SELECT p.passenger_id, p.full_name, p.email, w.wallet_id, w.balance
       FROM passengers p
       LEFT JOIN wallets w ON w.passenger_id = p.passenger_id
       WHERE ($1::text IS NULL OR p.full_name ILIKE '%' || $1 || '%' OR p.email ILIKE '%' || $1 || '%')
       ORDER BY p.full_name ASC
       LIMIT 50`,
      [query || null]
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
}

// GET /api/wallet/admin/passenger/:passengerId — full wallet + ledger for one passenger (admin)
async function getWalletForPassenger(req, res, next) {
  try {
    const wallet = await ensureWallet(req.params.passengerId);
    const txns = await pool.query(
      `SELECT * FROM wallet_transactions WHERE wallet_id = $1 ORDER BY created_at DESC`,
      [wallet.wallet_id]
    );
    res.json({ wallet, transactions: txns.rows });
  } catch (err) {
    next(err);
  }
}

// GET /api/wallet/admin/summary — system-wide wallet totals for the admin dashboard
async function getWalletSummary(req, res, next) {
  try {
    const totals = await pool.query(
      `SELECT COUNT(*) AS wallet_count, COALESCE(SUM(balance), 0) AS total_balance FROM wallets`
    );
    const recentTxns = await pool.query(
      `SELECT wt.*, p.full_name AS passenger_name
       FROM wallet_transactions wt
       JOIN wallets w ON wt.wallet_id = w.wallet_id
       JOIN passengers p ON w.passenger_id = p.passenger_id
       ORDER BY wt.created_at DESC LIMIT 20`
    );
    res.json({
      wallet_count: Number(totals.rows[0].wallet_count),
      total_balance: totals.rows[0].total_balance,
      recent_transactions: recentTxns.rows,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  ensureWallet, getMyWallet, topUp, listMyTransactions,
  searchWallets, getWalletForPassenger, getWalletSummary,
};
