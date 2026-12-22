// server.js: only starts the HTTP server. Everything else is set up in app.js.
import './config/env.js';
import app from './app.js';
import { currentTime } from './repositories/database.repository.js';

const PORT = process.env.PORT || 3000;

app.listen(PORT, (err) => {
  if (err) {
    console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Stop the other server or change PORT in .env` : err);
    process.exit(1);
  }
  console.log(`Server running at http://localhost:${PORT}`);
  // The server starts even without the database: pages open, the API answers 500 until PostgreSQL is back.
  currentTime()
    .then((now) => console.log(`Connected to PostgreSQL, database time: ${now.toISOString()}`))
    .catch((err) => console.error('No connection to PostgreSQL. Check that it is running and DATABASE_URL in .env:', err.message || err.code));
});

// The server keeps running even if some promise fails outside a request
process.on('unhandledRejection', (reason) => console.error('Unhandled promise rejection:', reason));
