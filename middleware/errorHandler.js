// Centralized error handler: every error ends here and gets one JSON shape:
// { "error": "Not Found", "message": "Car with ID 42 does not exist", "requestId": "1a2b3c4d" }
// Validation errors also carry "details": [{ "field", "message" }].
import { AppError } from '../utils/errors.js';

// PostgreSQL error code -> answer. The constraint name says which rule of the table was broken.
const DATABASE_ERRORS = {
  23505: { status: 409, error: 'Conflict', messages: {
    cars_plate_key: ['plate', 'A car with this number plate already exists'],
    rentals_one_active_per_car: ['carId', 'This car is already rented'],
  }, other: 'This value already exists' },
  23503: { status: 400, error: 'Bad Request', messages: {
    cars_category_id_fkey: ['categoryId', 'Selected category does not exist'],
  }, other: 'The selected record does not exist' },
};

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  // Problems found by express.json(): broken JSON or a body that is too big
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Bad Request', message: 'Request body is not valid JSON', requestId: req.id });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Payload Too Large', message: 'Request body is too large', requestId: req.id });
  }

  const known = DATABASE_ERRORS[err.code];
  if (known) {
    console.error(`Database error ${err.code} (request ${req.id}): ${err.message}. ${err.detail ?? ''}`);
    const [field, message] = known.messages[err.constraint] ?? [null, known.other];
    return res.status(known.status).json({
      error: known.error, message, requestId: req.id, ...(field ? { details: [{ field, message }] } : {}),
    });
  }

  if (err instanceof AppError) {
    if (err.cause) console.error(`${err.error} (request ${req.id}):`, err.cause);
    if (err.allowed) res.set('Allow', err.allowed);
    const body = { error: err.error, message: err.message, requestId: req.id };
    if (err.details) body.details = err.details;
    return res.status(err.status).json(body);
  }

  // Anything else is unexpected (for example the database is stopped): details only in the terminal.
  console.error(`Unexpected error (request ${req.id}):`, err);
  res.status(500).json({ error: 'Internal Server Error', message: 'Something went wrong on the server', requestId: req.id });
}
