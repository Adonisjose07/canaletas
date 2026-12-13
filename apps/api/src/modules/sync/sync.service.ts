import { Prisma, type PrismaClient } from '@raingutters/database';
import {
  SyncOperation,
  UserRole,
  generateUuidV7,
  stockDeltaSchema,
  type SyncPullResponse,
  type SyncPushPayload,
} from '@raingutters/shared';
import type { AuthenticatedContext } from '../../plugins/auth.js';

export type SyncTransactionClient = Prisma.TransactionClient;

const SALES_WRITABLE_ENTITIES = new Set<string>([
  'users',
  'orders',
  'order_items',
  'deliveries',
  'dumpster_services',
  'appointments',
  'worker_locations',
  'stock_movements',
]);

export function sanitizeSyncPayload(
  entityType: string,
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const clone: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (entityType === 'users' && k === 'passwordHash') {
      continue;
    }
    if (v instanceof Date) {
      clone[k] = v.toISOString();
    } else if (typeof v === 'bigint') {
      clone[k] = Number(v);
    } else if (
      v !== null &&
      typeof v === 'object' &&
      'toNumber' in v &&
      typeof (v as { toNumber?: unknown }).toNumber === 'function'
    ) {
      clone[k] = (v as { toNumber: () => number }).toNumber();
    } else {
      clone[k] = v;
    }
  }
  return clone;
}

export interface RecordChangelogInput {
  entityType: string;
  entityId: string;
  operation: SyncOperation;
  payload: Record<string, unknown>;
  originDeviceId?: string | null;
}

export async function recordChangelog(
  tx: SyncTransactionClient | PrismaClient,
  input: RecordChangelogInput,
) {
  const safePayload = sanitizeSyncPayload(input.entityType, input.payload);
  return tx.syncChangelog.create({
    data: {
      entityType: input.entityType,
      entityId: input.entityId,
      operation: input.operation,
      payload: safePayload as Prisma.InputJsonValue,
      originDeviceId: input.originDeviceId ?? null,
    },
  });
}

export interface SyncPushOperationResult {
  operationId: string;
  entityType: string;
  entityId: string;
  status:
    | 'APPLIED'
    | 'ALREADY_APPLIED'
    | 'CONFLICT'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'INVALID';
  serverVersion?: number;
  serverRecord?: Record<string, unknown>;
  assignedDocumentNumber?: string;
  message?: string;
}

export interface SyncPushResult {
  results: SyncPushOperationResult[];
  serverSeq: number;
}

interface SyncEntityDelegate {
  findUnique: (args: {
    where: { id: string };
  }) => Promise<(Record<string, unknown> & { version: number }) | null>;
  create: (args: {
    data: Record<string, unknown>;
  }) => Promise<Record<string, unknown> & { version: number }>;
  update: (args: {
    where: { id: string };
    data: Record<string, unknown>;
  }) => Promise<Record<string, unknown> & { version: number }>;
}

function getEntityDelegate(
  tx: SyncTransactionClient,
  entityType: string,
): SyncEntityDelegate | null {
  const map: Record<string, unknown> = {
    users: tx.user,
    branches: tx.branch,
    app_settings: tx.appSetting,
    categories: tx.category,
    products: tx.product,
    attributes: tx.attribute,
    attribute_values: tx.attributeValue,
    product_attribute_values: tx.productAttributeValue,
    product_media: tx.productMedia,
    stock_items: tx.stockItem,
    orders: tx.order,
    order_items: tx.orderItem,
    deliveries: tx.delivery,
    dumpster_services: tx.dumpsterService,
    appointments: tx.appointment,
    worker_locations: tx.workerLocation,
  };
  return (map[entityType] as SyncEntityDelegate | undefined) ?? null;
}

