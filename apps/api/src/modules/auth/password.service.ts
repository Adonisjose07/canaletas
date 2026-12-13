import { randomBytes, timingSafeEqual } from 'node:crypto';
import { argon2idAsync } from '@noble/hashes/argon2';
import bcrypt from 'bcryptjs';
import { PasswordAlgo } from '@raingutters/shared';

const ARGON2_M = 19456; // 19 MiB (OWASP minimum recommendation)
const ARGON2_T = 2;
const ARGON2_P = 1;
const ARGON2_DKLEN = 32;

function toUnpaddedBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64').replace(/=+$/, '');
}

function fromUnpaddedBase64(b64: string): Buffer {
  return Buffer.from(b64, 'base64');
}

export async function hashPasswordArgon2id(plain: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await argon2idAsync(plain, salt, {
    m: ARGON2_M,
    t: ARGON2_T,
    p: ARGON2_P,
    dkLen: ARGON2_DKLEN,
  });

  return `$argon2id$v=19$m=${ARGON2_M},t=${ARGON2_T},p=${ARGON2_P}$${toUnpaddedBase64(salt)}$${toUnpaddedBase64(derived)}`;
}

async function verifyArgon2idPhc(
  plain: string,
  phcHash: string,
): Promise<boolean> {
  const parts = phcHash.split('$');
  // Expected: ['', 'argon2id', 'v=19', 'm=...,t=...,p=...', '<salt>', '<hash>']
  if (parts.length !== 6 || parts[1] !== 'argon2id') {
    return false;
  }

  const paramPart = parts[3] ?? '';
  const saltPart = parts[4] ?? '';
  const hashPart = parts[5] ?? '';

  const params = new Map<string, number>();
  for (const item of paramPart.split(',')) {
    const [k, v] = item.split('=');
    if (k && v) {
      const parsed = Number.parseInt(v, 10);
      if (Number.isFinite(parsed)) params.set(k, parsed);
    }
  }

  const m = params.get('m');
  const t = params.get('t');
  const p = params.get('p');
  if (!m || !t || !p) return false;

  const salt = fromUnpaddedBase64(saltPart);
  const expectedHash = fromUnpaddedBase64(hashPart);
  if (salt.length === 0 || expectedHash.length === 0) return false;

  const derived = await argon2idAsync(plain, salt, {
    m,
    t,
    p,
    dkLen: expectedHash.length,
  });

  if (derived.length !== expectedHash.length) return false;
  return timingSafeEqual(derived, expectedHash);
}

export interface PasswordVerifyResult {
  valid: boolean;
  needsRehash: boolean;
}

export async function verifyPassword(
  plain: string,
  storedHash: string,
  _algo?: PasswordAlgo | string,
): Promise<PasswordVerifyResult> {
  if (!plain || !storedHash) {
    return { valid: false, needsRehash: false };
  }

  if (storedHash.startsWith('$argon2id$')) {
    const valid = await verifyArgon2idPhc(plain, storedHash);
    return { valid, needsRehash: false };
  }

  if (
    storedHash.startsWith('$2y$') ||
    storedHash.startsWith('$2b$') ||
    storedHash.startsWith('$2a$')
  ) {
    const normalizedHash = storedHash.startsWith('$2y$')
      ? `$2b$${storedHash.slice(4)}`
      : storedHash;
    const valid = await bcrypt.compare(plain, normalizedHash);
    return { valid, needsRehash: valid };
  }

  return { valid: false, needsRehash: false };
}
