// One line per request, in the terminal and in logs/requests.log:
// [2026-12-18T10:15:02.123Z] GET /api/cars?category=suv 200 4ms id=1a2b3c4d
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const LOG_DIR = path.join(import.meta.dirname, '..', 'logs');
const LOG_FILE = path.join(LOG_DIR, 'requests.log');

export function logger(req, res, next) {
  const start = Date.now();
  res.on('finish', async () => {
    const line = `[${new Date().toISOString()}] ${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms id=${req.id}`;
    console.log(line);
    try {
      await mkdir(LOG_DIR, { recursive: true });
      await appendFile(LOG_FILE, line + '\n', 'utf8');
    } catch (err) {
      console.error('Could not write to log file:', err.message);
    }
  });
  next();
}
