// Validates the body of POST /api/cars. Returns { errors, car, photo }.
import { parsePhoto } from './photos.js';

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
