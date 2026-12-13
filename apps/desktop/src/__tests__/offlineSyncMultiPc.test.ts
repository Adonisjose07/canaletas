import test from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import {
  AccountStatus,
  OrderDocumentType,
  OrderPaymentStatus,
  PasswordAlgo,
  UserRole,
  legacyUuid,
} from '@raingutters/shared';
import { buildApp } from '../../../api/src/app.js';
import { hashPasswordArgon2id } from '../../../api/src/modules/auth/password.service.js';
import { createMockPrismaState } from '../../../api/src/__tests__/mockPrisma.js';
import { AuthClient, type FetchLike } from '../services/auth/authClient.js';
import { NodeSqliteDb } from '../services/db/nodeSqliteDb.js';
import { SqliteRepository } from '../services/db/repository.js';
import type {
  AppSettingEntity,
  OrderEntity,
  StockItemEntity,
} from '../services/db/types.js';
import { SyncEngine } from '../services/sync/syncEngine.js';

function createInjectFetch(app: FastifyInstance): FetchLike {
  return async (input, init) => {
    const rawUrl = typeof input === 'string' ? input : input.toString();
    const url = new URL(rawUrl);
    const method = (init?.method ?? 'GET') as
      | 'GET'
      | 'POST'
      | 'PATCH'
      | 'PUT'
      | 'DELETE'
      | 'OPTIONS';
    const headers: Record<string, string> = {};
    if (init?.headers && typeof init.headers === 'object') {
      for (const [k, v] of Object.entries(init.headers)) {
        if (typeof v === 'string') headers[k] = v;
      }
    }

    const res = await app.inject({
      method,
      url: `${url.pathname}${url.search}`,
      headers,
      payload: typeof init?.body === 'string' ? init.body : undefined,
    });

    return new Response(res.body, {
      status: res.statusCode,
      headers: res.headers as Record<string, string>,
    });
  };
}

