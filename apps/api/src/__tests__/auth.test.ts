import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { AccountStatus, PasswordAlgo, UserRole, generateUuidV7 } from '@raingutters/shared';
import { buildApp } from '../app.js';
import { createMockPrismaState } from './mockPrisma.js';

test('login with legacy $2y$ bcrypt password transparently rehashes to Argon2id, rotates refresh tokens, detects reuse, and revokes device', async () => {
  const { state, prisma } = createMockPrismaState();
  const bHash = await bcrypt.hash('MyAdminPass!1', 10);
  const legacyHash = `$2y$${bHash.slice(4)}`;

  const adminId = generateUuidV7();
  state.users.push({
    id: adminId,
    firstName: 'Admin',
    lastName: 'User',
    email: 'admin@test.local',
    username: 'admin',
    passwordHash: legacyHash,
    passwordAlgo: PasswordAlgo.BCRYPT_LEGACY,
    role: UserRole.ADMIN,
    accountStatus: AccountStatus.ACTIVE,
    isPreferred: false,
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  });

  const app = buildApp({ prisma });
  try {
    // 1. Login with legacy bcrypt password
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        identifier: 'admin',
        password: 'MyAdminPass!1',
        deviceName: 'Office-PC-01',
        platform: 'windows',
        appVersion: '0.1.0',
      },
    });
    assert.equal(loginRes.statusCode, 200);
    const loginBody = loginRes.json() as {
      accessToken: string;
      refreshToken: string;
      user: { id: string; role: string };
      device: { id: string };
    };
    assert.ok(loginBody.accessToken.length > 20);
    assert.ok(loginBody.refreshToken.length > 20);

    // Verify transparent rehash to Argon2id occurred
    const storedUser = state.users.find((u) => u.id === adminId)!;
    assert.equal(storedUser.passwordAlgo, PasswordAlgo.ARGON2ID);
    assert.ok(storedUser.passwordHash?.startsWith('$argon2id$'));

    // 2. Refresh token rotates properly
    const refreshRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: loginBody.refreshToken },
    });
    assert.equal(refreshRes.statusCode, 200);
    const refreshBody = refreshRes.json() as {
      accessToken: string;
      refreshToken: string;
    };
    assert.notEqual(refreshBody.refreshToken, loginBody.refreshToken);

    // 3. Reusing old refresh token triggers reuse detection & revokes entire family
    const reuseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: loginBody.refreshToken },
    });
    assert.equal(reuseRes.statusCode, 401);
    assert.equal(reuseRes.json().error, 'REFRESH_TOKEN_REUSED');

    const rotatedStillValid = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: refreshBody.refreshToken },
    });
    assert.equal(rotatedStillValid.statusCode, 401);

    // 4. GET /api/v1/auth/me works with valid access token
    const meRes = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${refreshBody.accessToken}` },
    });
    assert.equal(meRes.statusCode, 200);
    const meBody = meRes.json() as {
      user: Record<string, unknown>;
      devices: Array<{ id: string }>;
    };
    assert.equal(meBody.user.passwordHash, undefined);
    assert.equal(meBody.devices.length, 1);

    // 5. Revoke device
    const revokeRes = await app.inject({
      method: 'POST',
      url: `/api/v1/auth/devices/${loginBody.device.id}/revoke`,
      headers: { authorization: `Bearer ${refreshBody.accessToken}` },
    });
    assert.equal(revokeRes.statusCode, 200);
    assert.ok(state.devices[0]!.revokedAt !== null);
  } finally {
    await app.close();
  }
});

test('login blocks QUARANTINED and CUSTOMER accounts with 403', async () => {
  const { state, prisma } = createMockPrismaState();
  const bHash = await bcrypt.hash('TestPass!123', 8);

  state.users.push(
    {
      id: generateUuidV7(),
      firstName: 'Bot',
      lastName: 'Spam',
      email: 'bot@spam.local',
      username: 'bot_spam',
      passwordHash: bHash,
      passwordAlgo: PasswordAlgo.BCRYPT_LEGACY,
      role: UserRole.CUSTOMER,
      accountStatus: AccountStatus.QUARANTINED,
      isPreferred: false,
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    },
    {
      id: generateUuidV7(),
      firstName: 'Store',
      lastName: 'Customer',
      email: 'buyer@shop.local',
      username: 'buyer_shop',
      passwordHash: bHash,
      passwordAlgo: PasswordAlgo.BCRYPT_LEGACY,
      role: UserRole.CUSTOMER,
      accountStatus: AccountStatus.ACTIVE,
      isPreferred: false,
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    },
  );

  const app = buildApp({ prisma });
  try {
    const botRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        identifier: 'bot_spam',
        password: 'TestPass!123',
        deviceName: 'PC',
        platform: 'windows',
      },
    });
    assert.equal(botRes.statusCode, 403);

    const custRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        identifier: 'buyer_shop',
        password: 'TestPass!123',
        deviceName: 'PC',
        platform: 'windows',
      },
    });
    assert.equal(custRes.statusCode, 403);
  } finally {
    await app.close();
  }
});