function isRoleAllowedForSyncOp(
  role: UserRole,
  entityType: string,
  operation: SyncOperation,
  payload: Record<string, unknown>,
): boolean {
  if (role === UserRole.SUPER_ADMIN || role === UserRole.ADMIN) {
    return true;
  }
  if (role !== UserRole.SALES) {
    return false;
  }
  if (operation === SyncOperation.STOCK_DELTA) {
    return entityType === 'stock_items' || entityType === 'stock_movements';
  }
  if (!SALES_WRITABLE_ENTITIES.has(entityType)) {
    return false;
  }
  if (entityType === 'users') {
    const requestedRole = payload.role;
    if (requestedRole !== undefined && requestedRole !== UserRole.CUSTOMER) {
      return false;
    }
  }
  return true;
}

export async function processSyncPush(
  prisma: PrismaClient,
  authUser: AuthenticatedContext,
  input: SyncPushPayload,
): Promise<SyncPushResult> {
  const results: SyncPushOperationResult[] = [];

  for (const op of input.operations) {
    const already = await prisma.syncProcessedOperation.findUnique({
      where: { operationId: op.operationId },
    });
    if (already) {
      results.push({
        operationId: op.operationId,
        entityType: op.entityType,
        entityId: op.entityId,
        status: 'ALREADY_APPLIED',
      });
      continue;
    }

    if (
      !isRoleAllowedForSyncOp(
        authUser.role,
        op.entityType,
        op.operation as SyncOperation,
        op.payload,
      )
    ) {
      results.push({
        operationId: op.operationId,
        entityType: op.entityType,
        entityId: op.entityId,
        status: 'FORBIDDEN',
        message: `Role ${authUser.role} cannot perform ${op.operation} on ${op.entityType}`,
      });
      continue;
    }

    if (op.operation === SyncOperation.STOCK_DELTA) {
      const parsedDelta = stockDeltaSchema.safeParse(op.payload);
      if (!parsedDelta.success) {
        results.push({
          operationId: op.operationId,
          entityType: op.entityType,
          entityId: op.entityId,
          status: 'INVALID',
          message: parsedDelta.error.issues.map((i) => i.message).join('; '),
        });
        continue;
      }

      const delta = parsedDelta.data;
      const opResult = await prisma.$transaction(async (tx) => {
        const existingMovement = await tx.stockMovement.findUnique({
          where: { idempotencyKey: delta.idempotencyKey },
        });
        if (existingMovement) {
          await tx.syncProcessedOperation.create({
            data: {
              operationId: op.operationId,
              deviceId: input.deviceId,
              entityType: op.entityType,
              entityId: op.entityId,
            },
          });
          return {
            operationId: op.operationId,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'ALREADY_APPLIED' as const,
          };
        }

        const stockItem = await tx.stockItem.findUnique({
          where: { id: delta.stockItemId },
        });
        if (!stockItem) {
          return {
            operationId: op.operationId,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'NOT_FOUND' as const,
            message: `StockItem ${delta.stockItemId} not found`,
          };
        }

        const nextBalance = Number(stockItem.qtyOnHand) + delta.deltaQty;
        const updatedItem = await tx.stockItem.update({
          where: { id: stockItem.id },
          data: {
            qtyOnHand: nextBalance,
            version: stockItem.version + 1,
            lastModifiedByDeviceId: input.deviceId,
          },
        });

        const movement = await tx.stockMovement.create({
          data: {
            id: generateUuidV7(),
            stockItemId: stockItem.id,
            branchId: delta.branchId,
            productId: delta.productId,
            deltaQty: delta.deltaQty,
            balanceAfter: nextBalance,
            reason: delta.reason,
            referenceType: delta.referenceType ?? null,
            referenceId: delta.referenceId ?? null,
            notes: delta.notes ?? null,
            performedByUserId: authUser.userId,
            idempotencyKey: delta.idempotencyKey,
            lastModifiedByDeviceId: input.deviceId,
          },
        });

        await recordChangelog(tx, {
          entityType: 'stock_items',
          entityId: updatedItem.id,
          operation: SyncOperation.UPSERT,
          payload: updatedItem as unknown as Record<string, unknown>,
          originDeviceId: input.deviceId,
        });

        await recordChangelog(tx, {
          entityType: 'stock_movements',
          entityId: movement.id,
          operation: SyncOperation.UPSERT,
          payload: movement as unknown as Record<string, unknown>,
          originDeviceId: input.deviceId,
        });

        await tx.syncProcessedOperation.create({
          data: {
            operationId: op.operationId,
            deviceId: input.deviceId,
            entityType: op.entityType,
            entityId: op.entityId,
          },
        });

        return {
          operationId: op.operationId,
          entityType: op.entityType,
          entityId: op.entityId,
          status: 'APPLIED' as const,
          serverVersion: updatedItem.version,
        };
      });

      results.push(opResult);
      continue;
    }

    const opResult = await prisma.$transaction(async (tx) => {
      const delegate = getEntityDelegate(tx, op.entityType);
      if (!delegate) {
        return {
          operationId: op.operationId,
          entityType: op.entityType,
          entityId: op.entityId,
          status: 'INVALID' as const,
          message: `Unsupported entityType: ${op.entityType}`,
        };
      }

      const existing = await delegate.findUnique({ where: { id: op.entityId } });

      if (op.operation === SyncOperation.DELETE) {
        if (!existing) {
          return {
            operationId: op.operationId,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'NOT_FOUND' as const,
            message: `${op.entityType} ${op.entityId} not found`,
          };
        }

        if (
          op.expectedVersion !== undefined &&
          existing.version !== op.expectedVersion
        ) {
          return {
            operationId: op.operationId,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'CONFLICT' as const,
            serverVersion: existing.version,
            serverRecord: sanitizeSyncPayload(op.entityType, existing),
          };
        }

        const now = new Date();
        const updated = await delegate.update({
          where: { id: op.entityId },
          data: {
            deletedAt: now,
            version: existing.version + 1,
            lastModifiedByDeviceId: input.deviceId,
          },
        });

        await recordChangelog(tx, {
          entityType: op.entityType,
          entityId: op.entityId,
          operation: SyncOperation.DELETE,
          payload: updated,
          originDeviceId: input.deviceId,
        });

        await tx.syncProcessedOperation.create({
          data: {
            operationId: op.operationId,
            deviceId: input.deviceId,
            entityType: op.entityType,
            entityId: op.entityId,
          },
        });

        return {
          operationId: op.operationId,
          entityType: op.entityType,
          entityId: op.entityId,
          status: 'APPLIED' as const,
          serverVersion: updated.version,
        };
      }

      // UPSERT
      if (
        existing &&
        op.expectedVersion !== undefined &&
        existing.version !== op.expectedVersion
      ) {
        return {
          operationId: op.operationId,
          entityType: op.entityType,
          entityId: op.entityId,
          status: 'CONFLICT' as const,
          serverVersion: existing.version,
          serverRecord: sanitizeSyncPayload(op.entityType, existing),
        };
      }

      const mutablePayload: Record<string, unknown> = { ...op.payload };
      delete mutablePayload.id;
      delete mutablePayload.version;
      delete mutablePayload.createdAt;
      delete mutablePayload.updatedAt;
      delete mutablePayload.passwordHash;
      delete mutablePayload.passwordAlgo;

      let assignedDocumentNumber: string | undefined;
      if (op.entityType === 'orders' && !existing) {
        const docType =
          mutablePayload.documentType === 'ESTIMATE' ? 'EST' : 'INV';
        const existingDocNum = mutablePayload.documentNumber;
        if (
          typeof existingDocNum !== 'string' ||
          existingDocNum.startsWith('OFF-')
        ) {
          assignedDocumentNumber = `${docType}-${Date.now()}-${op.entityId.slice(0, 6).toUpperCase()}`;
          mutablePayload.documentNumber = assignedDocumentNumber;
        }
        if (mutablePayload.createdByUserId === undefined) {
          mutablePayload.createdByUserId = authUser.userId;
        }
      }

      const saved = existing
        ? await delegate.update({
            where: { id: op.entityId },
            data: {
              ...mutablePayload,
              version: existing.version + 1,
              lastModifiedByDeviceId: input.deviceId,
            },
          })
        : await delegate.create({
            data: {
              id: op.entityId,
              ...mutablePayload,
              version: 1,
              lastModifiedByDeviceId: input.deviceId,
            },
          });

      await recordChangelog(tx, {
        entityType: op.entityType,
        entityId: op.entityId,
        operation: SyncOperation.UPSERT,
        payload: saved,
        originDeviceId: input.deviceId,
      });

      await tx.syncProcessedOperation.create({
        data: {
          operationId: op.operationId,
          deviceId: input.deviceId,
          entityType: op.entityType,
          entityId: op.entityId,
        },
      });

      return {
        operationId: op.operationId,
        entityType: op.entityType,
        entityId: op.entityId,
        status: 'APPLIED' as const,
        serverVersion: saved.version,
        assignedDocumentNumber,
      };
    });

    results.push(opResult);
  }

  await prisma.device.updateMany({
    where: { id: input.deviceId },
    data: { lastSeenAt: new Date() },
  });

  const latest = await prisma.syncChangelog.findFirst({
    orderBy: { seq: 'desc' },
    select: { seq: true },
  });

  return {
    results,
    serverSeq: latest ? Number(latest.seq) : 0,
  };
}

