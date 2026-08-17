// A single place that catches errors from any route, so every controller
// can just do `catch (err) { next(err) }` instead of writing its own
// try/catch response formatting every time.

function errorHandler(err, req, res, next) {
  console.error(err); // shows the real error in your server terminal for debugging

  // Postgres "unique constraint violated" — e.g. duplicate email
  if (err.code === '23505') {
    return res.status(409).json({ error: 'That value already exists (must be unique).' });
  }

  // Postgres "foreign key violated" — e.g. booking a trip_id that doesn't exist
  if (err.code === '23503') {
    return res.status(400).json({ error: 'Referenced record does not exist.' });
  }

  res.status(err.status || 500).json({
    error: err.message || 'Something went wrong on the server.',
  });
}

module.exports = errorHandler;
