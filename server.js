// This is the file you run to start the whole backend: `node server.js`
// It (1) starts the web server, (2) starts the real-time Socket.IO server
// on top of it, (3) wires up every route file, and (4) hands out error handling.

require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');

const errorHandler = require('./src/middleware/errorHandler');
const registerSocketHandlers = require('./src/sockets/socketHandler');

const app = express();
const server = http.createServer(app); // Express normally creates its own server implicitly;
                                        // we create it explicitly here so Socket.IO can attach to the SAME server.
const io = new Server(server, {
  cors: { origin: '*' }, // for the student-project/demo stage; tighten this before real deployment
});

app.use(cors());
app.use(express.json()); // lets Express read JSON request bodies (req.body)

// ---- Route files ----
// Most route files are plain routers. tripRoutes and sosRoutes are FUNCTIONS
// because they need the live `io` object to push real-time events — so we
// call them with io before mounting.
app.use('/api/auth', require('./src/routes/authRoutes'));
app.use('/api/passengers', require('./src/routes/passengerRoutes'));
app.use('/api/drivers', require('./src/routes/driverRoutes'));
app.use('/api/vehicles', require('./src/routes/vehicleRoutes'));
app.use('/api', require('./src/routes/routeRoutes')); // exposes /api/stops and /api/routes
app.use('/api/trips', require('./src/routes/tripRoutes')(io));
app.use('/api/bookings', require('./src/routes/bookingRoutes')(io));
app.use('/api/sos', require('./src/routes/sosRoutes')(io));
app.use('/api/ratings', require('./src/routes/ratingRoutes'));
app.use('/api/notifications', require('./src/routes/notificationRoutes'));
app.use('/api/admin', require('./src/routes/adminRoutes'));
app.use('/api/wallet', require('./src/routes/walletRoutes'));
app.use('/api/chats', require('./src/routes/chatRoutes')());
app.use('/api/lost-found', require('./src/routes/lostFoundRoutes'));
app.use('/api/favorites', require('./src/routes/favoriteRoutes'));
app.use('/api/fairplay', require('./src/routes/fairplayRoutes'));
app.use('/api/settings', require('./src/routes/settingsRoutes'));

// Simple route to confirm the server is alive (open this URL in a browser to test)
app.get('/', (req, res) => {
  res.json({ message: 'CampusGo backend is running.' });
});

// Real-time event wiring (driver location updates, SOS alerts, trip status)
registerSocketHandlers(io);

// Must be the LAST app.use() — catches errors thrown/passed by any route above
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`🚐 CampusGo backend listening on port ${PORT}`);
});
