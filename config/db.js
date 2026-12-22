// One pool of connections for all repositories.
import './env.js';
import pg from 'pg';

// By default pg returns NUMERIC as a string and DATE as a Date in the local time zone (a day off after JSON).
pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number);
pg.types.setTypeParser(pg.types.builtins.DATE, (text) => text); // '2026-12-24'

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000, // a stopped database gives an error, not an endless wait
});
pool.on('error', (err) => console.error('Database error:', err.message));
