// Rentals service: booking a car and taking it back. No req or res here either.
import * as carsRepo from '../repositories/cars.repository.js';
import * as rentalsRepo from '../repositories/rentals.repository.js';
import { NotFoundError, ConflictError } from '../utils/errors.js';

export const DELIVERY_PRICE = 5000;
const DAY_MS = 86_400_000;

// -10% from 7 days, -20% from 30 days, delivery 5 000 ₸. The server always counts the price itself.
export function priceFor(pricePerDay, from, to, delivery) {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
  const discountRate = days >= 30 ? 0.2 : days >= 7 ? 0.1 : 0;
  const base = days * pricePerDay;
  const discount = Math.round(base * discountRate);
  const deliveryPrice = delivery ? DELIVERY_PRICE : 0;
  return { days, base, discount, deliveryPrice, total: base - discount + deliveryPrice };
}

export function list(filters) {
  return rentalsRepo.findAll(filters);
}

async function findCar(id) {
  const car = await carsRepo.findById(id);
  if (!car) throw new NotFoundError(`Car with ID ${id} does not exist`);
  return car;
}

export async function rent(carId, booking) {
  const car = await findCar(carId);
  const name = `${car.brand} ${car.model}`;
  const rental = car.available && await rentalsRepo.book({
    carId: car.id,
    car: name,
    pricePerDay: car.pricePerDay,
    ...booking,
    ...priceFor(car.pricePerDay, booking.from, booking.to, booking.delivery),
  });
  if (!rental) throw new ConflictError(`${name} is already rented`);
  return { rental, car: await findCar(carId) };
}

export async function returnCar(carId) {
  const car = await findCar(carId);
  const { freed, rental } = await rentalsRepo.giveBack(carId);
  if (!freed) throw new ConflictError(`${car.brand} ${car.model} is not rented`);
  return { rental, car: await findCar(carId) };
}