export async function processSyncPull(
  prisma: PrismaClient,
  authUser: AuthenticatedContext,
  options: { sinceSeq: number; limit: number },
): Promise<SyncPullResponse> {
  const safeLimit = Math.max(1, Math.min(500, options.limit));
  const rows = await prisma.syncChangelog.findMany({
    where: {
      seq: { gt: BigInt(options.sinceSeq) },
    },
    orderBy: { seq: 'asc' },
    take: safeLimit + 1,
  });

  const hasMore = rows.length > safeLimit;
  const slice = hasMore ? rows.slice(0, safeLimit) : rows;

  const changes = slice.map((row) => ({
    seq: Number(row.seq),
    entityType: row.entityType as SyncPullResponse['changes'][number]['entityType'],
    entityId: row.entityId,
    operation: row.operation as SyncOperation,
    payload: sanitizeSyncPayload(
      row.entityType,
      (row.payload as Record<string, unknown>) ?? {},
    ),
    originDeviceId: row.originDeviceId,
    createdAt: row.createdAt.toISOString(),
  }));

  const lastSeq =
    slice.length > 0 ? Number(slice[slice.length - 1]!.seq) : options.sinceSeq;

  await prisma.device.updateMany({
    where: { id: authUser.deviceId },
    data: {
      lastSyncSeq: BigInt(lastSeq),
      lastSeenAt: new Date(),
    },
  });

  return {
    lastSeq,
    hasMore,
    changes,
  };
}

