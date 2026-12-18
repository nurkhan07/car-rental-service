// Storage module: reads and writes data/cars.json asynchronously.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const DATA_DIR = path.join(import.meta.dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'cars.json');

async function readCars() {
  let text;
  try {
    text = await readFile(DATA_FILE, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      // No file yet: start with an empty list and create the file.
      await saveCars([]);
      return [];
    }
    throw err;
  }

  try {
    const cars = JSON.parse(text);
    if (!Array.isArray(cars)) throw new Error('cars.json must contain an array');
    return cars;
  } catch (err) {
    // Invalid JSON: the router's try...catch turns this into a 500 response.
    throw new Error(`Data file ${DATA_FILE} is corrupted: ${err.message}`);
  }
}

async function saveCars(cars) {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(DATA_FILE, JSON.stringify(cars, null, 2), 'utf8');
}

export async function getAll(filters = {}) {
  const cars = await readCars();
  return cars.filter((car) =>
    Object.entries(filters).every(
      ([field, value]) => String(car[field]).toLowerCase() === String(value).toLowerCase()
    )
  );
}

export async function getById(id) {
  const cars = await readCars();
  return cars.find((car) => car.id === id) ?? null;
}

// Changes some fields of one car and saves the file. Returns the updated car or null.
export async function update(id, changes) {
  const cars = await readCars();
  const index = cars.findIndex((car) => car.id === id);
  if (index === -1) return null;
  cars[index] = { ...cars[index], ...changes, id };
  await saveCars(cars);
  return cars[index];
}

export async function create(data) {
  const cars = await readCars();
  const car = { id: randomUUID(), ...data, addedAt: new Date().toISOString().slice(0, 10) };
  cars.push(car);
  await saveCars(cars);
  return car;
}
