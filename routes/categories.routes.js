import { Router } from 'express';
import * as categories from '../controllers/categories.controller.js';
import { methodNotAllowed } from '../middleware/methodNotAllowed.js';

const router = Router();

router.route('/').get(categories.list).all(methodNotAllowed('GET'));

export default router;
