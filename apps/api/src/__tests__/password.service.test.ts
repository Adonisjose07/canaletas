import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { PasswordAlgo } from '@raingutters/shared';
import {
  hashPasswordArgon2id,
  verifyPassword,
} from '../modules/auth/password.service.js';

test('hashPasswordArgon2id creates valid PHC string and verifies accurately', async () => {
  const hash = await hashPasswordArgon2id('RainGutters!2026');
  assert.ok(hash.startsWith('$argon2id$v=19$'));

  const ok = await verifyPassword('RainGutters!2026', hash, PasswordAlgo.ARGON2ID);
  assert.deepEqual(ok, { valid: true, needsRehash: false });

  const bad = await verifyPassword('WrongPassword', hash, PasswordAlgo.ARGON2ID);
  assert.deepEqual(bad, { valid: false, needsRehash: false });
});

test('verifyPassword validates Laravel $2y$ bcrypt hashes and requests transparent rehash', async () => {
  const bHash = await bcrypt.hash('LegacySecret99', 10);
  const laravelHash = `$2y$${bHash.slice(4)}`;

  const ok = await verifyPassword(
    'LegacySecret99',
    laravelHash,
    PasswordAlgo.BCRYPT_LEGACY,
  );
  assert.deepEqual(ok, { valid: true, needsRehash: true });

  const bad = await verifyPassword(
    'WrongSecret',
    laravelHash,
    PasswordAlgo.BCRYPT_LEGACY,
  );
  assert.deepEqual(bad, { valid: false, needsRehash: false });
});