test('Multi-PC Offline Sync: concurrent stock deltas accumulate, temp codes resolve, optimistic conflict detected & resolved, and RBAC enforced', async () => {
  process.env.JWT_ACCESS_SECRET = 'test-access-secret-min-32-chars-long-ok';
  process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-min-32-chars-long-ok';

  const { state, prisma } = createMockPrismaState();
  const now = new Date();

  const adminId = legacyUuid('users', 1);
  const salesId = legacyUuid('users', 2);
  const branchId = legacyUuid('branches', 1);
  const productId = legacyUuid('products', 1);
  const stockItemId = legacyUuid('stock_items', 1);
  const settingsId = legacyUuid('app_settings', 1);

  const adminHash = await hashPasswordArgon2id('AdminPass123!');
  const salesHash = await hashPasswordArgon2id('SalesPass123!');

  state.users.push(
    {
      id: adminId,
      firstName: 'Admin',
      lastName: 'Tester',
      email: 'admin@test.local',
      phone: '555-0100',
      username: 'admin',
      passwordHash: adminHash,
      passwordAlgo: PasswordAlgo.ARGON2ID,
      role: UserRole.ADMIN,
      accountStatus: AccountStatus.ACTIVE,
      isPreferred: false,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
    {
      id: salesId,
      firstName: 'Sales',
      lastName: 'Tester',
      email: 'sales@test.local',
      phone: '555-0200',
      username: 'sales',
      passwordHash: salesHash,
      passwordAlgo: PasswordAlgo.ARGON2ID,
      role: UserRole.SALES,
      accountStatus: AccountStatus.ACTIVE,
      isPreferred: false,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
  );

  const seedBranch = {
    id: branchId,
    code: 'SUR63',
    name: 'Sur 63',
    isActive: true,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  state.branches.push(seedBranch);

  const seedProduct = {
    id: productId,
    sku: 'GUT-5',
    productType: 'PHYSICAL',
    name: 'Gutter 5" Test',
    slug: 'gutter-5-test',
    isActive: true,
    basePrice: 5.5,
    description: 'Test product',
    sortOrder: 1,
    isDecimal: true,
    isGutterFeet: true,
    copperRequest: false,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  state.products.push(seedProduct);

  const seedStock = {
    id: stockItemId,
    branchId,
    productId,
    variantKey: 'BASE',
    attributeValueIds: [],
    isOrphanedVariant: false,
    qtyOnHand: 100,
    qtyOnRoad: 0,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  state.stockItems.push(seedStock);

  const seedSettings = {
    id: settingsId,
    singletonKey: 'default',
    tax1Type: 'PERCENTAGE',
    tax1Value: 10.25,
    tax2Type: 'PERCENTAGE',
    tax2Value: 0,
    paymentFeePercent: 3,
    deliveryBaseFee: 60,
    deliveryExtraFee: 25,
    onlinePaymentEnabled: false,
    stripeEnabled: false,
    paypalEnabled: false,
    authorizenetEnabled: false,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  state.appSettings.push(seedSettings);

  // Seed initial sync_changelog in parent->child dependency order for initial pull
  const initialSeeds: Array<{ entityType: string; entity: Record<string, unknown> }> = [
    {
      entityType: 'users',
      entity: {
        id: adminId,
        firstName: 'Admin',
        lastName: 'Tester',
        email: 'admin@test.local',
        username: 'admin',
        passwordAlgo: PasswordAlgo.ARGON2ID,
        role: UserRole.ADMIN,
        accountStatus: AccountStatus.ACTIVE,
        isPreferred: false,
        isSuspectedSpam: false,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    },
    {
      entityType: 'users',
      entity: {
        id: salesId,
        firstName: 'Sales',
        lastName: 'Tester',
        email: 'sales@test.local',
        username: 'sales',
        passwordAlgo: PasswordAlgo.ARGON2ID,
        role: UserRole.SALES,
        accountStatus: AccountStatus.ACTIVE,
        isPreferred: false,
        isSuspectedSpam: false,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    },
    { entityType: 'branches', entity: seedBranch },
    { entityType: 'app_settings', entity: seedSettings },
    { entityType: 'products', entity: seedProduct },
    { entityType: 'stock_items', entity: seedStock },
  ];

  for (const s of initialSeeds) {
    state.syncChangelog.push({
      seq: state.nextSeq++,
      entityType: s.entityType,
      entityId: String(s.entity.id),
      operation: 'UPSERT',
      payload: s.entity,
      originDeviceId: null,
      createdAt: now,
    });
  }

  const app = buildApp({ prisma });
  const fetchFn = createInjectFetch(app);
  const authClient = new AuthClient(fetchFn);

  const pc1Db = new NodeSqliteDb(':memory:');
  const pc2Db = new NodeSqliteDb(':memory:');
  const pc1Repo = new SqliteRepository(pc1Db);
  const pc2Repo = new SqliteRepository(pc2Db);
  await pc1Repo.init();
  await pc2Repo.init();

  try {
    const pc1Session = await authClient.login('http://cloud.local', {
      identifier: 'admin',
      password: 'AdminPass123!',
      deviceName: 'PC-1',
      platform: 'windows',
    });
    const pc2Session = await authClient.login('http://cloud.local', {
      identifier: 'sales',
      password: 'SalesPass123!',
      deviceName: 'PC-2',
      platform: 'windows',
    });

    await pc1Repo.updateSyncState({ deviceId: pc1Session.deviceId });
    await pc2Repo.updateSyncState({ deviceId: pc2Session.deviceId });

    const pc1Sync = new SyncEngine({
      repo: pc1Repo,
      authClient,
      fetchFn,
      session: pc1Session,
    });
    const pc2Sync = new SyncEngine({
      repo: pc2Repo,
      authClient,
      fetchFn,
      session: pc2Session,
    });

    // Both PCs perform initial pull
    await pc1Sync.pullChanges();
    await pc2Sync.pullChanges();

    const pc1InitialStock = await pc1Repo.getEntityById<StockItemEntity>(
      'stock_items',
      stockItemId,
    );
    const pc2InitialStock = await pc2Repo.getEntityById<StockItemEntity>(
      'stock_items',
      stockItemId,
    );
    assert.equal(pc1InitialStock?.qtyOnHand, 100);
    assert.equal(pc2InitialStock?.qtyOnHand, 100);

    // ------------------------------------------------------------------------
    // Scenario A: Concurrent Offline Sales on PC-1 (-5) & PC-2 (-3)
    // ------------------------------------------------------------------------
    const pc1Sale = await pc1Repo.createOrderOffline({
      documentType: OrderDocumentType.INVOICE,
      paymentStatus: OrderPaymentStatus.UNPAID,
      createdByUserId: pc1Session.user.id,
      branchId,
      billingFirstName: 'Client',
      billingLastName: 'One',
      billingAddress: '100 First St',
      billingPostcode: '60629',
      billingPhone: '555-0001',
      subtotal: 27.5,
      taxAmount: 2.82,
      deliveryFee: 0,
      paymentFee: 0,
      grandTotal: 30.32,
      items: [
        {
          productId,
          quantity: 5,
          unitPrice: 5.5,
          lineTotal: 27.5,
          attributeValueIds: [],
          productSnapshot: { name: 'Gutter 5" Test' },
        },
      ],
    });
    assert.ok(pc1Sale.order.documentNumber.startsWith('OFF-'));

    const pc2Sale = await pc2Repo.createOrderOffline({
      documentType: OrderDocumentType.INVOICE,
      paymentStatus: OrderPaymentStatus.UNPAID,
      createdByUserId: pc2Session.user.id,
      branchId,
      billingFirstName: 'Client',
      billingLastName: 'Two',
      billingAddress: '200 Second St',
      billingPostcode: '60469',
      billingPhone: '555-0002',
      subtotal: 16.5,
      taxAmount: 1.69,
      deliveryFee: 0,
      paymentFee: 0,
      grandTotal: 18.19,
      items: [
        {
          productId,
          quantity: 3,
          unitPrice: 5.5,
          lineTotal: 16.5,
          attributeValueIds: [],
          productSnapshot: { name: 'Gutter 5" Test' },
        },
      ],
    });
    assert.ok(pc2Sale.order.documentNumber.startsWith('OFF-'));

    // Local stock immediately reflects offline sales before sync
    assert.equal(
      (await pc1Repo.getEntityById<StockItemEntity>('stock_items', stockItemId))
        ?.qtyOnHand,
      95,
    );
    assert.equal(
      (await pc2Repo.getEntityById<StockItemEntity>('stock_items', stockItemId))
        ?.qtyOnHand,
      97,
    );

    // PC-1 syncs first, then PC-2 syncs, then PC-1 pulls PC-2's changes
    const res1 = await pc1Sync.syncNow();
    assert.equal(res1.appliedCount, 3); // order + order_item + stock_delta
    assert.equal(res1.conflictCount, 0);

    const res2 = await pc2Sync.syncNow();
    assert.equal(res2.appliedCount, 3);
    assert.equal(res2.conflictCount, 0);

    await pc1Sync.pullChanges();

    // Server & BOTH PCs must now agree on exact accumulated balance: 100 - 5 - 3 = 92
    const serverStock = state.stockItems.find((s) => s.id === stockItemId);
    assert.equal(serverStock?.qtyOnHand, 92);

    const pc1StockAfter = await pc1Repo.getEntityById<StockItemEntity>(
      'stock_items',
      stockItemId,
    );
    const pc2StockAfter = await pc2Repo.getEntityById<StockItemEntity>(
      'stock_items',
      stockItemId,
    );
    assert.equal(pc1StockAfter?.qtyOnHand, 92);
    assert.equal(pc2StockAfter?.qtyOnHand, 92);

    // Both offline temp numbers must now be permanent INV-... numbers locally & on server
    const pc1OrderSynced = await pc1Repo.getEntityById<OrderEntity>(
      'orders',
      pc1Sale.order.id,
    );
    const pc2OrderSynced = await pc2Repo.getEntityById<OrderEntity>(
      'orders',
      pc2Sale.order.id,
    );
    assert.ok(pc1OrderSynced?.documentNumber.startsWith('INV-'));
    assert.ok(pc2OrderSynced?.documentNumber.startsWith('INV-'));

    // ------------------------------------------------------------------------
    // Scenario B: Optimistic Locking Conflict & Resolution
    // ------------------------------------------------------------------------
    // PC-1 edits PC-1's order (v1 -> v2) and syncs BEFORE PC-2 pulls v2
    await pc1Repo.saveEntityLocalAndEnqueue<OrderEntity>(
      'orders',
      { id: pc1Sale.order.id, checkoutNotes: 'Updated on PC-1' },
      false,
      pc1OrderSynced!.version,
    );
    const syncV2 = await pc1Sync.syncNow();
    assert.equal(syncV2.appliedCount, 1);

    // PC-2 still holds v1 locally and edits the same order offline
    const pc2CopyV1 = await pc2Repo.getEntityById<OrderEntity>(
      'orders',
      pc1Sale.order.id,
    );
    assert.equal(pc2CopyV1?.version, 1);

    await pc2Repo.saveEntityLocalAndEnqueue<OrderEntity>(
      'orders',
      { id: pc1Sale.order.id, checkoutNotes: 'Conflicting edit on PC-2' },
      false,
      1,
    );

    const conflictSync = await pc2Sync.syncNow();
    assert.equal(conflictSync.conflictCount, 1);

    const conflicts = await pc2Repo.listConflicts();
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0]!.serverVersion, 2);
    assert.equal(
      conflicts[0]!.serverRecord.checkoutNotes,
      'Updated on PC-1',
    );

    // Resolve conflict keeping server version
    await pc2Sync.resolveConflict(conflicts[0]!.operationId, 'KEEP_SERVER');
    assert.equal((await pc2Repo.listConflicts()).length, 0);
    const resolvedOrder = await pc2Repo.getEntityById<OrderEntity>(
      'orders',
      pc1Sale.order.id,
    );
    assert.equal(resolvedOrder?.checkoutNotes, 'Updated on PC-1');
    assert.equal(resolvedOrder?.version, 2);

    // ------------------------------------------------------------------------
    // Scenario C: RBAC Enforcement (SALES cannot modify app_settings via sync)
    // ------------------------------------------------------------------------
    await pc2Repo.saveEntityLocalAndEnqueue<AppSettingEntity>(
      'app_settings',
      { id: settingsId, tax1Value: 0 },
      false,
      1,
    );
    const rbacSync = await pc2Sync.syncNow();
    assert.equal(rbacSync.failedCount, 1);
    const failedCounts = await pc2Repo.getOutboxCounts();
    assert.equal(failedCounts.failed, 1);
  } finally {
    await pc1Db.close();
    await pc2Db.close();
    await app.close();
  }
});
