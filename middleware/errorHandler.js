// Centralized error handler: every error ends here and gets one JSON shape:
// { "error": "Not Found", "message": "Car with ID 42 does not exist", "requestId": "1a2b3c4d" }
// Validation errors also carry "details": [{ "field", "message" }].
import { AppError } from '../utils/errors.js';

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  // Problems found by express.json(): broken JSON or a body that is too big
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Bad Request', message: 'Request body is not valid JSON', requestId: req.id });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Payload Too Large', message: 'Request body is too large', requestId: req.id });
  }

  if (err instanceof AppError) {
    if (err.allowed) res.set('Allow', err.allowed);
    const body = { error: err.error, message: err.message, requestId: req.id };
    if (err.details) body.details = err.details;
    return res.status(err.status).json(body);
  }

  // Anything else is unexpected (for example a corrupted data file): details only in the terminal.
  console.error(`Unexpected error (request ${req.id}):`, err);
  res.status(500).json({ error: 'Internal Server Error', message: 'Something went wrong on the server', requestId: req.id });
}
