// Demo booking history for the dashboard charts: `npm run seed:demo`.
// Replaces data/rentals.json with bookings for the last 30 days (a few every day, more on
// Fridays and weekends) and sets each car's status from them. Every booking goes through the
// same rules as the site: real cars and prices, no overlapping bookings for one car,
// discounts from priceFor(), and names and phones that pass the rent form checks.
// The customers are made up: this is sample data for a student project, not real people.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { priceFor } from '../services/rentals.service.js';
import { checkName, checkPhone } from '../utils/contactRules.js';

const DATA = path.join(import.meta.dirname, '..', 'data');
const DAY = 86_400_000;
const DAYS_BACK = 30;
const MAX_RENTED_NOW = 7; // keep most of the catalog bookable

// Seeded random numbers, so one run gives the same history on the same day
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['Aigerim', 'Nursultan', 'Dana', 'Arman', 'Madina', 'Yerlan', 'Aruzhan', 'Daulet', 'Kamila', 'Timur',
  'Zhanna', 'Askar', 'Saule', 'Bekzat', 'Alina', 'Ruslan', 'Asel', 'Dias', 'Malika', 'Olzhas'];
const LAST = ['Seitkali', 'Abenov', 'Zhumabekova', 'Omarov', 'Iskakova', 'Tulegenov', 'Sarsenbayeva', 'Nurlanov',
  'Kassymova', 'Akhmetov', 'Bekova', 'Mukhamedzhanov', 'Ospanova', 'Karimov', 'Utepova'];
const MOBILE = ['701', '702', '705', '707', '708', '747', '771', '775', '776', '777', '778'];

const isoDate = (ms) => new Date(ms).toISOString().slice(0, 10);

async function main() {
  const carsFile = path.join(DATA, 'cars.json');
  const cars = JSON.parse(await fs.readFile(carsFile, 'utf8'));
  const today = Date.parse(isoDate(Date.now()));
  const rand = random(today / DAY);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const between = (min, max) => min + Math.floor(rand() * (max - min + 1));

  // Cheaper cars are booked more often
  const weight = (car) => (car.category === 'luxury' ? 1 : car.category === 'economy' ? 4 : 2.5);
  const busyUntil = new Map(cars.map((c) => [c.id, 0]));
  const rentals = [];

  for (let back = DAYS_BACK - 1; back >= 0; back -= 1) {
    const day = today - back * DAY;
    const weekday = new Date(day).getUTCDay(); // 5 Friday, 6 Saturday, 0 Sunday
    const count = weekday === 5 || weekday === 6 ? between(4, 7) : weekday === 0 ? between(3, 5) : between(2, 5);

    for (let n = 0; n < count; n += 1) {
      const startIn = between(0, 2);
      const from = day + startIn * DAY;
      const free = cars.filter((c) => busyUntil.get(c.id) <= from);
      if (!free.length) break;
      // weighted choice among the free cars
      let ticket = rand() * free.reduce((s, c) => s + weight(c), 0);
      const car = free.find((c) => (ticket -= weight(c)) < 0) ?? free.at(-1);
      let days = rand() < 0.1 ? between(7, 12) : between(1, 4);
      // Only the last three days' bookings may still be running, so today has free cars to book
      if (back > 2 && from < today && from + days * DAY > today) days = Math.max(1, Math.round((today - from) / DAY));
      const rentedNow = [...busyUntil.values()].filter((until) => until > today).length;
      // keep three cars for bookings made today
      if (from + days * DAY > today && rentedNow >= (back === 0 ? MAX_RENTED_NOW : MAX_RENTED_NOW - 3)) {
        if (from >= today) continue; // fleet is full for today: no new booking
        days = Math.max(1, Math.round((today - from) / DAY)); // ends today instead
      }
      const to = from + days * DAY;
      busyUntil.set(car.id, to);

      const name = checkName(`${pick(FIRST)} ${pick(LAST)}`);
      let phone;
      do phone = checkPhone(`+7 ${pick(MOBILE)} ${between(200, 999)} ${between(10, 99)} ${between(10, 99)}`);
      while (phone.error);

      const delivery = rand() < 0.3;
      const hour = between(8, 21);
      const createdAt = new Date(day + hour * 3_600_000 + between(0, 59) * 60_000);
      const booking = { from: isoDate(from), to: isoDate(to), delivery, customerName: name.value, phone: phone.value };
      const ended = to <= today;
      rentals.push({
        id: randomUUID(),
        carId: car.id,
        car: `${car.brand} ${car.model}`,
        pricePerDay: car.pricePerDay,
        ...booking,
        ...priceFor(car.pricePerDay, booking.from, booking.to, delivery),
        status: ended ? 'returned' : 'active',
        createdAt: createdAt.toISOString(),
        ...(ended ? { returnedAt: new Date(to + 10 * 3_600_000).toISOString() } : {}),
      });
    }
  }

  // A car is available unless one of these bookings is still running
  const active = new Map(rentals.filter((r) => r.status === 'active').map((r) => [r.carId, r]));
  for (const car of cars) {
    const r = active.get(car.id);
    car.available = !r;
    if (r) car.rentedUntil = r.to;
    else delete car.rentedUntil;
  }

  await fs.writeFile(path.join(DATA, 'rentals.json'), `${JSON.stringify(rentals, null, 2)}\n`);
  await fs.writeFile(carsFile, `${JSON.stringify(cars, null, 2)}\n`);
  console.log(`${rentals.length} bookings over ${DAYS_BACK} days, ${active.size} cars rented right now`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
