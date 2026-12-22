// Cars routes: only connect methods and paths to middleware and controller functions.
import { Router } from 'express';
import * as cars from '../controllers/cars.controller.js';
import { validateCar, validateCarQuery, validateId, validatePhoto, validateRental } from '../middleware/validate.js';
import { requireAdmin } from '../middleware/adminSession.js';
import { methodNotAllowed } from '../middleware/methodNotAllowed.js';

const router = Router();
router.param('id', validateId);

router.route('/')
  .get(validateCarQuery, cars.list)
  .post(requireAdmin, validateCar('create'), cars.create)
  .all(methodNotAllowed('GET, POST'));

// Must stay above "/:id", otherwise "stats" would be read as an id
router.route('/stats')
  .get(cars.stats)
  .all(methodNotAllowed('GET'));

router.route('/:id')
  .get(cars.getOne)
  .put(requireAdmin, validateCar('replace'), cars.replace)
  .patch(requireAdmin, validateCar('patch'), cars.patch)
  .delete(requireAdmin, cars.remove)
  .all(methodNotAllowed('GET, PUT, PATCH, DELETE'));

router.route('/:id/photo')
  .post(requireAdmin, validatePhoto, cars.uploadPhoto)
  .all(methodNotAllowed('POST'));

router.route('/:id/rent')
  .post(validateRental, cars.rent)
  .all(methodNotAllowed('POST'));

router.route('/:id/return')
  .post(requireAdmin, cars.returnCar)
  .all(methodNotAllowed('POST'));

export default router;
