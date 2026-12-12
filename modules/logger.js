// Logger module: one line per request, to the terminal and to logs/requests.log.
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const LOG_DIR = path.join(import.meta.dirname, '..', 'logs');
const LOG_FILE = path.join(LOG_DIR, 'requests.log');

export function logRequest(req, res) {
  const start = Date.now();

  res.on('finish', async () => {
    const duration = Date.now() - start;
    const line = `[${new Date().toISOString()}] ${req.method} ${req.url} ${res.statusCode} ${duration}ms`;
    console.log(line);
    try {
      await mkdir(LOG_DIR, { recursive: true });
      await appendFile(LOG_FILE, line + '\n', 'utf8');
    } catch (err) {
      console.error('Could not write to log file:', err.message);
    }
  });
}
