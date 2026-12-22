// Cars repository: SQL for the table cars. It knows nothing about HTTP; it returns plain objects, true/false or null.
import { pool } from '../config/db.js';

// Field in the API -> column in the table. Only these names can get into an INSERT or UPDATE.
const COLUMNS = {
  categoryId: 'category_id', brand: 'brand', model: 'model', year: 'year', plate: 'plate',
  transmission: 'transmission', seats: 'seats', pricePerDay: 'price_per_day', available: 'available',
  rentedUntil: 'rented_until', features: 'features', fuel: 'fuel', engine: 'engine', power: 'power',
  drive: 'drive', doors: 'doors', color: 'color', consumption: 'consumption', luggage: 'luggage',
  photo: 'photo', photoAuthor: 'photo_author', photoLicense: 'photo_license', photoSource: 'photo_source',
};
const SORT_COLUMNS = { price: 'c.price_per_day', year: 'c.year', brand: 'c.brand', seats: 'c.seats', added: 'c.added_at' };

const SELECT = `SELECT c.*, g.name AS category, g.title AS category_title
  FROM cars c JOIN categories g ON g.id = c.category_id`;

// Table row -> car for the API. Empty optional columns are left out.
function toCar(row) {
  const car = { id: row.id, category: row.category, categoryTitle: row.category_title, addedAt: row.added_at };
  for (const [field, column] of Object.entries(COLUMNS)) {
    if (row[column] !== null && !field.startsWith('photo')) car[field] = row[column];
  }
  if (row.photo) car.photo = row.photo;
  if (row.photo_author) car.photoCredit = { author: row.photo_author, license: row.photo_license, source: row.photo_source };
  return car;
}

// Builds WHERE from the filters. User values go only into `values`; the SQL text gets $1, $2...
function where({ category, brand, transmission, available, search }) {
  const conditions = [];
  const values = [];
  const add = (value, condition) => {
    values.push(value);
    conditions.push(condition(`$${values.length}`));
  };
  if (category) add(category, (p) => `g.name = ${p}`);
  if (brand) add(brand, (p) => `lower(c.brand) = lower(${p})`);
  if (transmission) add(transmission, (p) => `c.transmission = ${p}`);
  if (available !== undefined) add(available, (p) => `c.available = ${p}`);
  if (search) {
    // ILIKE ignores the case; % and _ typed by the user are searched as ordinary characters
    add(`%${search.replace(/[\\%_]/g, '\\$&')}%`, (p) => `(c.brand || ' ' || c.model ILIKE ${p} OR g.name ILIKE ${p}
      OR EXISTS (SELECT 1 FROM unnest(c.features) AS f WHERE f ILIKE ${p}))`);
  }
  return { sql: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', values };
}

export async function findAll() {
  const { rows } = await pool.query(`${SELECT} ORDER BY c.id`);
  return rows.map(toCar);
}

// One page of the filtered cars and how many cars match in total.
export async function findPage(filters, { sort, order, page, limit }) {
  const { sql, values } = where(filters);
  const total = await pool.query(`SELECT count(*)::int AS total FROM cars c JOIN categories g ON g.id = c.category_id ${sql}`, values);

  // A column name cannot be a $ parameter, so it is taken from our own list, never from the user's text.
  const orderBy = SORT_COLUMNS[sort] ? `${SORT_COLUMNS[sort]} ${order === 'desc' ? 'DESC' : 'ASC'}, c.id` : 'c.id';
  const n = values.length;
  const { rows } = await pool.query(
    `${SELECT} ${sql} ORDER BY ${orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`,
    [...values, limit, (page - 1) * limit]
  );
  return { cars: rows.map(toCar), total: total.rows[0].total };
}

export async function findById(id) {
  const { rows } = await pool.query(`${SELECT} WHERE c.id = $1`, [id]);
  return rows[0] ? toCar(rows[0]) : null;
}

const fieldsOf = (data) => Object.keys(COLUMNS).filter((field) => data[field] !== undefined);

// The saved row is joined with its category in the same query, so the answer already has the category name.
const withCategory = (command) => `WITH saved AS (${command} RETURNING *)
  SELECT saved.*, g.name AS category, g.title AS category_title
  FROM saved JOIN categories g ON g.id = saved.category_id`;

export async function create(data) {
  const fields = fieldsOf(data);
  const columns = fields.map((field) => COLUMNS[field]).join(', ');
  const params = fields.map((_, i) => `$${i + 1}`).join(', ');
  const { rows } = await pool.query(
    withCategory(`INSERT INTO cars (${columns}) VALUES (${params})`),
    fields.map((field) => data[field])
  );
  return toCar(rows[0]);
}

// Changes only the given fields; null empties an optional one. Returns the car, or null if there is no such id.
export async function update(id, changes) {
  const fields = fieldsOf(changes);
  const set = fields.map((field, i) => `${COLUMNS[field]} = $${i + 2}`).join(', ');
  const { rows } = await pool.query(
    withCategory(`UPDATE cars SET ${set} WHERE id = $1`),
    [id, ...fields.map((field) => changes[field])]
  );
  return rows[0] ? toCar(rows[0]) : null;
}

export async function remove(id) {
  const { rowCount } = await pool.query('DELETE FROM cars WHERE id = $1', [id]);
  return rowCount > 0;
}
