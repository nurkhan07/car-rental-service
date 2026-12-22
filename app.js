// app.js: configures Express, middleware and routes. It does not start the server (server.js does).
import express from 'express';
import path from 'node:path';
import carsRoutes from './routes/cars.routes.js';
import rentalsRoutes from './routes/rentals.routes.js';
import categoriesRoutes from './routes/categories.routes.js';
import externalRoutes from './routes/external.routes.js';
import adminRoutes from './routes/admin.routes.js';
import { requestId } from './middleware/requestId.js';
import { logger } from './middleware/logger.js';
import { adminSession } from './middleware/adminSession.js';
import { apiNotFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundPage, carPage, adminPage } from './controllers/pages.controller.js';
import { PHOTO_DIR } from './repositories/photos.repository.js';

const PUBLIC_DIR = path.join(import.meta.dirname, 'public');

const app = express();
app.disable('x-powered-by');

app.use(requestId);
app.use(logger);
app.use(adminSession);
// A body with a photo inside can be up to about 4 MB (3 MB of image in base64)
app.use(express.json({ limit: '5mb' }));

app.use('/api/cars', carsRoutes);
app.use('/api/rentals', rentalsRoutes);
app.use('/api/categories', categoriesRoutes);
app.use('/api/external', externalRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', apiNotFound);

// Pages and files: /cars serves public/cars.html, /style.css serves public/style.css, and so on
app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));
app.get('/cars/:id', carPage);
app.get('/admin', adminPage);
// Old addresses of the staff pages
app.get(['/dashboard', '/add-car'], (req, res) => res.redirect('/admin'));
app.use('/photos', express.static(PHOTO_DIR));
app.use(notFoundPage);

app.use(errorHandler);

export default app;
