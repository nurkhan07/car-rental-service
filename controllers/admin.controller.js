import * as adminService from '../services/admin.service.js';
import { COOKIE } from '../middleware/adminSession.js';

const cookieOptions = { httpOnly: true, sameSite: 'strict', path: '/' };

export function login(req, res) {
  const token = adminService.login(req.body?.code, req.ip);
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: adminService.SESSION_MS });
  res.json({ admin: true });
}

export function logout(req, res) {
  adminService.logout(req.adminToken);
  res.clearCookie(COOKIE, cookieOptions);
  res.status(204).end();
}

export function session(req, res) {
  res.set('Cache-Control', 'no-store').json({ admin: req.isAdmin });
}
