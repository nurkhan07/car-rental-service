// Rentals routes
import { Router } from 'express';
import * as rentals from '../controllers/rentals.controller.js';
import { validateRentalQuery } from '../middleware/validate.js';
import { methodNotAllowed } from '../middleware/methodNotAllowed.js';

const router = Router();

router.route('/')
  .get(validateRentalQuery, rentals.list)
  .all(methodNotAllowed('GET'));

export default router;