export interface SeedChangelogResult {
  seeded: boolean;
  totalEvents: number;
  counts: Record<string, number>;
}

const SEED_TABLE_ORDER: Array<{
  entityType: string;
  fetchRows: (prisma: PrismaClient) => Promise<Array<Record<string, unknown>>>;
}> = [
  {
    entityType: 'branches',
    fetchRows: (p) =>
      p.branch.findMany({ orderBy: { createdAt: 'asc' } }) as unknown as Promise<
        Array<Record<string, unknown>>
      >,
  },
  {
    entityType: 'app_settings',
    fetchRows: (p) =>
      p.appSetting.findMany({ orderBy: { createdAt: 'asc' } }) as unknown as Promise<
        Array<Record<string, unknown>>
      >,
  },
  {
    entityType: 'categories',
    fetchRows: (p) =>
      p.category.findMany({ orderBy: { createdAt: 'asc' } }) as unknown as Promise<
        Array<Record<string, unknown>>
      >,
  },
  {
    entityType: 'products',
    fetchRows: (p) =>
      p.product.findMany({ orderBy: { createdAt: 'asc' } }) as unknown as Promise<
        Array<Record<string, unknown>>
      >,
  },
  {
    entityType: 'attributes',
    fetchRows: (p) =>
      p.attribute.findMany({ orderBy: { createdAt: 'asc' } }) as unknown as Promise<
        Array<Record<string, unknown>>
      >,
  },
  {
    entityType: 'attribute_values',
    fetchRows: (p) =>
      p.attributeValue.findMany({
        orderBy: { createdAt: 'asc' },
      }) as unknown as Promise<Array<Record<string, unknown>>>,
  },
  {
    entityType: 'product_attribute_values',
    fetchRows: (p) =>
      p.productAttributeValue.findMany({
        orderBy: { createdAt: 'asc' },
      }) as unknown as Promise<Array<Record<string, unknown>>>,
  },
  {
    entityType: 'users',
    fetchRows: (p) =>
      p.user.findMany({ orderBy: { createdAt: 'asc' } }) as unknown as Promise<
        Array<Record<string, unknown>>
      >,
  },
  {
    entityType: 'worker_locations',
    fetchRows: (p) =>
      p.workerLocation.findMany({
        orderBy: { createdAt: 'asc' },
      }) as unknown as Promise<Array<Record<string, unknown>>>,
  },
  {
    entityType: 'product_media',
    fetchRows: (p) =>
      p.productMedia.findMany({
        orderBy: { createdAt: 'asc' },
      }) as unknown as Promise<Array<Record<string, unknown>>>,
  },
  {
    entityType: 'stock_items',
    fetchRows: (p) =>
      p.stockItem.findMany({ orderBy: { createdAt: 'asc' } }) as unknown as Promise<
        Array<Record<string, unknown>>
      >,
  },
  {
    entityType: 'stock_movements',
    fetchRows: (p) =>
      p.stockMovement.findMany({
        orderBy: { createdAt: 'asc' },
      }) as unknown as Promise<Array<Record<string, unknown>>>,
  },
  {
    entityType: 'orders',
    fetchRows: (p) =>
      p.order.findMany({ orderBy: { createdAt: 'asc' } }) as unknown as Promise<
        Array<Record<string, unknown>>
      >,
  },
  {
    entityType: 'order_items',
    fetchRows: (p) =>
      p.orderItem.findMany({ orderBy: { createdAt: 'asc' } }) as unknown as Promise<
        Array<Record<string, unknown>>
      >,
  },
  {
    entityType: 'deliveries',
    fetchRows: (p) =>
      p.delivery.findMany({ orderBy: { createdAt: 'asc' } }) as unknown as Promise<
        Array<Record<string, unknown>>
      >,
  },
  {
    entityType: 'dumpster_services',
    fetchRows: (p) =>
      p.dumpsterService.findMany({
        orderBy: { createdAt: 'asc' },
      }) as unknown as Promise<Array<Record<string, unknown>>>,
  },
  {
    entityType: 'appointments',
    fetchRows: (p) =>
      p.appointment.findMany({
        orderBy: { createdAt: 'asc' },
      }) as unknown as Promise<Array<Record<string, unknown>>>,
  },
];

export async function seedInitialSyncChangelog(
  prisma: PrismaClient,
): Promise<SeedChangelogResult> {
  const existingCount = await prisma.syncChangelog.count();
  if (existingCount > 0) {
    return {
      seeded: false,
      totalEvents: existingCount,
      counts: {},
    };
  }

  const counts: Record<string, number> = {};
  let totalEvents = 0;

  for (const step of SEED_TABLE_ORDER) {
    const rows = await step.fetchRows(prisma);
    counts[step.entityType] = rows.length;
    if (rows.length === 0) continue;

    for (let i = 0; i < rows.length; i += 500) {
      const slice = rows.slice(i, i + 500);
      const data = slice.map((row) => ({
        entityType: step.entityType,
        entityId: String(row.id),
        operation:
          row.deletedAt !== null && row.deletedAt !== undefined
            ? SyncOperation.DELETE
            : SyncOperation.UPSERT,
        payload: sanitizeSyncPayload(
          step.entityType,
          row,
        ) as Prisma.InputJsonValue,
        originDeviceId: null,
      }));
      await prisma.syncChangelog.createMany({ data });
      totalEvents += data.length;
    }
  }

  return {
    seeded: true,
    totalEvents,
    counts,
  };
}
