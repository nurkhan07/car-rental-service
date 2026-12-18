// Cars repository: the only place that reads and writes data/cars.json.
// It knows nothing about HTTP; it returns plain objects, true/false or null.
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { jsonFile } from './jsonFile.js';

const file = jsonFile(path.join(import.meta.dirname, '..', 'data', 'cars.json'));

export async function findAll() {
  return file.load();
}

export async function findById(id) {
  const cars = await file.load();
  return cars.find((car) => car.id === id) ?? null;
}

export function create(data) {
  return file.change((cars) => {
    const car = { id: randomUUID(), ...data };
    cars.push(car);
    return car;
  });
}

// Replaces the stored record with the given one; the id always stays the same. Returns it, or null.
export function replace(id, record) {
  return file.change((cars) => {
    const index = cars.findIndex((car) => car.id === id);
    if (index === -1) return null;
    cars[index] = { ...record, id };
    return cars[index];
  });
}

export function remove(id) {
  return file.change((cars) => {
    const index = cars.findIndex((car) => car.id === id);
    if (index === -1) return false;
    cars.splice(index, 1);
    return true;
  });
}
