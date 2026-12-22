// Pages controller: pages that need more than express.static.
import path from 'node:path';

const PUBLIC_DIR = path.join(import.meta.dirname, '..', 'public');
const VIEWS_DIR = path.join(import.meta.dirname, '..', 'views');

// /cars/:id is one HTML page; app.js on that page loads the car with GET /api/cars/:id
export function carPage(req, res) {
  res.sendFile(path.join(PUBLIC_DIR, 'car.html'));
}

// The page lives outside public/, so express.static cannot send it to a visitor.
export function adminPage(req, res) {
  if (!req.isAdmin) return res.redirect('/?admin=login');
  res.set('Cache-Control', 'no-store').sendFile(path.join(VIEWS_DIR, 'admin.html'));
}

export function notFoundPage(req, res) {
  res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
}
