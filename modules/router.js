// Router: decides which handler runs for a request (method + path).
import path from 'node:path';
import * as storage from './storage.js';
import { validateCar } from './validator.js';
import {
  sendJson, sendError, sendFile, sendNotFoundPage, readJsonBody, BadRequestError,
} from './http-utils.js';

const PUBLIC_DIR = path.join(import.meta.dirname, '..', 'public');
const STATIC_FILES = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/style.css': 'style.css',
  '/app.js': 'app.js',
};
// Fields that can be used as ?field=value filters on GET /api/cars
const FILTER_FIELDS = ['category', 'brand', 'transmission', 'available'];

async function listCars(res, searchParams) {
  const filters = {};
  for (const field of FILTER_FIELDS) {
    const value = searchParams.get(field);
    if (value !== null && value.trim() !== '') filters[field] = value.trim();
  }
  sendJson(res, 200, await storage.getAll(filters));
}

async function getCar(res, id) {
  const car = await storage.getById(id);
  if (!car) return sendError(res, 404, `Car with id ${id} not found`);
  sendJson(res, 200, car);
}

async function createCar(req, res) {
  const body = await readJsonBody(req);
  const { errors, car } = validateCar(body);
  if (errors.length > 0) return sendError(res, 400, errors.join('; '));
  sendJson(res, 201, await storage.create(car));
}

async function route(req, res) {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  const method = req.method;

  // API: /api/cars
  if (pathname === '/api/cars') {
    if (method === 'GET') return listCars(res, searchParams);
    if (method === 'POST') return createCar(req, res);
    return sendError(res, 405, `Method ${method} is not allowed on ${pathname}`, { Allow: 'GET, POST' });
  }

  // API: /api/cars/:id
  const match = pathname.match(/^\/api\/cars\/([^/]+)$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    if (method === 'GET') return getCar(res, id);
    return sendError(res, 405, `Method ${method} is not allowed on ${pathname}`, { Allow: 'GET' });
  }

  if (pathname.startsWith('/api')) {
    return sendError(res, 404, `Route ${method} ${pathname} not found`);
  }

  // Static files
  if (STATIC_FILES[pathname]) {
    if (method !== 'GET') {
      return sendError(res, 405, `Method ${method} is not allowed on ${pathname}`, { Allow: 'GET' });
    }
    return sendFile(res, path.join(PUBLIC_DIR, STATIC_FILES[pathname]));
  }

  sendNotFoundPage(res);
}

// Entry point for every request. Any unexpected error becomes a 500.
export async function handleRequest(req, res) {
  try {
    await route(req, res);
  } catch (err) {
    if (err instanceof BadRequestError) return sendError(res, 400, err.message);
    console.error('Unexpected error:', err);
    if (!res.headersSent) sendError(res, 500, 'Internal Server Error');
    else res.end();
  }
}
