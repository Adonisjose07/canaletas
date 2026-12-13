import type { FastifyInstance } from 'fastify';
import { Prisma, type PrismaClient } from '@raingutters/database';
import {
  SyncOperation,
  UserRole,
  generateUuidV7,
  stockDeltaSchema,
} from '@raingutters/shared';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../plugins/auth.js';
import { recordChangelog } from '../sync/sync.service.js';

const ALL_STAFF = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SALES];

const stockQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
});

export function registerInventoryRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
): void {
  app.get(
    '/api/v1/inventory/stock',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request) => {
      const query = stockQuerySchema.parse(request.query);
      const where: Prisma.StockItemWhereInput = {
        deletedAt: null,
        ...(query.branchId ? { branchId: query.branchId } : {}),
        ...(query.productId ? { productId: query.productId } : {}),
      };

      const items = await prisma.stockItem.findMany({
        where,
        include: {
          branch: { select: { id: true, code: true, name: true } },
          product: { select: { id: true, name: true, slug: true } },
        },
        orderBy: { updatedAt: 'desc' },
      });

      return { data: items };
    },
  );

  app.post(
    '/api/v1/inventory/movements',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request, reply) => {
      const body = stockDeltaSchema.parse(request.body);
      const authUser = request.authUser!;

      const existingMovement = await prisma.stockMovement.findUnique({
        where: { idempotencyKey: body.idempotencyKey },
      });
      if (existingMovement) {
        return reply.status(200).send({
          data: existingMovement,
          idempotentHit: true,
        });
      }

      const stockItem = await prisma.stockItem.findUnique({
        where: { id: body.stockItemId },
      });
      if (!stockItem || stockItem.deletedAt !== null) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'StockItem not found',
        });
      }

      const nextBalance = Number(stockItem.qtyOnHand) + body.deltaQty;
      const result = await prisma.$transaction(async (tx) => {
        const updatedItem = await tx.stockItem.update({
          where: { id: stockItem.id },
          data: {
            qtyOnHand: nextBalance,
            version: stockItem.version + 1,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });

        const movement = await tx.stockMovement.create({
          data: {
            id: generateUuidV7(),
            stockItemId: stockItem.id,
            branchId: body.branchId,
            productId: body.productId,
            deltaQty: body.deltaQty,
            balanceAfter: nextBalance,
            reason: body.reason,
            referenceType: body.referenceType ?? null,
            referenceId: body.referenceId ?? null,
            notes: body.notes ?? null,
            performedByUserId: authUser.userId,
            idempotencyKey: body.idempotencyKey,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });

        await recordChangelog(tx, {
          entityType: 'stock_items',
          entityId: updatedItem.id,
          operation: SyncOperation.UPSERT,
          payload: updatedItem as unknown as Record<string, unknown>,
          originDeviceId: authUser.deviceId,
        });

        await recordChangelog(tx, {
          entityType: 'stock_movements',
          entityId: movement.id,
          operation: SyncOperation.UPSERT,
          payload: movement as unknown as Record<string, unknown>,
          originDeviceId: authUser.deviceId,
        });

        return { stockItem: updatedItem, movement };
      });

      return reply.status(201).send({ data: result, idempotentHit: false });
    },
  );
}
