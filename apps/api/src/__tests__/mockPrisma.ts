import type { PrismaClient } from '@raingutters/database';

export interface MockUserRecord {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone?: string | null;
  username: string | null;
  passwordHash: string | null;
  passwordAlgo: string;
  role: string;
  accountStatus: string;
  isPreferred: boolean;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  lastModifiedByDeviceId?: string | null;
}

export interface MockDeviceRecord {
  id: string;
  userId: string;
  deviceName: string;
  platform: string;
  appVersion: string | null;
  lastSyncSeq: bigint;
  lastSeenAt: Date | null;
  revokedAt: Date | null;
}

export interface MockRefreshTokenRecord {
  id: string;
  userId: string;
  deviceId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedByTokenId: string | null;
}

export interface MockStockItemRecord {
  id: string;
  branchId: string;
  productId: string;
  variantKey: string;
  qtyOnHand: number;
  version: number;
  lastModifiedByDeviceId?: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface MockStockMovementRecord {
  id: string;
  stockItemId: string;
  branchId: string;
  productId: string;
  deltaQty: number;
  balanceAfter: number;
  reason: string;
  idempotencyKey: string;
  createdAt: Date;
}

export interface MockOrderRecord {
  id: string;
  documentNumber: string;
  documentType: string;
  paymentStatus: string;
  subtotal: number;
  version: number;
  lastModifiedByDeviceId?: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  [key: string]: unknown;
}

export interface MockDumpsterRecord {
  id: string;
  address: string;
  paymentStatus: string;
  trailerServicePrice: number;
  totalAmount: number | null;
  version: number;
  deletedAt: Date | null;
}

export interface MockChangelogRecord {
  seq: bigint;
  entityType: string;
  entityId: string;
  operation: string;
  payload: Record<string, unknown>;
  originDeviceId: string | null;
  createdAt: Date;
}

export function createMockPrismaState() {
  const state = {
    users: [] as MockUserRecord[],
    devices: [] as MockDeviceRecord[],
    refreshTokens: [] as MockRefreshTokenRecord[],
    branches: [] as Array<Record<string, unknown> & { id: string; version: number }>,
    appSettings: [] as Array<Record<string, unknown> & { id: string; version: number }>,
    products: [] as Array<Record<string, unknown> & { id: string; version: number }>,
    stockItems: [] as MockStockItemRecord[],
    stockMovements: [] as MockStockMovementRecord[],
    orders: [] as MockOrderRecord[],
    orderItems: [] as Array<Record<string, unknown> & { id: string; version: number }>,
    dumpsterServices: [] as MockDumpsterRecord[],
    syncChangelog: [] as MockChangelogRecord[],
    syncProcessedOperations: [] as Array<{
      operationId: string;
      deviceId: string;
      entityType: string;
      entityId: string;
    }>,
    auditLogs: [] as Array<Record<string, unknown>>,
    nextSeq: 1n,
  };

  const client: Record<string, unknown> = {
    $queryRaw: async () => [{ '?column?': 1 }],
    $disconnect: async () => undefined,
    $transaction: async <T>(fn: (tx: PrismaClient) => Promise<T>) =>
      fn(client as unknown as PrismaClient),

    user: {
      findFirst: async ({
        where,
      }: {
        where?: {
          OR?: Array<{
            username?: { equals: string; mode?: string };
            email?: { equals: string; mode?: string };
          }>;
        };
      }) => {
        if (!where?.OR) return state.users[0] ?? null;
        for (const cond of where.OR) {
          if (cond.username) {
            const target = cond.username.equals.toLowerCase();
            const found = state.users.find(
              (u) => u.username?.toLowerCase() === target,
            );
            if (found) return found;
          }
          if (cond.email) {
            const target = cond.email.equals.toLowerCase();
            const found = state.users.find(
              (u) => u.email?.toLowerCase() === target,
            );
            if (found) return found;
          }
        }
        return null;
      },
      findUnique: async ({ where }: { where: { id: string } }) =>
        state.users.find((u) => u.id === where.id) ?? null,
      findMany: async () => state.users,
      create: async ({ data }: { data: MockUserRecord }) => {
        const now = new Date();
        const rec: MockUserRecord = {
          ...data,
          version: data.version ?? 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        state.users.push(rec);
        return rec;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<MockUserRecord>;
      }) => {
        const found = state.users.find((u) => u.id === where.id);
        if (!found) throw new Error('User not found');
        Object.assign(found, data, { updatedAt: new Date() });
        return found;
      },
    },

    device: {
      findFirst: async ({
        where,
      }: {
        where: {
          userId: string;
          deviceName: string;
          platform: string;
          revokedAt: null;
        };
      }) =>
        state.devices.find(
          (d) =>
            d.userId === where.userId &&
            d.deviceName === where.deviceName &&
            d.platform === where.platform &&
            d.revokedAt === null,
        ) ?? null,
      findUnique: async ({ where }: { where: { id: string } }) =>
        state.devices.find((d) => d.id === where.id) ?? null,
      findMany: async ({
        where,
      }: {
        where: { userId: string; revokedAt: null };
      }) =>
        state.devices.filter(
          (d) => d.userId === where.userId && d.revokedAt === null,
        ),
      create: async ({ data }: { data: Partial<MockDeviceRecord> & { id: string; userId: string; deviceName: string; platform: string } }) => {
        const rec: MockDeviceRecord = {
          id: data.id,
          userId: data.userId,
          deviceName: data.deviceName,
          platform: data.platform,
          appVersion: data.appVersion ?? null,
          lastSyncSeq: data.lastSyncSeq ?? 0n,
          lastSeenAt: data.lastSeenAt ?? new Date(),
          revokedAt: null,
        };
        state.devices.push(rec);
        return rec;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<MockDeviceRecord>;
      }) => {
        const found = state.devices.find((d) => d.id === where.id);
        if (!found) throw new Error('Device not found');
        Object.assign(found, data);
        return found;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<MockDeviceRecord>;
      }) => {
        let count = 0;
        for (const d of state.devices) {
          if (d.id === where.id) {
            Object.assign(d, data);
            count++;
          }
        }
        return { count };
      },
    },

