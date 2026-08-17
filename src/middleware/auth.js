// This file protects routes so only logged-in users can use them.
// Any route that should require login (e.g. "book a trip") passes through
// verifyToken first. It checks the JWT the app sent in the request header,
// and if it's valid, attaches the user's info to req.user for later use.

const jwt = require('jsonwebtoken');
require('dotenv').config();

function verifyToken(req, res, next) {
  const authHeader = req.headers['authorization']; // expected format: "Bearer <token>"

  if (!authHeader) {
    return res.status(401).json({ error: 'No token provided. Please log in.' });
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Malformed token.' });
  }

  jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token. Please log in again.' });
    }
    // decoded = { id, role, iat, exp } — set when the token was created at login
    req.user = decoded;
    next();
  });
}

// Use this AFTER verifyToken on routes that only certain roles should access.
// Example: requireRole('admin') on a "delete driver" route.
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to do this.' });
    }
    next();
  };
}

module.exports = { verifyToken, requireRole };
