// Rentals controller
import * as rentalsService from '../services/rentals.service.js';

export async function list(req, res) {
  res.json(await rentalsService.list(req.listQuery));
}
