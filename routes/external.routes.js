import { Router } from 'express';
import * as external from '../controllers/external.controller.js';
import { validateExternalQuery } from '../middleware/validate.js';
import { methodNotAllowed } from '../middleware/methodNotAllowed.js';

const router = Router();

router.route('/').get(validateExternalQuery, external.models).all(methodNotAllowed('GET'));

export default router;
