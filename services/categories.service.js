import * as categoriesRepo from '../repositories/categories.repository.js';

export function list() {
  return categoriesRepo.findAll();
}
