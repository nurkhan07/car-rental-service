// Reusable validation middleware. Invalid requests stop here with 400,
// so they never reach the services and never change the data files.
import { checkCarBody, TRANSMISSIONS, SORT_FIELDS, MAX_ID } from '../utils/carRules.js';
import { parsePhoto } from '../utils/photo.js';
import { checkName, checkPhone } from '../utils/contactRules.js';
import { ValidationError, BadRequestError } from '../utils/errors.js';

const isId = (text) => /^\d+$/.test(text) && Number(text) <= MAX_ID;

// Runs for every route with :id. "abc" cannot be an id, so the database is not asked.
export function validateId(req, res, next, id) {
  if (!isId(id)) return next(new BadRequestError('ID must be a number', [{ field: 'id', message: 'id must be a number' }]));
  next();
}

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
  const name = checkName(customerName);
  if (name.error) details.push({ field: 'customerName', message: name.error });
  const tel = checkPhone(phone);
  if (tel.error) details.push({ field: 'phone', message: tel.error });

  if (details.length) return next(new ValidationError(details));
  // Stored cleaned: single spaces in the name, the phone as +7 (701) 482-19-36
  req.validated = { from, to, delivery: delivery ?? false, customerName: name.value, phone: tel.value };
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
    else if (q[key].includes('\0')) details.push({ field: key, message: `${key} contains a character that is not allowed` }); // PostgreSQL text cannot store it
  }

  const category = one('category');
  if (category) out.category = category; // the service checks that the table has it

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
  if (sort) SORT_FIELDS.includes(sort) ? (out.sort = sort)
    : details.push({ field: 'sort', message: `sort must be one of: ${SORT_FIELDS.join(', ')}` });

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
  if (req.query.carId) {
    isId(req.query.carId) ? (out.carId = Number(req.query.carId))
      : details.push({ field: 'carId', message: 'carId must be a number' });
  }
  if (req.query.status) {
    ['active', 'returned'].includes(req.query.status) ? (out.status = req.query.status)
      : details.push({ field: 'status', message: 'status must be active or returned' });
  }
  if (details.length) return next(new BadRequestError('Invalid query parameters', details));
  req.listQuery = out;
  next();
}

// Query of GET /api/external: the brand to look for. It starts with a letter or digit, so it cannot change the API path.
const BRAND = /^[\p{L}\d][\p{L}\d .&'-]*$/u;

export function validateExternalQuery(req, res, next) {
  const query = typeof req.query.query === 'string' ? req.query.query.trim() : '';
  let message;
  if (!query) message = 'query is required, for example ?query=toyota';
  else if (query.length < 2 || query.length > 40) message = 'query must be from 2 to 40 characters';
  else if (!BRAND.test(query)) message = 'query can contain letters, digits, spaces and . & \' -';
  if (message) return next(new BadRequestError(message, [{ field: 'query', message }]));
  req.externalQuery = query;
  next();
}
