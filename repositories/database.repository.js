// Queries about the database itself, not about one table.
import { pool } from '../config/db.js';

export async function currentTime() {
  const { rows } = await pool.query('SELECT NOW()');
  return rows[0].now;
}

// Runs several queries as one: either all of them are saved, or none.
export async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {}); // the connection may already be lost
    throw err;
  } finally {
    client.release();
  }
}
