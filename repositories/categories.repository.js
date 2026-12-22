// Categories repository: SQL for the table categories.
import { pool } from '../config/db.js';

const COLUMNS = 'id, name, title, description';

export async function findAll() {
  const { rows } = await pool.query(`SELECT ${COLUMNS} FROM categories ORDER BY id`);
  return rows;
}

export async function findById(id) {
  const { rows } = await pool.query(`SELECT ${COLUMNS} FROM categories WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function findByName(name) {
  const { rows } = await pool.query(`SELECT ${COLUMNS} FROM categories WHERE name = $1`, [name]);
  return rows[0] ?? null;
}
