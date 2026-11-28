import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { test } from 'node:test';
import { noteAttempt, passwordMatches, readSessionToken } from './security.mjs';

function hash(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

test('password check accepts the matching secret and rejects the rest', () => {
  const stored = hash('Kuber@2026');
  assert.equal(passwordMatches('Kuber@2026', stored), true);
  assert.equal(passwordMatches('wrong-password', stored), false);
  assert.equal(passwordMatches('Kuber@2026', 'not-a-hash'), false);
  assert.equal(passwordMatches('Kuber@2026', ''), false);
});

test('session cookie is read from a mixed header', () => {
  assert.equal(readSessionToken('theme=light; kuber_session=abc123; other=1'), 'abc123');
  assert.equal(readSessionToken('kuber_session=ab%2Bcd'), 'ab+cd');
  assert.equal(readSessionToken(''), '');
  assert.equal(readSessionToken('kuber_session=%'), '');
});

test('attempt window blocks after the limit and then expires', () => {
  const map = new Map();
  const first = noteAttempt(map, '127.0.0.1:103900', 1_000, 60_000, 2);
  assert.equal(first.blocked, false);
  first.attempt.count = 2;
  assert.equal(noteAttempt(map, '127.0.0.1:103900', 2_000, 60_000, 2).blocked, true);
  assert.equal(noteAttempt(map, '127.0.0.1:103900', 70_000, 60_000, 2).blocked, false);
});
