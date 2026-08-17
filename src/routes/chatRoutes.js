const express = require('express');
const { verifyToken, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/chatController');

// A plain router would work here too — this file is a function only to stay
// consistent with tripRoutes.js/sosRoutes.js in case chat later needs `io`
// directly (e.g. typing indicators). server.js calls chatRoutes() to mount it.
module.exports = function () {
  const router = express.Router();

  router.get('/trip/:tripId', verifyToken, requireRole('passenger', 'driver'), ctrl.openChat);
  router.get('/:chatId/messages', verifyToken, requireRole('passenger', 'driver'), ctrl.getMessages);
  router.post('/:chatId/messages', verifyToken, requireRole('passenger', 'driver'), ctrl.sendMessage);

  return router;
};
