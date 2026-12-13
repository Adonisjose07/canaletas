import type { FastifyInstance } from 'fastify';
import { Prisma, type PrismaClient } from '@raingutters/database';
import {
  AccountStatus,
  AppointmentStatus,
  DeliveryStatus,
  DumpsterPaymentStatus,
  PasswordAlgo,
  SyncOperation,
  UserRole,
  appointmentInputSchema,
  calculateDumpsterTotals,
  deliveryInputSchema,
  dumpsterInputSchema,
  generateUuidV7,
} from '@raingutters/shared';
import { z } from 'zod';
import type { StripeService } from '../../integrations/stripe.service.js';
import { authenticate, requireRoles } from '../../plugins/auth.js';
import { hashPasswordArgon2id } from '../auth/password.service.js';
import { recordChangelog } from '../sync/sync.service.js';

const ALL_STAFF = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SALES];
const ADMIN_STAFF = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

const patchDeliverySchema = deliveryInputSchema.partial().omit({ id: true });
const patchDumpsterSchema = dumpsterInputSchema.partial().omit({ id: true });
const patchAppointmentSchema = appointmentInputSchema
  .partial()
  .omit({ id: true });

const createUserBodySchema = z.object({
  id: z.string().uuid().optional(),
  firstName: z.string().trim().min(1).max(255),
  lastName: z.string().trim().max(255).default(''),
  email: z.string().email().nullable().optional(),
  phone: z.string().max(255).nullable().optional(),
  username: z.string().trim().min(2).max(255).nullable().optional(),
  password: z.string().min(8).max(255).optional(),
  role: z
    .enum([
      UserRole.SUPER_ADMIN,
      UserRole.ADMIN,
      UserRole.SALES,
      UserRole.CUSTOMER,
    ])
    .default(UserRole.CUSTOMER),
  isPreferred: z.boolean().default(false),
});

const paymentLinkBodySchema = z.object({
  successUrl: z.string().url().default('https://app.raingutters.local/success'),
  cancelUrl: z.string().url().default('https://app.raingutters.local/cancel'),
});

