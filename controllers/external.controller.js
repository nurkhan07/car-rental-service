import * as externalService from '../services/external.service.js';

export async function models(req, res) {
  res.json(await externalService.findModels(req.externalQuery));
}
