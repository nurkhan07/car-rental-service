// Rentals repository: SQL for the table rentals, and the car status that changes together with it.
import { pool } from '../config/db.js';
import { transaction } from './database.repository.js';

function toRental(row) {
  return {
    id: row.id,
    carId: row.car_id,
    car: row.car_name,
    pricePerDay: row.price_per_day,
    from: row.date_from,
    to: row.date_to,
    delivery: row.delivery,
    customerName: row.customer_name,
    phone: row.phone,
    days: row.days,
    base: row.base,
    discount: row.discount,
    deliveryPrice: row.delivery_price,
    total: row.total,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    ...(row.returned_at ? { returnedAt: row.returned_at.toISOString() } : {}),
  };
}

export async function findAll({ carId, status } = {}) {
  const conditions = [];
  const values = [];
  if (carId) conditions.push(`car_id = $${values.push(carId)}`);
  if (status) conditions.push(`status = $${values.push(status)}`);
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows } = await pool.query(`SELECT * FROM rentals ${where} ORDER BY created_at DESC, id DESC`, values);
  return rows.map(toRental);
}

async function insert(client, r) {
  const { rows } = await client.query(
    `INSERT INTO rentals (car_id, car_name, price_per_day, date_from, date_to, delivery, customer_name, phone,
       days, base, discount, delivery_price, total, status, created_at, returned_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, COALESCE($15, now()), $16)
     RETURNING *`,
    [r.carId, r.car, r.pricePerDay, r.from, r.to, r.delivery, r.customerName, r.phone,
      r.days, r.base, r.discount, r.deliveryPrice, r.total, r.status ?? 'active', r.createdAt, r.returnedAt]
  );
  return toRental(rows[0]);
}

// Takes the car and saves the booking together. Returns null if somebody has just taken this car.
export function book(rental) {
  return transaction(async (client) => {
    const taken = await client.query(
      'UPDATE cars SET available = false, rented_until = $2 WHERE id = $1 AND available',
      [rental.carId, rental.to]
    );
    return taken.rowCount ? insert(client, rental) : null;
  });
}

// Frees the car and closes its booking together. `freed` is false if the car was not rented.
export function giveBack(carId) {
  return transaction(async (client) => {
    const car = await client.query('UPDATE cars SET available = true, rented_until = NULL WHERE id = $1 AND NOT available', [carId]);
    const { rows } = await client.query(
      `UPDATE rentals SET status = 'returned', returned_at = now() WHERE car_id = $1 AND status = 'active' RETURNING *`,
      [carId]
    );
    return { freed: car.rowCount > 0, rental: rows[0] ? toRental(rows[0]) : null };
  });
}

// Used by `npm run seed:demo`: puts a new booking history in place of the old one and sets car statuses from it.
export function replaceAll(rentals) {
  return transaction(async (client) => {
    await client.query('DELETE FROM rentals');
    for (const rental of rentals) await insert(client, rental);
    await client.query(`UPDATE cars SET
      rented_until = (SELECT date_to FROM rentals WHERE car_id = cars.id AND status = 'active'),
      available = NOT EXISTS (SELECT 1 FROM rentals WHERE car_id = cars.id AND status = 'active')`);
  });
}