export function registerOperationsRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
  stripe: StripeService,
): void {
  // --------------------------------------------------------------------------
  // Deliveries
  // --------------------------------------------------------------------------
  app.get(
    '/api/v1/deliveries',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request) => {
      const { date, status } = request.query as {
        date?: string;
        status?: string;
      };
      const where: Prisma.DeliveryWhereInput = {
        deletedAt: null,
        ...(date ? { deliveryDate: new Date(`${date}T00:00:00.000Z`) } : {}),
        ...(status ? { status: status as DeliveryStatus } : {}),
      };
      const rows = await prisma.delivery.findMany({
        where,
        orderBy: [{ deliveryDate: 'desc' }, { timeSlot: 'asc' }],
      });
      return { data: rows };
    },
  );

  app.post(
    '/api/v1/deliveries',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request, reply) => {
      const body = deliveryInputSchema.parse(request.body);
      const authUser = request.authUser!;

      const created = await prisma.$transaction(async (tx) => {
        const record = await tx.delivery.create({
          data: {
            id: body.id ?? generateUuidV7(),
            legacySource: 'DELIVERS',
            deliveryCategory: body.deliveryCategory,
            deliveryDate: new Date(`${body.deliveryDate}T00:00:00.000Z`),
            timeSlot: body.timeSlot,
            planType: body.planType,
            status: body.status,
            mapLocation: body.mapLocation ?? null,
            mapMarkerUrl: body.mapMarkerUrl ?? null,
            notes: body.notes ?? null,
            assignedDriverId: body.assignedDriverId ?? null,
            orderId: body.orderId ?? null,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });
        await recordChangelog(tx, {
          entityType: 'deliveries',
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
    '/api/v1/deliveries/:id',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = patchDeliverySchema.parse(request.body);
      const authUser = request.authUser!;

      const existing = await prisma.delivery.findUnique({ where: { id } });
      if (!existing || existing.deletedAt !== null) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Delivery not found',
        });
      }

      const { deliveryDate, ...rest } = body;
      const updated = await prisma.$transaction(async (tx) => {
        const record = await tx.delivery.update({
          where: { id },
          data: {
            ...rest,
            ...(deliveryDate
              ? { deliveryDate: new Date(`${deliveryDate}T00:00:00.000Z`) }
              : {}),
            version: existing.version + 1,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });
        await recordChangelog(tx, {
          entityType: 'deliveries',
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
    '/api/v1/deliveries/:id',
    { preHandler: [authenticate, requireRoles(...ADMIN_STAFF)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const authUser = request.authUser!;

      const existing = await prisma.delivery.findUnique({ where: { id } });
      if (!existing || existing.deletedAt !== null) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Delivery not found',
        });
      }

      const deleted = await prisma.$transaction(async (tx) => {
        const record = await tx.delivery.update({
          where: { id },
          data: {
            deletedAt: new Date(),
            version: existing.version + 1,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });
        await recordChangelog(tx, {
          entityType: 'deliveries',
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

  // --------------------------------------------------------------------------
  // Dumpster Services
  // --------------------------------------------------------------------------
  app.get(
    '/api/v1/dumpsters',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async () => {
      const rows = await prisma.dumpsterService.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
      });
      return { data: rows };
    },
  );

  app.post(
    '/api/v1/dumpsters',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request, reply) => {
      const body = dumpsterInputSchema.parse(request.body);
      const authUser = request.authUser!;

      let extraTons = body.extraTons ?? null;
      let totalAmount = body.totalAmount ?? null;
      if (
        body.totalTons !== undefined &&
        body.totalTons !== null &&
        body.extraTonRate !== undefined &&
        body.extraTonRate !== null &&
        totalAmount === null
      ) {
        const calc = calculateDumpsterTotals({
          trailerServicePrice: body.trailerServicePrice,
          totalTons: body.totalTons,
          baseTonsIncluded: body.baseTonsIncluded ?? null,
          extraTonRate: body.extraTonRate,
          hasFeeIncluded: body.hasFeeIncluded,
        });
        extraTons = calc.extraTons;
        totalAmount = calc.totalAmount;
      }

      const created = await prisma.$transaction(async (tx) => {
        const record = await tx.dumpsterService.create({
          data: {
            id: body.id ?? generateUuidV7(),
            serviceDate: body.serviceDate
              ? new Date(`${body.serviceDate}T00:00:00.000Z`)
              : null,
            address: body.address,
            accountName: body.accountName ?? null,
            contactName: body.contactName ?? null,
            phone: body.phone ?? null,
            email: body.email ?? null,
            trailerServicePrice: body.trailerServicePrice,
            baseTonsIncluded: body.baseTonsIncluded ?? null,
            extraTonRate: body.extraTonRate ?? null,
            totalTons: body.totalTons ?? null,
            extraTons,
            totalAmount,
            hasFeeIncluded: body.hasFeeIncluded,
            paymentStatus: body.paymentStatus,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });
        await recordChangelog(tx, {
          entityType: 'dumpster_services',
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
    '/api/v1/dumpsters/:id',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = patchDumpsterSchema.parse(request.body);
      const authUser = request.authUser!;

      const existing = await prisma.dumpsterService.findUnique({
        where: { id },
      });
      if (!existing || existing.deletedAt !== null) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'DumpsterService not found',
        });
      }

      const { serviceDate, ...rest } = body;
      const updated = await prisma.$transaction(async (tx) => {
        const record = await tx.dumpsterService.update({
          where: { id },
          data: {
            ...rest,
            ...(serviceDate !== undefined
              ? {
                  serviceDate: serviceDate
                    ? new Date(`${serviceDate}T00:00:00.000Z`)
                    : null,
                }
              : {}),
            version: existing.version + 1,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });
        await recordChangelog(tx, {
          entityType: 'dumpster_services',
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

  app.post(
    '/api/v1/dumpsters/:id/payment-link',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = paymentLinkBodySchema.parse(request.body ?? {});
      const authUser = request.authUser!;

      const existing = await prisma.dumpsterService.findUnique({
        where: { id },
      });
      if (!existing || existing.deletedAt !== null) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'DumpsterService not found',
        });
      }

      const amountUsd = Number(
        existing.totalAmount ?? existing.trailerServicePrice,
      );
      const amountCents = Math.max(50, Math.round(amountUsd * 100));

      const session = await stripe.createDumpsterCheckoutSession({
        dumpsterId: existing.id,
        address: existing.address,
        amountCents,
        customerEmail: existing.email,
        successUrl: body.successUrl,
        cancelUrl: body.cancelUrl,
      });

      const updated = await prisma.$transaction(async (tx) => {
        const record = await tx.dumpsterService.update({
          where: { id },
          data: {
            paymentUrl: session.url,
            paymentStatus: DumpsterPaymentStatus.PENDING,
            version: existing.version + 1,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });
        await recordChangelog(tx, {
          entityType: 'dumpster_services',
          entityId: record.id,
          operation: SyncOperation.UPSERT,
          payload: record as unknown as Record<string, unknown>,
          originDeviceId: authUser.deviceId,
        });
        return record;
      });

      return reply.status(200).send({
        data: updated,
        checkout: session,
      });
    },
  );

  // --------------------------------------------------------------------------
  // Appointments
  // --------------------------------------------------------------------------
  app.get(
    '/api/v1/appointments',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async () => {
      const rows = await prisma.appointment.findMany({
        where: { deletedAt: null },
        orderBy: { startDate: 'desc' },
      });
      return { data: rows };
    },
  );

  app.post(
    '/api/v1/appointments',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request, reply) => {
      const body = appointmentInputSchema.parse(request.body);
      const authUser = request.authUser!;

      const created = await prisma.$transaction(async (tx) => {
        const record = await tx.appointment.create({
          data: {
            id: body.id ?? generateUuidV7(),
            assignedUserId: body.assignedUserId ?? null,
            assignedUserEmail: body.assignedUserEmail ?? null,
            subject: body.subject ?? null,
            message: body.message ?? null,
            customerName: body.customerName ?? null,
            customerEmail: body.customerEmail ?? null,
            startDate: new Date(body.startDate),
            startHour: body.startHour ?? null,
            endDate: body.endDate ? new Date(body.endDate) : null,
            notes: body.notes ?? null,
            status: body.status ?? AppointmentStatus.PENDING,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });
        await recordChangelog(tx, {
          entityType: 'appointments',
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
    '/api/v1/appointments/:id',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = patchAppointmentSchema.parse(request.body);
      const authUser = request.authUser!;

      const existing = await prisma.appointment.findUnique({ where: { id } });
      if (!existing || existing.deletedAt !== null) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Appointment not found',
        });
      }

      const { startDate, endDate, ...rest } = body;
      const updated = await prisma.$transaction(async (tx) => {
        const record = await tx.appointment.update({
          where: { id },
          data: {
            ...rest,
            ...(startDate ? { startDate: new Date(startDate) } : {}),
            ...(endDate !== undefined
              ? { endDate: endDate ? new Date(endDate) : null }
              : {}),
            version: existing.version + 1,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });
        await recordChangelog(tx, {
          entityType: 'appointments',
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

  // --------------------------------------------------------------------------
  // Users (Clientes y Staff)
  // --------------------------------------------------------------------------
  app.get(
    '/api/v1/users',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request) => {
      const { includeQuarantined, role } = request.query as {
        includeQuarantined?: string;
        role?: string;
      };
      const where: Prisma.UserWhereInput = {
        deletedAt: null,
        ...(includeQuarantined === 'true'
          ? {}
          : { accountStatus: { not: AccountStatus.QUARANTINED } }),
        ...(role ? { role: role as UserRole } : {}),
      };

      const users = await prisma.user.findMany({
        where,
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        select: {
          id: true,
          legacyUserId: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          username: true,
          role: true,
          accountStatus: true,
          isPreferred: true,
          isSuspectedSpam: true,
          version: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      return { data: users };
    },
  );

  app.post(
    '/api/v1/users',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request, reply) => {
      const body = createUserBodySchema.parse(request.body);
      const authUser = request.authUser!;

      if (
        authUser.role === UserRole.SALES &&
        body.role !== UserRole.CUSTOMER
      ) {
        return reply.status(403).send({
          error: 'FORBIDDEN',
          message: 'SALES role can only create CUSTOMER accounts',
        });
      }

      if (
        body.role === UserRole.SUPER_ADMIN &&
        authUser.role !== UserRole.SUPER_ADMIN
      ) {
        return reply.status(403).send({
          error: 'FORBIDDEN',
          message: 'Only SUPER_ADMIN can create SUPER_ADMIN accounts',
        });
      }

      const passwordHash = body.password
        ? await hashPasswordArgon2id(body.password)
        : null;
      const passwordAlgo = passwordHash
        ? PasswordAlgo.ARGON2ID
        : PasswordAlgo.NONE;

      const created = await prisma.$transaction(async (tx) => {
        const record = await tx.user.create({
          data: {
            id: body.id ?? generateUuidV7(),
            firstName: body.firstName,
            lastName: body.lastName,
            email: body.email ?? null,
            phone: body.phone ?? null,
            username: body.username ?? null,
            passwordHash,
            passwordAlgo,
            role: body.role,
            accountStatus: AccountStatus.ACTIVE,
            isPreferred: body.isPreferred,
            lastModifiedByDeviceId: authUser.deviceId,
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            username: true,
            role: true,
            accountStatus: true,
            isPreferred: true,
            version: true,
            createdAt: true,
            updatedAt: true,
          },
        });

        await recordChangelog(tx, {
          entityType: 'users',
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
}
