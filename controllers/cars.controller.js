// Cars controller: reads req, calls the service, sends the response. No file access, no business rules.
// Express 5 passes errors thrown in async handlers straight to the error handler.
import * as carsService from '../services/cars.service.js';
import * as rentalsService from '../services/rentals.service.js';

export async function list(req, res) {
  // req.listQuery was checked and converted by the validateCarQuery middleware
  res.json(await carsService.list(req.listQuery));
}

export async function stats(req, res) {
  const { rentals, ...forEveryone } = await carsService.stats();
  // Revenue and bookings are for the admin; the home page needs only the fleet numbers.
  res.json(req.isAdmin ? { ...forEveryone, rentals } : forEveryone);
}

export async function getOne(req, res) {
  res.json(await carsService.getById(req.params.id));
}

export async function create(req, res) {
  // req.validated is the cleaned body from validateCar('create')
  const car = await carsService.create(req.validated, req.validatedPhoto);
  res.status(201).json(car);
}

export async function replace(req, res) {
  res.json(await carsService.replace(req.params.id, req.validated));
}

export async function patch(req, res) {
  res.json(await carsService.patch(req.params.id, req.validated));
}

export async function remove(req, res) {
  await carsService.remove(req.params.id);
  res.status(204).end();
}

export async function uploadPhoto(req, res) {
  res.json(await carsService.setPhoto(req.params.id, req.validatedPhoto));
}

export async function rent(req, res) {
  res.status(201).json(await rentalsService.rent(req.params.id, req.validated));
}

export async function returnCar(req, res) {
  res.json(await rentalsService.returnCar(req.params.id));
}
