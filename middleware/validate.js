// Reusable validation middleware. Invalid requests stop here with 400,
// so they never reach the services and never change the data files.
import { checkCarBody, CATEGORIES, TRANSMISSIONS, SORT_FIELDS } from '../utils/carRules.js';
import { parsePhoto } from '../utils/photo.js';
import { ValidationError, BadRequestError } from '../utils/errors.js';

// validateCar('create' | 'replace' | 'patch'): for POST, PUT and PATCH on /api/cars
export function validateCar(mode) {
  return (req, res, next) => {
    const { details, data } = checkCarBody(req.body, mode, req.params.id);
    let photo = null;
    if (mode === 'create' && req.body?.photo != null) {
      photo = parsePhoto(req.body.photo);
      if (photo.error) details.push({ field: 'photo', message: photo.error });
    }
    if (details.length) return next(new ValidationError(details));
    req.validated = data;
    req.validatedPhoto = photo && !photo.error ? photo : null;
    next();
  };
}

// POST /api/cars/:id/photo with { "photo": "data:image/...;base64,..." }
export function validatePhoto(req, res, next) {
  const photo = parsePhoto(req.body?.photo);
  if (photo.error) return next(new ValidationError([{ field: 'photo', message: photo.error }]));
  req.validatedPhoto = photo;
  next();
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isRealDate = (s) => typeof s === 'string' && DATE.test(s) && new Date(s).toISOString().slice(0, 10) === s;

// POST /api/cars/:id/rent
export function validateRental(req, res, next) {
  const body = req.body;
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return next(new ValidationError([{ field: 'body', message: 'Request body must be a JSON object' }]));
  }
  const details = [];
  const { from, to, delivery, customerName, phone } = body;
  const today = new Date().toISOString().slice(0, 10);

  if (!isRealDate(from)) details.push({ field: 'from', message: 'from must be a date like 2026-12-20' });
  else if (from < today) details.push({ field: 'from', message: 'from cannot be in the past' });
  if (!isRealDate(to)) details.push({ field: 'to', message: 'to must be a date like 2026-12-23' });
  if (isRealDate(from) && isRealDate(to)) {
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
    if (days < 1) details.push({ field: 'to', message: 'to must be at least one day after from' });
    else if (days > 90) details.push({ field: 'to', message: 'a rental can last at most 90 days' });
  }
  if (delivery !== undefined && typeof delivery !== 'boolean') details.push({ field: 'delivery', message: 'delivery must be true or false' });
  if (typeof customerName !== 'string' || customerName.trim().length < 2 || customerName.trim().length > 60) {
    details.push({ field: 'customerName', message: 'customerName is required (2 to 60 characters)' });
  }
  const digits = typeof phone === 'string' ? phone.replace(/\D/g, '') : '';
  if (typeof phone !== 'string' || !/^[+\d\s()-]+$/.test(phone) || digits.length < 10 || digits.length > 15) {
    details.push({ field: 'phone', message: 'phone must be a phone number with 10 to 15 digits' });
  }

  if (details.length) return next(new ValidationError(details));
  req.validated = { from, to, delivery: delivery ?? false, customerName: customerName.trim(), phone: phone.trim() };
  next();
}

// Query of GET /api/cars: filters, search, sorting and pages. Unknown or wrong values give 400.
const CAR_QUERY = ['category', 'brand', 'transmission', 'available', 'search', 'sort', 'order', 'page', 'limit'];

export function validateCarQuery(req, res, next) {
  const q = req.query;
  const details = [];
  const out = {};
  const one = (name) => (Array.isArray(q[name]) ? null : q[name]); // ?page=1&page=2 is not allowed

  for (const key of Object.keys(q)) {
    if (!CAR_QUERY.includes(key)) details.push({ field: key, message: `Unknown query parameter ${key}` });
    else if (Array.isArray(q[key])) details.push({ field: key, message: `${key} must be given once` });
  }

  const category = one('category');
  if (category) CATEGORIES.includes(category) ? (out.category = category)
    : details.push({ field: 'category', message: `category must be one of: ${CATEGORIES.join(', ')}` });

  const brand = one('brand');
  if (brand) out.brand = brand.trim();

  const transmission = one('transmission');
  if (transmission) TRANSMISSIONS.includes(transmission) ? (out.transmission = transmission)
    : details.push({ field: 'transmission', message: `transmission must be one of: ${TRANSMISSIONS.join(', ')}` });

  const available = one('available');
  if (available !== undefined && available !== null && available !== '') {
    if (available === 'true' || available === 'false') out.available = available === 'true';
    else details.push({ field: 'available', message: 'available must be true or false' });
  }

  const search = one('search');
  if (search) {
    if (search.trim().length > 60) details.push({ field: 'search', message: 'search must be at most 60 characters' });
    else if (search.trim()) out.search = search.trim();
  }

  const sort = one('sort');
  if (sort) SORT_FIELDS[sort] ? (out.sort = sort)
    : details.push({ field: 'sort', message: `sort must be one of: ${Object.keys(SORT_FIELDS).join(', ')}` });

  const order = one('order');
  if (order) ['asc', 'desc'].includes(order) ? (out.order = order)
    : details.push({ field: 'order', message: 'order must be asc or desc' });

  for (const [name, max, fallback] of [['page', 100000, 1], ['limit', 50, 10]]) {
    const raw = one(name);
    if (raw === undefined || raw === null || raw === '') { out[name] = fallback; continue; }
    const n = Number(raw);
    if (!/^\d+$/.test(raw) || n < 1 || n > max) details.push({ field: name, message: `${name} must be a whole number from 1 to ${max}` });
    else out[name] = n;
  }

  if (details.length) return next(new BadRequestError('Invalid query parameters', details));
  req.listQuery = out;
  next();
}

// Query of GET /api/rentals
export function validateRentalQuery(req, res, next) {
  const details = [];
  const out = {};
  for (const key of Object.keys(req.query)) {
    if (!['carId', 'status'].includes(key)) details.push({ field: key, message: `Unknown query parameter ${key}` });
  }
  if (req.query.carId) out.carId = String(req.query.carId);
  if (req.query.status) {
    ['active', 'returned'].includes(req.query.status) ? (out.status = req.query.status)
      : details.push({ field: 'status', message: 'status must be active or returned' });
  }
  if (details.length) return next(new BadRequestError('Invalid query parameters', details));
  req.listQuery = out;
  next();
}
