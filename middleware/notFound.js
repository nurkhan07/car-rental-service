// Nothing matched: JSON 404 for /api addresses (the HTML page is sent by the pages controller).
import { NotFoundError } from '../utils/errors.js';

export function apiNotFound(req, res, next) {
  next(new NotFoundError(`Route ${req.method} ${req.originalUrl.split('?')[0]} does not exist`));
}
