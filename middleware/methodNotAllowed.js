// Put at the end of router.route(...): any method not handled above it gets 405 with an Allow header.
import { MethodNotAllowedError } from '../utils/errors.js';

export function methodNotAllowed(allowed) {
  return (req, res, next) => next(new MethodNotAllowedError(req.method, req.originalUrl.split('?')[0], allowed));
}
