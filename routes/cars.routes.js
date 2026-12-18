// Cars routes: only connect methods and paths to middleware and controller functions.
import { Router } from 'express';
import * as cars from '../controllers/cars.controller.js';
import { validateCar, validateCarQuery, validatePhoto, validateRental } from '../middleware/validate.js';
import { methodNotAllowed } from '../middleware/methodNotAllowed.js';

const router = Router();

router.route('/')
  .get(validateCarQuery, cars.list)
  .post(validateCar('create'), cars.create)
  .all(methodNotAllowed('GET, POST'));

// Must stay above "/:id", otherwise "stats" would be read as an id
router.route('/stats')
  .get(cars.stats)
  .all(methodNotAllowed('GET'));

router.route('/:id')
  .get(cars.getOne)
  .put(validateCar('replace'), cars.replace)
  .patch(validateCar('patch'), cars.patch)
  .delete(cars.remove)
  .all(methodNotAllowed('GET, PUT, PATCH, DELETE'));

router.route('/:id/photo')
  .post(validatePhoto, cars.uploadPhoto)
  .all(methodNotAllowed('POST'));

router.route('/:id/rent')
  .post(validateRental, cars.rent)
  .all(methodNotAllowed('POST'));

router.route('/:id/return')
  .post(cars.returnCar)
  .all(methodNotAllowed('POST'));

export default router;
