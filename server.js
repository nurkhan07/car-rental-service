// server.js: only starts the HTTP server. Everything else is set up in app.js.
import app from './app.js';

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});

// The server keeps running even if some promise fails outside a request
process.on('unhandledRejection', (reason) => console.error('Unhandled promise rejection:', reason));
