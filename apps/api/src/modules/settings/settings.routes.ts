import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@raingutters/database';
import {
  SyncOperation,
  TaxCalcType,
  UserRole,
  generateUuidV7,
} from '@raingutters/shared';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../plugins/auth.js';
import { recordChangelog } from '../sync/sync.service.js';

const ALL_STAFF = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SALES];
const ADMIN_STAFF = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

const patchSettingsSchema = z
  .object({
    tax1Type: z.enum([TaxCalcType.PERCENTAGE, TaxCalcType.FIXED]).optional(),
    tax1Value: z.number().min(0).optional(),
    tax2Type: z.enum([TaxCalcType.PERCENTAGE, TaxCalcType.FIXED]).optional(),
    tax2Value: z.number().min(0).optional(),
    paymentFeePercent: z.number().min(0).max(100).optional(),
    deliveryBaseFee: z.number().min(0).optional(),
    deliveryExtraFee: z.number().min(0).optional(),
    deliveryOriginLat: z.number().nullable().optional(),
    deliveryOriginLng: z.number().nullable().optional(),
    defaultBranchId: z.string().uuid().nullable().optional(),
    onlinePaymentEnabled: z.boolean().optional(),
    stripeEnabled: z.boolean().optional(),
    paypalEnabled: z.boolean().optional(),
    authorizenetEnabled: z.boolean().optional(),
  })
  .strict();

export function registerSettingsRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
): void {
  app.get(
    '/api/v1/settings',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async () => {
      const settings = await prisma.appSetting.findUnique({
        where: { singletonKey: 'default' },
      });
      return { data: settings };
    },
  );

  app.patch(
    '/api/v1/settings',
    { preHandler: [authenticate, requireRoles(...ADMIN_STAFF)] },
    async (request, reply) => {
      const body = patchSettingsSchema.parse(request.body);
      const authUser = request.authUser!;

      const existing = await prisma.appSetting.findUnique({
        where: { singletonKey: 'default' },
      });

      const saved = await prisma.$transaction(async (tx) => {
        const record = existing
          ? await tx.appSetting.update({
              where: { id: existing.id },
              data: {
                ...body,
                version: existing.version + 1,
                lastModifiedByDeviceId: authUser.deviceId,
              },
            })
          : await tx.appSetting.create({
              data: {
                id: generateUuidV7(),
                singletonKey: 'default',
                ...body,
                lastModifiedByDeviceId: authUser.deviceId,
              },
            });

        await recordChangelog(tx, {
          entityType: 'app_settings',
          entityId: record.id,
          operation: SyncOperation.UPSERT,
          payload: record as unknown as Record<string, unknown>,
          originDeviceId: authUser.deviceId,
        });
        return record;
      });

      return reply.status(200).send({ data: saved });
    },
  );
}
