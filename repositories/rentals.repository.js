// Rentals repository: the only place that reads and writes data/rentals.json.
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { jsonFile } from './jsonFile.js';

const file = jsonFile(path.join(import.meta.dirname, '..', 'data', 'rentals.json'));

export async function findAll() {
  return file.load();
}

export function create(data) {
  return file.change((rentals) => {
    const rental = { id: randomUUID(), ...data };
    rentals.push(rental);
    return rental;
  });
}

export function update(id, changes) {
  return file.change((rentals) => {
    const index = rentals.findIndex((r) => r.id === id);
    if (index === -1) return null;
    rentals[index] = { ...rentals[index], ...changes, id };
    return rentals[index];
  });
}
