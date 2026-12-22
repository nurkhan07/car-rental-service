// Reads .env into process.env. Imported first, before any file that needs these values.
import dotenv from 'dotenv';

dotenv.config({ quiet: true });
