// Admin service: checks the code and keeps the list of open sessions. No req or res here.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { UnauthorizedError, TooManyRequestsError, ValidationError } from '../utils/errors.js';

const ADMIN_CODE = process.env.ADMIN_CODE || '1234';
export const SESSION_MS = 8 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const BLOCK_MS = 60 * 1000;

// Kept in memory: after a server restart the admin enters the code again.
const sessions = new Map(); // token -> time when it ends
const attempts = new Map(); // address -> { wrong, blockedUntil }

const hash = (text) => createHash('sha256').update(text).digest();

export function login(code, address) {
  if (typeof code !== 'string' || !code.trim()) {
    throw new ValidationError([{ field: 'code', message: 'Enter the admin code' }]);
  }
  const now = Date.now();
  const tries = attempts.get(address) ?? { wrong: 0, blockedUntil: 0 };
  if (tries.blockedUntil > now) {
    throw new TooManyRequestsError(`Too many wrong codes. Try again in ${Math.ceil((tries.blockedUntil - now) / 1000)} s`);
  }

  // Equal-length hashes let timingSafeEqual hide how many characters matched.
  if (!timingSafeEqual(hash(code.trim()), hash(ADMIN_CODE))) {
    tries.wrong += 1;
    if (tries.wrong >= MAX_ATTEMPTS) {
      tries.wrong = 0;
      tries.blockedUntil = now + BLOCK_MS;
    }
    attempts.set(address, tries);
    throw new UnauthorizedError('Wrong admin code');
  }

  attempts.delete(address);
  for (const [token, endsAt] of sessions) if (endsAt <= now) sessions.delete(token);
  const token = randomBytes(32).toString('hex');
  sessions.set(token, now + SESSION_MS);
  return token;
}

export function isActive(token) {
  return (sessions.get(token) ?? 0) > Date.now();
}

export function logout(token) {
  sessions.delete(token);
}
