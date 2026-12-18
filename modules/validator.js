// Validates the body of POST /api/cars. Returns { errors, car, photo }.
import { parsePhoto } from './photos.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isRealDate = (s) => DATE.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

// Validates the body of POST /api/cars/:id/rent. Returns { errors, rental }.
export function validateRental(body, today = new Date().toISOString().slice(0, 10)) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { errors: ['Request body must be a JSON object'], rental: null };
  }
  const errors = [];
  const { from, to, delivery, customerName, phone } = body;

  if (!isRealDate(from)) errors.push('from must be a date like 2026-12-20');
  else if (from < today) errors.push('from cannot be in the past');
  if (!isRealDate(to)) errors.push('to must be a date like 2026-12-23');
  if (isRealDate(from) && isRealDate(to)) {
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
    if (days < 1) errors.push('to must be at least one day after from');
    else if (days > 90) errors.push('a rental can last at most 90 days');
  }
  if (delivery !== undefined && typeof delivery !== 'boolean') errors.push('delivery must be true or false');
  if (typeof customerName !== 'string' || customerName.trim().length < 2 || customerName.trim().length > 60) {
    errors.push('customerName is required (2 to 60 characters)');
  }
  const digits = typeof phone === 'string' ? phone.replace(/\D/g, '') : '';
  if (typeof phone !== 'string' || !/^[+\d\s()-]+$/.test(phone) || digits.length < 10 || digits.length > 15) {
    errors.push('phone must be a phone number with 10 to 15 digits');
  }

  if (errors.length > 0) return { errors, rental: null };
  return {
    errors: [],
    rental: { from, to, delivery: delivery ?? false, customerName: customerName.trim(), phone: phone.trim() },
  };
}

export const CATEGORIES = ['economy', 'sedan', 'suv', 'minivan', 'luxury'];
export const TRANSMISSIONS = ['automatic', 'manual'];

export function validateCar(body) {
  const errors = [];

  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { errors: ['Request body must be a JSON object'], car: null };
  }

  const { brand, model, year, category, transmission, seats, pricePerDay, available, features } = body;
  // The photo is optional; when it is sent it must be a real JPG, PNG or WebP image.
  const photo = body.photo === undefined || body.photo === null ? null : parsePhoto(body.photo);
  if (photo?.error) errors.push(photo.error);
  const currentYear = new Date().getFullYear();

  if (typeof brand !== 'string' || brand.trim() === '') {
    errors.push('brand is required and must be a non-empty string');
  }
  if (typeof model !== 'string' || model.trim() === '') {
    errors.push('model is required and must be a non-empty string');
  }
  if (!Number.isInteger(year) || year < 1990 || year > currentYear + 1) {
    errors.push(`year must be an integer between 1990 and ${currentYear + 1}`);
  }
  if (!CATEGORIES.includes(category)) {
    errors.push(`category must be one of: ${CATEGORIES.join(', ')}`);
  }
  if (transmission !== undefined && !TRANSMISSIONS.includes(transmission)) {
    errors.push(`transmission must be one of: ${TRANSMISSIONS.join(', ')}`);
  }
  if (!Number.isInteger(seats) || seats < 2 || seats > 9) {
    errors.push('seats must be an integer from 2 to 9');
  }
  if (typeof pricePerDay !== 'number' || !Number.isFinite(pricePerDay) || pricePerDay <= 0) {
    errors.push('pricePerDay is required and must be a positive number');
  }
  if (available !== undefined && typeof available !== 'boolean') {
    errors.push('available must be true or false');
  }
  if (features !== undefined && (!Array.isArray(features) || !features.every((f) => typeof f === 'string'))) {
    errors.push('features must be an array of strings');
  }

  if (errors.length > 0) return { errors, car: null };

  // Only known fields are kept; any id sent by the client is ignored.
  return {
    errors: [],
    photo,
    car: {
      brand: brand.trim(),
      model: model.trim(),
      year,
      category,
      transmission: transmission ?? 'automatic',
      seats,
      pricePerDay,
      available: available ?? true,
      features: (features ?? []).map((f) => f.trim()).filter(Boolean),
    },
  };
}
