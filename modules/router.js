// Router: decides which handler runs for a request (method + path).
import path from 'node:path';
import * as storage from './storage.js';
import { validateCar } from './validator.js';
import { parsePhoto, savePhoto, deletePhoto, photoFilePath } from './photos.js';
import {
  sendJson, sendError, sendFile, sendNotFoundPage, readJsonBody, BadRequestError,
} from './http-utils.js';

const PUBLIC_DIR = path.join(import.meta.dirname, '..', 'public');
// Every page of the site has its own URL and its own HTML file.
const STATIC_FILES = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/cars': 'cars.html',
  '/how-to-rent': 'how-to-rent.html',
  '/about': 'about.html',
  '/faq': 'faq.html',
  '/add-car': 'add-car.html',
  '/contacts': 'contacts.html',
  '/style.css': 'style.css',
  '/app.js': 'app.js',
  '/logo.png': 'logo.png',
};
// Fields that can be used as ?field=value filters on GET /api/cars
const FILTER_FIELDS = ['category', 'brand', 'transmission', 'available'];
// A body with a photo is bigger: 3 MB of image is about 4 MB in base64.
const PHOTO_BODY_LIMIT = 5 * 1024 * 1024;

const notAllowed = (res, method, pathname, allow) =>
  sendError(res, 405, `Method ${method} is not allowed on ${pathname}`, { Allow: allow });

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
  const body = await readJsonBody(req, PHOTO_BODY_LIMIT);
  const { errors, car, photo } = validateCar(body);
  if (errors.length > 0) return sendError(res, 400, errors.join('; '));
  if (photo) car.photo = await savePhoto(photo);
  sendJson(res, 201, await storage.create(car));
}

// POST /api/cars/:id/photo with { "photo": "data:image/jpeg;base64,..." }
async function uploadPhoto(req, res, id) {
  const car = await storage.getById(id);
  if (!car) return sendError(res, 404, `Car with id ${id} not found`);

  const body = await readJsonBody(req, PHOTO_BODY_LIMIT);
  const photo = parsePhoto(body?.photo);
  if (photo.error) return sendError(res, 400, photo.error);

  const url = await savePhoto(photo);
  // A new photo is our own upload, so the credit of an older photo no longer applies.
  const updated = await storage.update(id, { photo: url, photoCredit: undefined });
  if (car.photo) await deletePhoto(car.photo);
  sendJson(res, 200, updated);
}

async function servePhoto(res, name) {
  const file = photoFilePath(name);
  if (!file) return sendNotFoundPage(res);
  try {
    await sendFile(res, file);
  } catch (err) {
    if (err.code === 'ENOENT') return sendNotFoundPage(res);
    throw err;
  }
}

async function route(req, res) {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  const method = req.method;

  // API: /api/cars
  if (pathname === '/api/cars') {
    if (method === 'GET') return listCars(res, searchParams);
    if (method === 'POST') return createCar(req, res);
    return notAllowed(res, method, pathname, 'GET, POST');
  }

  // API: /api/cars/:id/photo
  const photoMatch = pathname.match(/^\/api\/cars\/([^/]+)\/photo$/);
  if (photoMatch) {
    if (method === 'POST') return uploadPhoto(req, res, decodeURIComponent(photoMatch[1]));
    return notAllowed(res, method, pathname, 'POST');
  }

  // API: /api/cars/:id
  const match = pathname.match(/^\/api\/cars\/([^/]+)$/);
  if (match) {
    if (method === 'GET') return getCar(res, decodeURIComponent(match[1]));
    return notAllowed(res, method, pathname, 'GET');
  }

  if (pathname.startsWith('/api')) {
    return sendError(res, 404, `Route ${method} ${pathname} not found`);
  }

  // Uploaded photos: /photos/<name>
  if (pathname.startsWith('/photos/')) {
    if (method !== 'GET') return notAllowed(res, method, pathname, 'GET');
    return servePhoto(res, pathname.slice('/photos/'.length));
  }

  // Pages and static files
  if (STATIC_FILES[pathname]) {
    if (method !== 'GET') return notAllowed(res, method, pathname, 'GET');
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
