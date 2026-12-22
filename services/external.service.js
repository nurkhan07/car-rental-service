// External API: NHTSA vPIC, a free list of car makes and models (vpic.nhtsa.dot.gov/api).
import { NotFoundError, BadGatewayError } from '../utils/errors.js';

const MAX_MODELS = 100; // "to" alone matches thousands of models
const TIMEOUT_MS = 8000;

export async function findModels(query) {
  let results;
  try {
    const url = `${process.env.CARS_API_URL}/vehicles/GetModelsForMake/${encodeURIComponent(query)}?format=json`;
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`status ${response.status}`);
    results = (await response.json()).Results;
    if (!Array.isArray(results)) throw new Error('no Results in the answer');
  } catch (err) {
    throw new BadGatewayError('The car models service is not available right now, try again later', err);
  }
  if (results.length === 0) throw new NotFoundError(`No car models found for "${query}"`);

  // Only the fields the page shows, not the whole answer
  const data = results
    .map((r) => ({ make: r.Make_Name, model: r.Model_Name, modelId: r.Model_ID }))
    .sort((a, b) => a.make.localeCompare(b.make) || a.model.localeCompare(b.model))
    .slice(0, MAX_MODELS);
  return { total: results.length, data };
}
