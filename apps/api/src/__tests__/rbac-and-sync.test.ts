import test from 'node:test';
import assert from 'node:assert/strict';
import {
  StockMovementReason,
  SyncOperation,
  UserRole,
  generateUuidV7,
} from '@raingutters/shared';
import { buildApp } from '../app.js';
import { signAccessToken } from '../modules/auth/token.service.js';
import { createMockPrismaState } from './mockPrisma.js';

test('RBAC blocks SALES from admin endpoints and sync/push handles idempotency, relative stock deltas, version conflicts and redacted pull', async () => {
  const { state, prisma } = createMockPrismaState();

  const salesUserId = generateUuidV7();
  const device1Id = generateUuidV7();
  const device2Id = generateUuidV7();
  const branchId = generateUuidV7();
  const productId = generateUuidV7();
  const stockItemId = generateUuidV7();
  const orderId = generateUuidV7();

  state.stockItems.push({
    id: stockItemId,
    branchId,
    productId,
    variantKey: 'BASE',
    qtyOnHand: 20,
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  });

  state.orders.push({
    id: orderId,
    documentNumber: 'INV-000100',
    documentType: 'INVOICE',
    paymentStatus: 'UNPAID',
    subtotal: 100,
    version: 2,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  });

  // Seed a user update in changelog containing passwordHash to prove pull redacts it
  await prisma.syncChangelog.create({
    data: {
      entityType: 'users',
      entityId: salesUserId,
      operation: SyncOperation.UPSERT,
      payload: {
        id: salesUserId,
        firstName: 'Jair',
        passwordHash: '$argon2id$SHOULD_NEVER_LEAK',
      },
      originDeviceId: null,
    },
  });

  const salesToken = await signAccessToken({
    userId: salesUserId,
    role: UserRole.SALES,
    deviceId: device1Id,
  });

  const app = buildApp({ prisma });
  try {
    // 1. RBAC: SALES cannot create a branch (403)
    const forbiddenBranch = await app.inject({
      method: 'POST',
      url: '/api/v1/branches',
      headers: { authorization: `Bearer ${salesToken}` },
      payload: { code: 'NEW-01', name: 'New Branch' },
    });
    assert.equal(forbiddenBranch.statusCode, 403);

    // 2. Sync Push: two offline stock deltas (-5 from PC1, -3 from PC2) + idempotent replay + version conflict
    const op1 = generateUuidV7();
    const op2 = generateUuidV7();
    const opConflict = generateUuidV7();

    const push1 = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      headers: { authorization: `Bearer ${salesToken}` },
      payload: {
        deviceId: device1Id,
        operations: [
          {
            operationId: op1,
            entityType: 'stock_items',
            entityId: stockItemId,
            operation: SyncOperation.STOCK_DELTA,
            payload: {
              stockItemId,
              branchId,
              productId,
              deltaQty: -5,
              reason: StockMovementReason.SALE_ORDER,
              idempotencyKey: `sale:${op1}`,
            },
            createdAt: new Date().toISOString(),
          },
          {
            operationId: op2,
            entityType: 'stock_items',
            entityId: stockItemId,
            operation: SyncOperation.STOCK_DELTA,
            payload: {
              stockItemId,
              branchId,
              productId,
              deltaQty: -3,
              reason: StockMovementReason.SALE_ORDER,
              idempotencyKey: `sale:${op2}`,
            },
            createdAt: new Date().toISOString(),
          },
          {
            operationId: opConflict,
            entityType: 'orders',
            entityId: orderId,
            operation: SyncOperation.UPSERT,
            expectedVersion: 1, // server has version 2
            payload: { subtotal: 250 },
            createdAt: new Date().toISOString(),
          },
        ],
      },
    });

    assert.equal(push1.statusCode, 200);
    const push1Body = push1.json() as {
      results: Array<{
        operationId: string;
        status: string;
        serverVersion?: number;
      }>;
      serverSeq: number;
    };
    assert.equal(push1Body.results[0]!.status, 'APPLIED');
    assert.equal(push1Body.results[1]!.status, 'APPLIED');
    assert.equal(push1Body.results[2]!.status, 'CONFLICT');
    assert.equal(push1Body.results[2]!.serverVersion, 2);

    // Stock accumulated cleanly from 20 -> 15 -> 12
    assert.equal(state.stockItems[0]!.qtyOnHand, 12);

    // 3. Replaying op1 is idempotent (ALREADY_APPLIED) and does not double-deduct stock
    const pushReplay = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/push',
      headers: { authorization: `Bearer ${salesToken}` },
      payload: {
        deviceId: device2Id,
        operations: [
          {
            operationId: op1,
            entityType: 'stock_items',
            entityId: stockItemId,
            operation: SyncOperation.STOCK_DELTA,
            payload: {
              stockItemId,
              branchId,
              productId,
              deltaQty: -5,
              reason: StockMovementReason.SALE_ORDER,
              idempotencyKey: `sale:${op1}`,
            },
            createdAt: new Date().toISOString(),
          },
        ],
      },
    });
    assert.equal(pushReplay.statusCode, 200);
    assert.equal(pushReplay.json().results[0].status, 'ALREADY_APPLIED');
    assert.equal(state.stockItems[0]!.qtyOnHand, 12);

    // 4. Sync Pull returns incremental changes and NEVER exposes passwordHash
    const pullRes = await app.inject({
      method: 'GET',
      url: '/api/v1/sync/pull?since_seq=0&limit=50',
      headers: { authorization: `Bearer ${salesToken}` },
    });
    assert.equal(pullRes.statusCode, 200);
    const pullBody = pullRes.json() as {
      lastSeq: number;
      hasMore: boolean;
      changes: Array<{
        entityType: string;
        payload: Record<string, unknown>;
      }>;
    };
    assert.equal(pullBody.hasMore, false);
    assert.ok(pullBody.changes.length >= 5);

    const userChange = pullBody.changes.find((c) => c.entityType === 'users');
    assert.ok(userChange);
    assert.equal(userChange.payload.passwordHash, undefined);
    assert.equal(userChange.payload.firstName, 'Jair');
  } finally {
    await app.close();
  }
});

