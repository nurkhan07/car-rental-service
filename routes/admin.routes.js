import { Router } from 'express';
import * as admin from '../controllers/admin.controller.js';
import { methodNotAllowed } from '../middleware/methodNotAllowed.js';

const router = Router();

router.route('/login').post(admin.login).all(methodNotAllowed('POST'));
router.route('/logout').post(admin.logout).all(methodNotAllowed('POST'));
router.route('/session').get(admin.session).all(methodNotAllowed('GET'));

export default router;
