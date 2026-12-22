// `npm run db:setup`: creates the database if it does not exist, then runs schema.sql and seed.sql.
// `npm run db:reset`: the same, but first DELETES the old tables with everything in them.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { pool } from '../config/db.js';

const readSql = (name) => readFile(path.join(import.meta.dirname, name), 'utf8');

async function createDatabase() {
  const url = new URL(process.env.DATABASE_URL);
  const name = decodeURIComponent(url.pathname.slice(1));
  url.pathname = '/postgres'; // this database exists on every server
  const client = new pg.Client({ connectionString: url.href });
  await client.connect();
  try {
    await client.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`);
    console.log(`Database ${name} created`);
  } finally {
    await client.end();
  }
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is empty. Copy .env.example to .env and write your password there.');
  try {
    await pool.query('SELECT 1');
  } catch (err) {
    if (err.code !== '3D000') throw err; // 3D000: there is no such database
    await createDatabase();
  }
  if (process.argv.includes('--reset')) await pool.query('DROP TABLE IF EXISTS rentals, cars, categories');
  await pool.query(await readSql('schema.sql'));
  await pool.query(await readSql('seed.sql'));
  console.log('Tables created, 5 categories and 22 cars added');
}

const HINTS = {
  '28P01': 'Wrong password: check DATABASE_URL in .env',
  '42P07': 'The tables already exist, nothing was changed. To delete them and start again: npm run db:reset',
  ECONNREFUSED: 'PostgreSQL does not answer: start the service postgresql-x64-18',
};

main()
  .catch((err) => {
    console.error(HINTS[err.code] ?? (err.message || err.code));
    process.exitCode = 1;
  })
  .finally(() => pool.end());
