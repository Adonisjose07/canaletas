import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@raingutters/database';
import { SyncOperation, UserRole, generateUuidV7 } from '@raingutters/shared';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../plugins/auth.js';
import { recordChangelog } from '../sync/sync.service.js';

const ALL_STAFF = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SALES];
const ADMIN_STAFF = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

const createBranchSchema = z.object({
  id: z.string().uuid().optional(),
  code: z.string().trim().min(1).max(32),
  name: z.string().trim().min(1).max(255),
  description: z.string().max(500).nullable().optional(),
  phone: z.string().max(64).nullable().optional(),
  address: z.string().max(500).nullable().optional(),
  email: z.string().email().nullable().optional(),
  isActive: z.boolean().default(true),
});

const updateBranchSchema = createBranchSchema.partial().omit({ id: true });

export function registerBranchRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
): void {
  app.get(
    '/api/v1/branches',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async () => {
      const branches = await prisma.branch.findMany({
        where: { deletedAt: null },
        orderBy: { name: 'asc' },
      });
      return { data: branches };
    },
  );

  app.post(
    '/api/v1/branches',
    { preHandler: [authenticate, requireRoles(...ADMIN_STAFF)] },
    async (request, reply) => {
      const body = createBranchSchema.parse(request.body);
      const authUser = request.authUser!;
      const branchId = body.id ?? generateUuidV7();

      const created = await prisma.$transaction(async (tx) => {
        const record = await tx.branch.create({
          data: {
            id: branchId,
            code: body.code,
            name: body.name,
            description: body.description ?? null,
            phone: body.phone ?? null,
            address: body.address ?? null,
            email: body.email ?? null,
            isActive: body.isActive,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });
        await recordChangelog(tx, {
          entityType: 'branches',
          entityId: record.id,
          operation: SyncOperation.UPSERT,
          payload: record as unknown as Record<string, unknown>,
          originDeviceId: authUser.deviceId,
        });
        return record;
      });

      return reply.status(201).send({ data: created });
    },
  );

  app.patch(
    '/api/v1/branches/:id',
    { preHandler: [authenticate, requireRoles(...ADMIN_STAFF)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateBranchSchema.parse(request.body);
      const authUser = request.authUser!;

      const existing = await prisma.branch.findUnique({ where: { id } });
      if (!existing || existing.deletedAt !== null) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Branch not found',
        });
      }

      const updated = await prisma.$transaction(async (tx) => {
        const record = await tx.branch.update({
          where: { id },
          data: {
            ...body,
            version: existing.version + 1,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });
        await recordChangelog(tx, {
          entityType: 'branches',
          entityId: record.id,
          operation: SyncOperation.UPSERT,
          payload: record as unknown as Record<string, unknown>,
          originDeviceId: authUser.deviceId,
        });
        return record;
      });

      return reply.status(200).send({ data: updated });
    },
  );

  app.delete(
    '/api/v1/branches/:id',
    { preHandler: [authenticate, requireRoles(...ADMIN_STAFF)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const authUser = request.authUser!;

      const existing = await prisma.branch.findUnique({ where: { id } });
      if (!existing || existing.deletedAt !== null) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Branch not found',
        });
      }

      const deleted = await prisma.$transaction(async (tx) => {
        const record = await tx.branch.update({
          where: { id },
          data: {
            deletedAt: new Date(),
            isActive: false,
            version: existing.version + 1,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });
        await recordChangelog(tx, {
          entityType: 'branches',
          entityId: record.id,
          operation: SyncOperation.DELETE,
          payload: record as unknown as Record<string, unknown>,
          originDeviceId: authUser.deviceId,
        });
        return record;
      });

      return reply.status(200).send({ data: deleted });
    },
  );
}
