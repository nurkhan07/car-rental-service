// Rentals module: keeps every booking in data/rentals.json and works out the price.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const DATA_DIR = path.join(import.meta.dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'rentals.json');

export const DELIVERY_PRICE = 5000;
const DAY_MS = 86_400_000;

async function readRentals() {
  let text;
  try {
    text = await readFile(DATA_FILE, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      // No bookings yet: start with an empty list and create the file.
      await saveRentals([]);
      return [];
    }
    throw err;
  }
  try {
    const rentals = JSON.parse(text);
    if (!Array.isArray(rentals)) throw new Error('rentals.json must contain an array');
    return rentals;
  } catch (err) {
    throw new Error(`Data file ${DATA_FILE} is corrupted: ${err.message}`);
  }
}

async function saveRentals(rentals) {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(DATA_FILE, JSON.stringify(rentals, null, 2), 'utf8');
}

// The same rules the rent dialog shows: -10% from 7 days, -20% from 30 days, delivery 5 000 ₸.
// The server always counts the price itself and never takes it from the browser.
export function priceFor(pricePerDay, from, to, delivery) {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
  const discountRate = days >= 30 ? 0.2 : days >= 7 ? 0.1 : 0;
  const base = days * pricePerDay;
  const discount = Math.round(base * discountRate);
  const deliveryPrice = delivery ? DELIVERY_PRICE : 0;
  return { days, base, discount, deliveryPrice, total: base - discount + deliveryPrice };
}

export async function getAll() {
  return readRentals();
}

export async function create(data) {
  const rentals = await readRentals();
  const rental = { id: randomUUID(), ...data, status: 'active', createdAt: new Date().toISOString() };
  rentals.push(rental);
  await saveRentals(rentals);
  return rental;
}

// Closes the active booking of a car when it comes back. Returns the closed booking or null.
export async function closeForCar(carId) {
  const rentals = await readRentals();
  const rental = rentals.findLast((r) => r.carId === carId && r.status === 'active');
  if (!rental) return null;
  rental.status = 'returned';
  rental.returnedAt = new Date().toISOString();
  await saveRentals(rentals);
  return rental;
}
