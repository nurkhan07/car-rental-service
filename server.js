import http from 'node:http';
import { handleRequest } from './modules/router.js';
import { logRequest } from './modules/logger.js';

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  logRequest(req, res);
  handleRequest(req, res);
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
