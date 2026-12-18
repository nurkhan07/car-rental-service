// Pages controller: the HTML 404 page for unknown addresses outside /api.
import path from 'node:path';

const PUBLIC_DIR = path.join(import.meta.dirname, '..', 'public');

export function notFoundPage(req, res) {
  res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
}
