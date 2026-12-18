// Pages controller: the HTML 404 page for unknown addresses outside /api.
import path from 'node:path';

const PUBLIC_DIR = path.join(import.meta.dirname, '..', 'public');

// /cars/:id is one HTML page; app.js on that page loads the car with GET /api/cars/:id
export function carPage(req, res) {
  res.sendFile(path.join(PUBLIC_DIR, 'car.html'));
}

export function notFoundPage(req, res) {
  res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
}
