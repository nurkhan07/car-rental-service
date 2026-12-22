// The browser keeps the session token in an HttpOnly cookie, so page scripts cannot read it.
import * as adminService from '../services/admin.service.js';
import { UnauthorizedError } from '../utils/errors.js';

export const COOKIE = 'admin_session';

// Runs for every request: sets req.adminToken and req.isAdmin.
export function adminSession(req, res, next) {
  const pair = (req.headers.cookie ?? '').split(';').map((p) => p.trim()).find((p) => p.startsWith(`${COOKIE}=`));
  req.adminToken = pair?.slice(COOKIE.length + 1);
  req.isAdmin = adminService.isActive(req.adminToken);
  next();
}

// Put before validation on admin-only routes: a visitor gets 401 and learns nothing else.
export function requireAdmin(req, res, next) {
  if (!req.isAdmin) return next(new UnauthorizedError('Log in as admin first'));
  res.set('Cache-Control', 'no-store'); // customer names and phones must not stay in the browser cache
  next();
}