test('POST /api/v1/sync/seed-changelog enforces ADMIN RBAC, redacts passwordHash, and is idempotent', async () => {
  const { state, prisma } = createMockPrismaState();

  const adminId = generateUuidV7();
  const salesId = generateUuidV7();
  const branchId = generateUuidV7();
  const orderId = generateUuidV7();
  const deviceId = generateUuidV7();

  state.branches.push({
    id: branchId,
    code: 'SUR63',
    name: 'Sur 63',
    isActive: true,
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  });

  state.users.push({
    id: adminId,
    firstName: 'Admin',
    lastName: 'Root',
    email: 'admin@test.local',
    username: 'admin',
    passwordHash: '$argon2id$SECRET_HASH_MUST_BE_REDACTED',
    passwordAlgo: 'ARGON2ID',
    role: UserRole.ADMIN,
    accountStatus: 'ACTIVE',
    isPreferred: false,
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  });

  state.orders.push({
    id: orderId,
    documentNumber: 'INV-000500',
    documentType: 'INVOICE',
    paymentStatus: 'PAID',
    subtotal: 250,
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  });

  const salesToken = await signAccessToken({
    userId: salesId,
    role: UserRole.SALES,
    deviceId,
  });
  const adminToken = await signAccessToken({
    userId: adminId,
    role: UserRole.ADMIN,
    deviceId,
  });

  const app = buildApp({ prisma });
  try {
    // SALES cannot trigger seed-changelog
    const forbidden = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/seed-changelog',
      headers: { authorization: `Bearer ${salesToken}` },
    });
    assert.equal(forbidden.statusCode, 403);

    // ADMIN seeds initial changelog cleanly
    const firstSeed = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/seed-changelog',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(firstSeed.statusCode, 200);
    const firstBody = firstSeed.json() as {
      seeded: boolean;
      totalEvents: number;
      counts: Record<string, number>;
    };
    assert.equal(firstBody.seeded, true);
    assert.equal(firstBody.totalEvents, 3);
    assert.equal(firstBody.counts.branches, 1);
    assert.equal(firstBody.counts.users, 1);
    assert.equal(firstBody.counts.orders, 1);

    // Verify passwordHash is stripped in syncChangelog
    const userLog = state.syncChangelog.find((c) => c.entityType === 'users');
    assert.ok(userLog);
    assert.equal(userLog.payload.passwordHash, undefined);
    assert.equal(userLog.payload.firstName, 'Admin');

    // Second call is a no-op (idempotent)
    const secondSeed = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/seed-changelog',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(secondSeed.statusCode, 200);
    const secondBody = secondSeed.json() as {
      seeded: boolean;
      totalEvents: number;
    };
    assert.equal(secondBody.seeded, false);
    assert.equal(secondBody.totalEvents, 3);
  } finally {
    await app.close();
  }
});
