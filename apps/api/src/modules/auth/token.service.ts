import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { UserRole } from '@raingutters/shared';
import { getEnvConfig } from '../../config/env.js';

export interface AccessTokenPayload {
  userId: string;
  role: UserRole;
  deviceId: string;
}

export async function signAccessToken(
  payload: AccessTokenPayload,
  secretOverride?: string,
): Promise<string> {
  const cfg = getEnvConfig();
  const secretKey = new TextEncoder().encode(
    secretOverride ?? cfg.jwtAccessSecret,
  );

  return new SignJWT({
    role: payload.role,
    deviceId: payload.deviceId,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime(`${cfg.accessTokenTtlSeconds}s`)
    .sign(secretKey);
}

export async function verifyAccessToken(
  token: string,
  secretOverride?: string,
): Promise<AccessTokenPayload> {
  const cfg = getEnvConfig();
  const secretKey = new TextEncoder().encode(
    secretOverride ?? cfg.jwtAccessSecret,
  );

  const { payload } = await jwtVerify(token, secretKey, {
    algorithms: ['HS256'],
  });

  const userId = payload.sub;
  const role = payload.role;
  const deviceId = payload.deviceId;

  if (
    typeof userId !== 'string' ||
    typeof role !== 'string' ||
    typeof deviceId !== 'string'
  ) {
    throw new Error('Invalid access token claims');
  }

  return {
    userId,
    role: role as UserRole,
    deviceId,
  };
}

export function hashRefreshToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function generateRefreshToken(): {
  rawToken: string;
  tokenHash: string;
} {
  const rawToken = randomBytes(48).toString('base64url');
  return {
    rawToken,
    tokenHash: hashRefreshToken(rawToken),
  };
}
