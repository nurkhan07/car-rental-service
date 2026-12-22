// Cars service: business logic for cars. It never sees Express req or res;
// it takes plain values, uses the repositories and throws errors from utils/errors.js.
import * as carsRepo from '../repositories/cars.repository.js';
import * as rentalsRepo from '../repositories/rentals.repository.js';
import * as photosRepo from '../repositories/photos.repository.js';
import { checkCarRecord, SORT_FIELDS } from '../utils/carRules.js';
import { NotFoundError, ConflictError, ValidationError } from '../utils/errors.js';

const today = () => new Date().toISOString().slice(0, 10);

async function findOrFail(id) {
  const car = await carsRepo.findById(id);
  if (!car) throw new NotFoundError(`Car with ID ${id} does not exist`);
  return car;
}

async function hasActiveRental(carId) {
  const rentals = await rentalsRepo.findAll();
  return rentals.some((r) => r.carId === carId && r.status === 'active');
}

// Search, filters, sorting and pages. The query was already checked by the middleware.
export async function list(query) {
  const { category, brand, transmission, available, search, sort, order = 'asc', page = 1, limit = 10 } = query;
  let cars = await carsRepo.findAll();

  if (category) cars = cars.filter((c) => c.category === category);
  if (brand) cars = cars.filter((c) => c.brand.toLowerCase() === brand.toLowerCase());
  if (transmission) cars = cars.filter((c) => c.transmission === transmission);
  if (available !== undefined) cars = cars.filter((c) => c.available === available);
  if (search) {
    // Case-insensitive partial match in brand, model, category and features
    const needle = search.toLowerCase();
    cars = cars.filter((c) =>
      [c.brand, c.model, c.category, ...(c.features ?? [])].some((v) => String(v).toLowerCase().includes(needle))
    );
  }
  if (sort) {
    const field = SORT_FIELDS[sort];
    const dir = order === 'desc' ? -1 : 1;
    cars = [...cars].sort((a, b) => {
      const x = a[field], y = b[field];
      const cmp = typeof x === 'string' ? x.localeCompare(y) : x - y;
      return cmp * dir;
    });
  }

  const totalItems = cars.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));
  const data = cars.slice((page - 1) * limit, page * limit);
  return { data, pagination: { page, limit, totalItems, totalPages } };
}

export async function getById(id) {
  return findOrFail(id);
}

export async function create(data, photo) {
  const problems = checkCarRecord(data);
  if (problems.length) throw new ValidationError(problems);
  const record = { ...data, addedAt: today() };
  if (photo) record.photo = await photosRepo.save(photo.buffer, photo.ext);
  return carsRepo.create(record);
}

// A rented car cannot be made "available" by editing it: it has to be returned first.
async function guardAvailability(existing, next) {
  if (!existing.available && next.available && (await hasActiveRental(existing.id))) {
    throw new ConflictError(`${existing.brand} ${existing.model} is rented; return it before making it available`);
  }
}

// Server-managed fields survive PUT and PATCH.
const keepServerFields = (existing) => ({
  addedAt: existing.addedAt,
  ...(existing.photo ? { photo: existing.photo } : {}),
  ...(existing.photoCredit ? { photoCredit: existing.photoCredit } : {}),
  ...(existing.rentedUntil && !existing.available ? { rentedUntil: existing.rentedUntil } : {}),
});

// PUT: the client sends the whole car; everything editable is replaced.
export async function replace(id, data) {
  const existing = await findOrFail(id);
  const problems = checkCarRecord(data);
  if (problems.length) throw new ValidationError(problems);
  await guardAvailability(existing, data);
  const record = { ...data, ...keepServerFields(existing) };
  if (record.available) delete record.rentedUntil;
  return carsRepo.replace(id, record);
}

// PATCH: only the sent fields change; the merged car must still follow the rules.
export async function patch(id, changes) {
  const existing = await findOrFail(id);
  const merged = { ...existing, ...changes };
  const problems = checkCarRecord(merged);
  if (problems.length) throw new ValidationError(problems);
  await guardAvailability(existing, merged);
  const record = { ...merged, ...keepServerFields(existing) };
  if (record.available) delete record.rentedUntil;
  return carsRepo.replace(id, record);
}

export async function remove(id) {
  const existing = await findOrFail(id);
  if (await hasActiveRental(id)) {
    throw new ConflictError(`${existing.brand} ${existing.model} is rented and cannot be deleted; return it first`);
  }
  await carsRepo.remove(id);
  if (existing.photo) await photosRepo.removeByUrl(existing.photo);
}

export async function setPhoto(id, photo) {
  const existing = await findOrFail(id);
  const url = await photosRepo.save(photo.buffer, photo.ext);
  const { photoCredit, ...rest } = existing; // our own upload: the old credit no longer applies
  const updated = await carsRepo.replace(id, { ...rest, photo: url });
  if (existing.photo) await photosRepo.removeByUrl(existing.photo);
  return updated;
}

// Numbers for the home page and the admin panel.
export async function stats() {
  const [cars, rentals] = await Promise.all([carsRepo.findAll(), rentalsRepo.findAll()]);
  const prices = cars.map((c) => c.pricePerDay);
  const byCategory = {};
  for (const car of cars) {
    const c = (byCategory[car.category] ??= { category: car.category, count: 0, available: 0, minPrice: Infinity, maxPrice: 0, sumPrice: 0, sample: null });
    c.count += 1;
    if (car.available) c.available += 1;
    if (car.pricePerDay < c.minPrice) c.minPrice = car.pricePerDay;
    if (car.pricePerDay > c.maxPrice) c.maxPrice = car.pricePerDay;
    c.sumPrice += car.pricePerDay;
    if (!c.sample && car.photo) c.sample = { brand: car.brand, model: car.model, photo: car.photo, photoCredit: car.photoCredit ?? null };
  }
  const timesRented = {};
  for (const r of rentals) timesRented[r.car] = (timesRented[r.car] ?? 0) + 1;
  const ranked = Object.entries(timesRented).sort((a, b) => b[1] - a[1]);
  const top = ranked[0];

  // One row per day for the last 60 days (UTC dates), for the dashboard trend cards: bookings made that day,
  // and their revenue. 60 days so a 30-day view can compare with the 30 before.
  const DAY = 86_400_000;
  const today = new Date(new Date().toISOString().slice(0, 10));
  const byDay = Array.from({ length: 60 }, (_, i) => ({
    date: new Date(today.getTime() - (59 - i) * DAY).toISOString().slice(0, 10), bookings: 0, revenue: 0,
  }));
  const dayIndex = new Map(byDay.map((d, i) => [d.date, i]));
  for (const r of rentals) {
    const i = dayIndex.get(String(r.createdAt).slice(0, 10));
    if (i === undefined) continue;
    byDay[i].bookings += 1;
    byDay[i].revenue += r.total ?? 0;
  }

  return {
    cars: {
      total: cars.length,
      available: cars.filter((c) => c.available).length,
      unavailable: cars.filter((c) => !c.available).length,
      minPrice: prices.length ? Math.min(...prices) : null,
      averagePrice: prices.length ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : null,
    },
    rentals: {
      total: rentals.length,
      active: rentals.filter((r) => r.status === 'active').length,
      revenue: rentals.reduce((sum, r) => sum + (r.total ?? 0), 0),
      mostRented: top ? { car: top[0], times: top[1] } : null,
      topCars: ranked.slice(0, 5).map(([car, times]) => ({ car, times })),
      byDay,
    },
    byCategory: Object.values(byCategory).map(({ sumPrice, ...c }) => ({ ...c, averagePrice: Math.round(sumPrice / c.count) })),
  };
}
