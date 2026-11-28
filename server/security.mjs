import { scryptSync, timingSafeEqual } from 'node:crypto';

// Fail closed. A broken stored hash is a rejection, not a server error.
export function passwordMatches(password, stored) {
  try {
    const [salt, digest] = String(stored ?? '').split(':');
    if (!salt || !digest) return false;
    const actual = scryptSync(String(password), salt, 64);
    const expected = Buffer.from(digest, 'hex');
    if (expected.length !== actual.length) return false;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function readSessionToken(cookieHeader) {
  if (!cookieHeader) return '';
  const part = String(cookieHeader).split(';').map((piece) => piece.trim()).find((piece) => piece.startsWith('kuber_session='));
  if (!part) return '';
  try {
    return decodeURIComponent(part.slice('kuber_session='.length));
  } catch {
    return '';
  }
}

// Shared window for login and password-help. The caller increments count on a real attempt.
export function noteAttempt(map, key, now, windowMs, limit) {
  let attempt = map.get(key);
  if (!attempt || attempt.until < now) {
    attempt = { count: 0, until: now + windowMs };
    map.set(key, attempt);
  }
  if (map.size > 4000) {
    for (const [storedKey, stored] of map) {
      if (stored.until < now) map.delete(storedKey);
    }
  }
  return { blocked: attempt.count >= limit, attempt };
}
