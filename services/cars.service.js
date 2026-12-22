// Cars service: business logic for cars. It never sees Express req or res;
// it takes plain values, uses the repositories and throws errors from utils/errors.js.
import * as carsRepo from '../repositories/cars.repository.js';
import * as categoriesRepo from '../repositories/categories.repository.js';
import * as rentalsRepo from '../repositories/rentals.repository.js';
import * as photosRepo from '../repositories/photos.repository.js';
import { checkCarRecord, EMPTY_OPTIONAL } from '../utils/carRules.js';
import { NotFoundError, ConflictError, ValidationError, BadRequestError } from '../utils/errors.js';

async function findOrFail(id) {
  const car = await carsRepo.findById(id);
  if (!car) throw new NotFoundError(`Car with ID ${id} does not exist`);
  return car;
}

async function hasActiveRental(carId) {
  return (await rentalsRepo.findAll({ carId, status: 'active' })).length > 0;
}

async function unknownCategory() {
  const names = (await categoriesRepo.findAll()).map((c) => c.name);
  return [{ field: 'category', message: `category must be one of: ${names.join(', ')}` }];
}

// The form sends categoryId; a category name ("suv") also works, as before. The rules need the name, the table the id.
// An unknown id is not checked here: the foreign key refuses it and the error handler answers 400.
async function withCategory(data) {
  if (data.categoryId !== undefined) {
    const category = await categoriesRepo.findById(data.categoryId);
    return { ...data, category: category?.name };
  }
  if (data.category === undefined) return data;
  const category = await categoriesRepo.findByName(data.category);
  if (!category) throw new ValidationError(await unknownCategory());
  return { ...data, categoryId: category.id };
}

// Search, filters, sorting and pages are done by SQL in the repository. The query was already checked by the middleware.
export async function list({ sort, order = 'asc', page = 1, limit = 10, ...filters }) {
  if (filters.category && !(await categoriesRepo.findByName(filters.category))) {
    throw new BadRequestError('Invalid query parameters', await unknownCategory());
  }
  const { cars, total } = await carsRepo.findPage(filters, { sort, order, page, limit });
  return { data: cars, pagination: { page, limit, totalItems: total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}

export async function getById(id) {
  return findOrFail(id);
}

export async function create(data, photo) {
  const car = await withCategory(data);
  const problems = checkCarRecord(car);
  if (problems.length) throw new ValidationError(problems);
  if (!photo) return carsRepo.create(car);

  const url = await photosRepo.save(photo.buffer, photo.ext);
  try {
    return await carsRepo.create({ ...car, photo: url });
  } catch (err) {
    await photosRepo.removeByUrl(url); // the car was not saved, so its photo is not needed
    throw err;
  }
}

// Checks the car as it will be after the change, then saves only the changed columns.
async function save(existing, changes) {
  const after = { ...existing, ...changes };
  const problems = checkCarRecord(after);
  if (problems.length) throw new ValidationError(problems);
  // A rented car cannot be made "available" by editing it: it has to be returned first.
  if (!existing.available && after.available && (await hasActiveRental(existing.id))) {
    throw new ConflictError(`${existing.brand} ${existing.model} is rented; return it before making it available`);
  }
  return carsRepo.update(existing.id, after.available ? { ...changes, rentedUntil: null } : changes);
}

// PUT: the client sends the whole car; optional fields that are not sent become empty.
export async function replace(id, data) {
  return save(await findOrFail(id), { ...EMPTY_OPTIONAL, ...(await withCategory(data)) });
}

// PATCH: only the sent fields change; the merged car must still follow the rules.
export async function patch(id, changes) {
  return save(await findOrFail(id), await withCategory(changes));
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
  // our own upload: the old credit no longer applies
  const updated = await carsRepo.update(id, { photo: url, photoAuthor: null, photoLicense: null, photoSource: null });
  if (existing.photo) await photosRepo.removeByUrl(existing.photo);
  return updated;
}

// Numbers for the home page and the admin panel.
export async function stats() {
  const [cars, rentals] = await Promise.all([carsRepo.findAll(), rentalsRepo.findAll()]);
  const prices = cars.map((c) => c.pricePerDay);
  const byCategory = {};
  for (const car of cars) {
    const c = (byCategory[car.category] ??= { category: car.category, title: car.categoryTitle, count: 0, available: 0, minPrice: Infinity, maxPrice: 0, sumPrice: 0, sample: null });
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
