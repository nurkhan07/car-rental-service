// Gives every request a short id. It is sent back in the X-Request-Id header and in error bodies,
// and printed in the log, so one failed request can be found in the terminal.
import { randomUUID } from 'node:crypto';

export function requestId(req, res, next) {
  req.id = randomUUID().slice(0, 8);
  res.set('X-Request-Id', req.id);
  next();
}
