// Rules for a car record, shared by the validation middleware (single fields) and the
// cars service (the whole record after a PATCH). Every problem is { field, message }.

export const TRANSMISSIONS = ['automatic', 'manual'];
export const FUELS = ['petrol', 'diesel', 'hybrid', 'electric'];
export const DRIVES = ['fwd', 'rwd', 'awd', '4wd'];
export const SORT_FIELDS = ['price', 'year', 'brand', 'seats', 'added'];
export const MAX_ID = 2_147_483_647; // the largest INTEGER in PostgreSQL

// Fields a client may send, with their checks.
const FIELDS = {
  brand: { type: 'string', required: true, maxLength: 40 },
  model: { type: 'string', required: true, maxLength: 40 },
  year: { type: 'integer', required: true, min: 1990, max: () => new Date().getFullYear() + 1 },
  categoryId: { type: 'integer', min: 1, max: MAX_ID }, // this or category is required, see checkCarBody
  category: { type: 'string', maxLength: 50 },
  transmission: { type: 'enum', values: TRANSMISSIONS, default: 'automatic' },
  seats: { type: 'integer', required: true, min: 2, max: 9 },
  pricePerDay: { type: 'number', required: true, min: 1000, max: 1_000_000 },
  available: { type: 'boolean', default: true },
  features: { type: 'stringArray', default: [], maxItems: 12, itemMaxLength: 40 },
  plate: { type: 'string', maxLength: 12, clean: (v) => v.replace(/[\s-]/g, '').toUpperCase(), pattern: /^\d{3}[A-Z]{2,3}\d{2}$/, example: '123 AB 01' },
  // Technical specs shown on the car page (optional)
  fuel: { type: 'enum', values: FUELS },
  engine: { type: 'number', min: 0.6, max: 8 }, // litres
  power: { type: 'integer', min: 40, max: 1500 }, // horsepower
  drive: { type: 'enum', values: DRIVES },
  doors: { type: 'integer', min: 2, max: 5 },
  color: { type: 'string', maxLength: 30 },
  consumption: { type: 'number', min: 1, max: 30 }, // litres per 100 km
  luggage: { type: 'integer', min: 50, max: 3000 }, // boot volume in litres
};

// { plate: null, fuel: null, ... }: what a PUT without these fields writes to the table.
const isOptional = (rule) => !rule.required && !('default' in rule);
export const EMPTY_OPTIONAL = Object.fromEntries(
  Object.keys(FIELDS).filter((name) => isOptional(FIELDS[name]) && !name.startsWith('category')).map((name) => [name, null])
);

// Fields only the server sets. A client may not send them (an id equal to the URL id is tolerated).
const PROTECTED = ['id', 'addedAt', 'photoCredit', 'rentedUntil', 'categoryTitle'];

const money = (n) => new Intl.NumberFormat('ru-RU').format(n);

function checkField(name, value, rule) {
  switch (rule.type) {
    case 'string':
      if (typeof value !== 'string') return `${name} must be a string`;
      if (value.trim() === '') return `${name} cannot be empty`;
      if (value.trim().length > rule.maxLength) return `${name} must be at most ${rule.maxLength} characters`;
      if (rule.pattern && !rule.pattern.test(rule.clean(value))) return `${name} must look like ${rule.example}`;
      return null;
    case 'integer':
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return `${name} must be a number`;
      if (rule.type === 'integer' && !Number.isInteger(value)) return `${name} must be a whole number`;
      const max = typeof rule.max === 'function' ? rule.max() : rule.max;
      if (value < rule.min || value > max) {
        return name === 'pricePerDay'
          ? `pricePerDay must be from ${money(rule.min)} to ${money(max)} ₸`
          : `${name} must be from ${rule.min} to ${max}`;
      }
      return null;
    }
    case 'enum':
      return rule.values.includes(value) ? null : `${name} must be one of: ${rule.values.join(', ')}`;
    case 'boolean':
      return typeof value === 'boolean' ? null : `${name} must be true or false`;
    case 'stringArray':
      if (!Array.isArray(value)) return `${name} must be an array of strings`;
      if (value.length > rule.maxItems) return `${name} can have at most ${rule.maxItems} items`;
      if (!value.every((v) => typeof v === 'string' && v.trim() !== '' && v.length <= rule.itemMaxLength)) {
        return `${name} items must be non-empty strings up to ${rule.itemMaxLength} characters`;
      }
      return null;
    default:
      return null;
  }
}

/**
 * Checks a request body.
 * mode: 'create' (POST) and 'replace' (PUT) need every required field; 'patch' (PATCH) checks only what was sent.
 * Returns { details, data } where data holds the cleaned fields.
 */
export function checkCarBody(body, mode, urlId) {
  const details = [];
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { details: [{ field: 'body', message: 'Request body must be a JSON object' }], data: null };
  }

  for (const key of Object.keys(body)) {
    if (key === 'id') {
      if (mode === 'create' || String(body.id) !== urlId) details.push({ field: 'id', message: 'id is set by the server and cannot be changed' });
    } else if (PROTECTED.includes(key)) {
      details.push({ field: key, message: `${key} is set by the server` });
    } else if (key === 'photo') {
      if (mode !== 'create') details.push({ field: 'photo', message: 'Use POST /api/cars/:id/photo to change the photo' });
    } else if (!FIELDS[key]) {
      details.push({ field: key, message: `Unknown field ${key}` });
    }
  }

  if (mode !== 'patch' && body.categoryId == null && body.category == null) {
    details.push({ field: 'categoryId', message: 'categoryId is required' });
  }

  const data = {};
  for (const [name, rule] of Object.entries(FIELDS)) {
    const value = body[name];
    if (value === undefined || value === null) {
      // PATCH { "power": null } empties an optional field
      if (mode === 'patch' && value === null) {
        if (name in EMPTY_OPTIONAL) data[name] = null;
        else details.push({ field: name, message: `${name} cannot be empty` });
      } else if (mode !== 'patch' && rule.required) details.push({ field: name, message: `${name} is required` });
      else if (mode !== 'patch' && 'default' in rule) data[name] = structuredClone(rule.default);
      continue;
    }
    const problem = checkField(name, value, rule);
    if (problem) details.push({ field: name, message: problem });
    else data[name] = rule.clean ? rule.clean(value)
      : rule.type === 'string' ? value.trim()
      : rule.type === 'stringArray' ? value.map((v) => v.trim())
      : value;
  }

  if (mode === 'patch' && Object.keys(data).length === 0 && details.length === 0) {
    details.push({ field: 'body', message: 'Send at least one field to change' });
  }
  return { details, data };
}

// Business rules for a whole record (after create, replace or a merged patch).
export function checkCarRecord(car) {
  const details = [];
  if (car.category === 'luxury' && car.pricePerDay < 30000) {
    details.push({ field: 'pricePerDay', message: 'A luxury car costs at least 30 000 ₸ a day' });
  }
  if (car.category === 'minivan' && car.seats < 7) {
    details.push({ field: 'seats', message: 'A minivan has at least 7 seats' });
  }
  return details;
}
