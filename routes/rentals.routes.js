import { Router } from 'express';
import * as rentals from '../controllers/rentals.controller.js';
import { validateRentalQuery } from '../middleware/validate.js';
import { requireAdmin } from '../middleware/adminSession.js';
import { methodNotAllowed } from '../middleware/methodNotAllowed.js';

const router = Router();

router.route('/')
  .get(requireAdmin, validateRentalQuery, rentals.list)
  .all(methodNotAllowed('GET'));

export default router;
