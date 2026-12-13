import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@raingutters/database';
import { UserRole, syncPushPayloadSchema } from '@raingutters/shared';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../plugins/auth.js';
import {
  processSyncPull,
  processSyncPush,
  seedInitialSyncChangelog,
} from './sync.service.js';

const syncPullQuerySchema = z.object({
  since_seq: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

export function registerSyncRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
): void {
  app.post(
    '/api/v1/sync/push',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const authUser = request.authUser!;
      const body = syncPushPayloadSchema.parse(request.body);
      const result = await processSyncPush(prisma, authUser, body);
      return reply.status(200).send(result);
    },
  );

  app.get(
    '/api/v1/sync/pull',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const authUser = request.authUser!;
      const query = syncPullQuerySchema.parse(request.query);
      const result = await processSyncPull(prisma, authUser, {
        sinceSeq: query.since_seq,
        limit: query.limit,
      });
      return reply.status(200).send(result);
    },
  );

  app.post(
    '/api/v1/sync/seed-changelog',
    {
      preHandler: [
        authenticate,
        requireRoles(UserRole.SUPER_ADMIN, UserRole.ADMIN),
      ],
    },
    async (_request, reply) => {
      const result = await seedInitialSyncChangelog(prisma);
      return reply.status(200).send(result);
    },
  );
}
