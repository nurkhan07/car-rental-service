// app.js: configures Express, middleware and routes. It does not start the server (server.js does).
import express from 'express';
import path from 'node:path';
import carsRoutes from './routes/cars.routes.js';
import rentalsRoutes from './routes/rentals.routes.js';
import { requestId } from './middleware/requestId.js';
import { logger } from './middleware/logger.js';
import { apiNotFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundPage, carPage } from './controllers/pages.controller.js';
import { PHOTO_DIR } from './repositories/photos.repository.js';

const PUBLIC_DIR = path.join(import.meta.dirname, 'public');

const app = express();
app.disable('x-powered-by');

app.use(requestId);
app.use(logger);
// A body with a photo inside can be up to about 4 MB (3 MB of image in base64)
app.use(express.json({ limit: '5mb' }));

// API
app.use('/api/cars', carsRoutes);
app.use('/api/rentals', rentalsRoutes);
app.use('/api', apiNotFound);

// Pages and files: /cars serves public/cars.html, /style.css serves public/style.css, and so on
app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));
app.get('/cars/:id', carPage);
app.use('/photos', express.static(PHOTO_DIR));
app.use(notFoundPage);

app.use(errorHandler);

export default app;