    refreshToken: {
      findUnique: async ({ where }: { where: { tokenHash: string } }) => {
        const found = state.refreshTokens.find(
          (rt) => rt.tokenHash === where.tokenHash,
        );
        if (!found) return null;
        return {
          ...found,
          user: state.users.find((u) => u.id === found.userId)!,
          device: state.devices.find((d) => d.id === found.deviceId)!,
        };
      },
      create: async ({ data }: { data: Partial<MockRefreshTokenRecord> & { id: string; userId: string; deviceId: string; tokenHash: string; familyId: string; expiresAt: Date } }) => {
        const rec: MockRefreshTokenRecord = {
          id: data.id,
          userId: data.userId,
          deviceId: data.deviceId,
          tokenHash: data.tokenHash,
          familyId: data.familyId,
          expiresAt: data.expiresAt,
          revokedAt: null,
          replacedByTokenId: null,
        };
        state.refreshTokens.push(rec);
        return rec;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<MockRefreshTokenRecord>;
      }) => {
        const found = state.refreshTokens.find((rt) => rt.id === where.id);
        if (!found) throw new Error('RefreshToken not found');
        Object.assign(found, data);
        return found;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: {
          familyId?: string;
          tokenHash?: string;
          deviceId?: string;
          revokedAt?: null;
        };
        data: Partial<MockRefreshTokenRecord>;
      }) => {
        let count = 0;
        for (const rt of state.refreshTokens) {
          if (where.familyId && rt.familyId !== where.familyId) continue;
          if (where.tokenHash && rt.tokenHash !== where.tokenHash) continue;
          if (where.deviceId && rt.deviceId !== where.deviceId) continue;
          if (where.revokedAt === null && rt.revokedAt !== null) continue;
          Object.assign(rt, data);
          count++;
        }
        return { count };
      },
    },

    stockItem: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        state.stockItems.find((s) => s.id === where.id) ?? null,
      findMany: async () => state.stockItems,
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<MockStockItemRecord>;
      }) => {
        const found = state.stockItems.find((s) => s.id === where.id);
        if (!found) throw new Error('StockItem not found');
        Object.assign(found, data, { updatedAt: new Date() });
        return found;
      },
    },

    stockMovement: {
      findUnique: async ({
        where,
      }: {
        where: { idempotencyKey: string };
      }) =>
        state.stockMovements.find(
          (m) => m.idempotencyKey === where.idempotencyKey,
        ) ?? null,
      findMany: async () => state.stockMovements,
      create: async ({ data }: { data: MockStockMovementRecord }) => {
        const now = new Date();
        const rec = {
          version: 1,
          deletedAt: null,
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        state.stockMovements.push(rec);
        return rec;
      },
    },

    order: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        state.orders.find((o) => o.id === where.id) ?? null,
      findMany: async () => state.orders,
      create: async ({ data }: { data: MockOrderRecord }) => {
        const now = new Date();
        const rec: MockOrderRecord = {
          ...data,
          version: data.version ?? 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        state.orders.push(rec);
        return rec;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<MockOrderRecord>;
      }) => {
        const found = state.orders.find((o) => o.id === where.id);
        if (!found) throw new Error('Order not found');
        Object.assign(found, data, { updatedAt: new Date() });
        return found;
      },
    },

    orderItem: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        state.orderItems.find((oi) => oi.id === where.id) ?? null,
      findMany: async () => state.orderItems,
      create: async ({ data }: { data: Record<string, unknown> & { id: string; version?: number } }) => {
        const now = new Date();
        const rec = {
          ...data,
          version: data.version ?? 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        state.orderItems.push(rec);
        return rec;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Record<string, unknown>;
      }) => {
        const found = state.orderItems.find((oi) => oi.id === where.id);
        if (!found) throw new Error('OrderItem not found');
        Object.assign(found, data, { updatedAt: new Date() });
        return found;
      },
    },

    branch: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        state.branches.find((b) => b.id === where.id) ?? null,
      findMany: async () => state.branches,
      create: async ({ data }: { data: Record<string, unknown> & { id: string; version?: number } }) => {
        const now = new Date();
        const rec = { ...data, version: data.version ?? 1, createdAt: now, updatedAt: now, deletedAt: null };
        state.branches.push(rec);
        return rec;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const found = state.branches.find((b) => b.id === where.id);
        if (!found) throw new Error('Branch not found');
        Object.assign(found, data, { updatedAt: new Date() });
        return found;
      },
    },

    product: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        state.products.find((p) => p.id === where.id) ?? null,
      findMany: async () => state.products,
      create: async ({ data }: { data: Record<string, unknown> & { id: string; version?: number } }) => {
        const now = new Date();
        const rec = { ...data, version: data.version ?? 1, createdAt: now, updatedAt: now, deletedAt: null };
        state.products.push(rec);
        return rec;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const found = state.products.find((p) => p.id === where.id);
        if (!found) throw new Error('Product not found');
        Object.assign(found, data, { updatedAt: new Date() });
        return found;
      },
    },

    appSetting: {
      findUnique: async ({ where }: { where: { id?: string } }) =>
        where.id
          ? state.appSettings.find((s) => s.id === where.id) ?? null
          : state.appSettings[0] ?? null,
      findFirst: async () => state.appSettings[0] ?? null,
      findMany: async () => state.appSettings,
      create: async ({ data }: { data: Record<string, unknown> & { id: string; version?: number } }) => {
        const now = new Date();
        const rec = { ...data, version: data.version ?? 1, createdAt: now, updatedAt: now, deletedAt: null };
        state.appSettings.push(rec);
        return rec;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const found = state.appSettings.find((s) => s.id === where.id);
        if (!found) throw new Error('AppSetting not found');
        Object.assign(found, data, { updatedAt: new Date() });
        return found;
      },
    },

    dumpsterService: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        state.dumpsterServices.find((d) => d.id === where.id) ?? null,
      findMany: async () => state.dumpsterServices,
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<MockDumpsterRecord>;
      }) => {
        const found = state.dumpsterServices.find((d) => d.id === where.id);
        if (!found) throw new Error('DumpsterService not found');
        Object.assign(found, data);
        return found;
      },
    },

    category: { findMany: async () => [] },
    attribute: { findMany: async () => [] },
    attributeValue: { findMany: async () => [] },
    productAttributeValue: { findMany: async () => [] },
    workerLocation: { findMany: async () => [] },
    productMedia: { findMany: async () => [] },
    delivery: { findMany: async () => [] },
    appointment: { findMany: async () => [] },

    syncChangelog: {
      count: async () => state.syncChangelog.length,
      createMany: async ({
        data,
      }: {
        data: Array<Omit<MockChangelogRecord, 'seq' | 'createdAt'>>;
      }) => {
        for (const item of data) {
          state.syncChangelog.push({
            seq: state.nextSeq++,
            entityType: item.entityType,
            entityId: item.entityId,
            operation: item.operation,
            payload: item.payload,
            originDeviceId: item.originDeviceId ?? null,
            createdAt: new Date(),
          });
        }
        return { count: data.length };
      },
      create: async ({
        data,
      }: {
        data: Omit<MockChangelogRecord, 'seq' | 'createdAt'>;
      }) => {
        const rec: MockChangelogRecord = {
          seq: state.nextSeq++,
          entityType: data.entityType,
          entityId: data.entityId,
          operation: data.operation,
          payload: data.payload,
          originDeviceId: data.originDeviceId ?? null,
          createdAt: new Date(),
        };
        state.syncChangelog.push(rec);
        return rec;
      },
      findFirst: async () => {
        if (state.syncChangelog.length === 0) return null;
        return state.syncChangelog[state.syncChangelog.length - 1]!;
      },
      findMany: async ({
        where,
        take,
      }: {
        where?: { seq?: { gt: bigint } };
        take?: number;
      }) => {
        const minSeq = where?.seq?.gt ?? 0n;
        const filtered = state.syncChangelog.filter((c) => c.seq > minSeq);
        return typeof take === 'number' ? filtered.slice(0, take) : filtered;
      },
    },

    syncProcessedOperation: {
      findUnique: async ({
        where,
      }: {
        where: { operationId: string };
      }) =>
        state.syncProcessedOperations.find(
          (o) => o.operationId === where.operationId,
        ) ?? null,
      create: async ({
        data,
      }: {
        data: {
          operationId: string;
          deviceId: string;
          entityType: string;
          entityId: string;
        };
      }) => {
        state.syncProcessedOperations.push(data);
        return data;
      },
    },

    auditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        state.auditLogs.push(data);
        return data;
      },
    },
  };

  return {
    state,
    prisma: client as unknown as PrismaClient,
  };
}
