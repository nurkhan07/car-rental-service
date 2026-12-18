// Rentals service: booking a car and taking it back. No req or res here either.
import * as carsRepo from '../repositories/cars.repository.js';
import * as rentalsRepo from '../repositories/rentals.repository.js';
import { NotFoundError, ConflictError } from '../utils/errors.js';

export const DELIVERY_PRICE = 5000;
const DAY_MS = 86_400_000;

// Renting touches two files (cars and rentals), so rent and return run one at a time:
// two people cannot book the same car in the same moment.
let queue = Promise.resolve();
function oneAtATime(fn) {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
}

// -10% from 7 days, -20% from 30 days, delivery 5 000 ₸. The server always counts the price itself.
export function priceFor(pricePerDay, from, to, delivery) {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
  const discountRate = days >= 30 ? 0.2 : days >= 7 ? 0.1 : 0;
  const base = days * pricePerDay;
  const discount = Math.round(base * discountRate);
  const deliveryPrice = delivery ? DELIVERY_PRICE : 0;
  return { days, base, discount, deliveryPrice, total: base - discount + deliveryPrice };
}

export async function list({ carId, status } = {}) {
  let rentals = await rentalsRepo.findAll();
  if (carId) rentals = rentals.filter((r) => r.carId === carId);
  if (status) rentals = rentals.filter((r) => r.status === status);
  return rentals.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export function rent(carId, booking) {
  return oneAtATime(async () => {
    const car = await carsRepo.findById(carId);
    if (!car) throw new NotFoundError(`Car with ID ${carId} does not exist`);
    if (!car.available) throw new ConflictError(`${car.brand} ${car.model} is already rented`);

    const rental = await rentalsRepo.create({
      carId: car.id,
      car: `${car.brand} ${car.model}`,
      pricePerDay: car.pricePerDay,
      ...booking,
      ...priceFor(car.pricePerDay, booking.from, booking.to, booking.delivery),
      status: 'active',
      createdAt: new Date().toISOString(),
    });
    const updated = await carsRepo.replace(car.id, { ...car, available: false, rentedUntil: booking.to });
    return { rental, car: updated };
  });
}

export function returnCar(carId) {
  return oneAtATime(async () => {
    const car = await carsRepo.findById(carId);
    if (!car) throw new NotFoundError(`Car with ID ${carId} does not exist`);
    if (car.available) throw new ConflictError(`${car.brand} ${car.model} is not rented`);

    const active = (await rentalsRepo.findAll()).findLast((r) => r.carId === carId && r.status === 'active');
    const rental = active
      ? await rentalsRepo.update(active.id, { status: 'returned', returnedAt: new Date().toISOString() })
      : null;
    const { rentedUntil, ...rest } = car;
    const updated = await carsRepo.replace(car.id, { ...rest, available: true });
    return { rental, car: updated };
  });
}
