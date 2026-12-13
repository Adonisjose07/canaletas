import type { FastifyInstance } from 'fastify';
import { Prisma, type PrismaClient } from '@raingutters/database';
import {
  EstimateStatus,
  OrderDocumentType,
  OrderPaymentStatus,
  SyncOperation,
  UserRole,
  generateUuidV7,
  orderInputSchema,
  roundMoney,
} from '@raingutters/shared';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../plugins/auth.js';
import { recordChangelog } from '../sync/sync.service.js';

const ALL_STAFF = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SALES];
const ADMIN_STAFF = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

const listOrdersQuerySchema = z.object({
  documentType: z
    .enum([OrderDocumentType.INVOICE, OrderDocumentType.ESTIMATE])
    .optional(),
  branchId: z.string().uuid().optional(),
  paymentStatus: z
    .enum([
      OrderPaymentStatus.UNPAID,
      OrderPaymentStatus.PAID,
      OrderPaymentStatus.PARTIAL,
      OrderPaymentStatus.CANCELLED,
      OrderPaymentStatus.REFUNDED,
    ])
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

const createOrderBodySchema = orderInputSchema.extend({
  billingFirstName: z.string().max(255).default('N/A'),
  billingLastName: z.string().max(255).default('N/A'),
  billingAddress: z.string().max(255).default('N/A'),
  billingCity: z.string().max(255).default('N/A'),
  billingState: z.string().max(255).default('N/A'),
  billingPostcode: z.string().max(255).default('00000'),
  billingEmail: z.string().max(255).nullable().optional(),
  billingPhone: z.string().max(255).default(''),
  shippingFirstName: z.string().max(255).optional(),
  shippingLastName: z.string().max(255).optional(),
  shippingAddress: z.string().max(255).optional(),
  shippingCity: z.string().max(255).optional(),
  shippingState: z.string().max(255).optional(),
  shippingPostcode: z.string().max(255).optional(),
  shippingEmail: z.string().max(255).nullable().optional(),
  shippingPhone: z.string().max(255).optional(),
  differentShip: z.boolean().default(false),
  pickupOnStore: z.boolean().default(false),
  checkoutNotes: z.string().max(1024).nullable().optional(),
  paymentMethod: z.string().max(255).nullable().optional(),
  paymentTxId: z.string().max(255).nullable().optional(),
});

const patchOrderBodySchema = z.object({
  expectedVersion: z.number().int().positive().optional(),
  paymentStatus: z
    .enum([
      OrderPaymentStatus.UNPAID,
      OrderPaymentStatus.PAID,
      OrderPaymentStatus.PARTIAL,
      OrderPaymentStatus.CANCELLED,
      OrderPaymentStatus.REFUNDED,
    ])
    .optional(),
  estimateStatus: z
    .enum([
      EstimateStatus.DRAFT,
      EstimateStatus.SENT,
      EstimateStatus.APPROVED,
      EstimateStatus.REJECTED,
      EstimateStatus.CONVERTED,
    ])
    .nullable()
    .optional(),
  checkoutNotes: z.string().max(1024).nullable().optional(),
  subtotal: z.number().optional(),
  taxAmount: z.number().nullable().optional(),
  deliveryFee: z.number().optional(),
  paymentFee: z.number().nullable().optional(),
  grandTotal: z.number().nullable().optional(),
  paymentMethod: z.string().max(255).nullable().optional(),
  paymentTxId: z.string().max(255).nullable().optional(),
});

export function registerOrderRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
): void {
  app.get(
    '/api/v1/orders',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request) => {
      const query = listOrdersQuerySchema.parse(request.query);
      const where: Prisma.OrderWhereInput = {
        deletedAt: null,
        ...(query.documentType ? { documentType: query.documentType } : {}),
        ...(query.branchId ? { branchId: query.branchId } : {}),
        ...(query.paymentStatus ? { paymentStatus: query.paymentStatus } : {}),
      };

      const skip = (query.page - 1) * query.pageSize;
      const [orders, total] = await Promise.all([
        prisma.order.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip,
          take: query.pageSize,
          include: {
            branch: { select: { id: true, code: true, name: true } },
            items: { where: { deletedAt: null } },
          },
        }),
        prisma.order.count({ where }),
      ]);

      return {
        data: orders,
        pagination: {
          page: query.page,
          pageSize: query.pageSize,
          total,
        },
      };
    },
  );

  app.get(
    '/api/v1/orders/:id',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const order = await prisma.order.findUnique({
        where: { id },
        include: {
          branch: true,
          customer: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
              isPreferred: true,
            },
          },
          items: { where: { deletedAt: null } },
          deliveries: { where: { deletedAt: null } },
        },
      });

      if (!order || order.deletedAt !== null) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Order not found',
        });
      }

      return reply.status(200).send({ data: order });
    },
  );

  app.post(
    '/api/v1/orders',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request, reply) => {
      const body = createOrderBodySchema.parse(request.body);
      const authUser = request.authUser!;
      const orderId = body.id ?? generateUuidV7();
      const prefix =
        body.documentType === OrderDocumentType.ESTIMATE ? 'EST' : 'INV';
      const documentNumber = `${prefix}-${Date.now()}-${orderId.slice(0, 6).toUpperCase()}`;

      const created = await prisma.$transaction(async (tx) => {
        const order = await tx.order.create({
          data: {
            id: orderId,
            documentNumber,
            clientTempCode: body.clientTempCode ?? null,
            documentType: body.documentType,
            estimateStatus: body.estimateStatus ?? null,
            paymentStatus: body.paymentStatus,
            isPreferredSale: body.isPreferredSale,
            customerId: body.customerId ?? null,
            createdByUserId: authUser.userId,
            branchId: body.branchId ?? null,
            billingFirstName: body.billingFirstName,
            billingLastName: body.billingLastName,
            billingAddress: body.billingAddress,
            billingCity: body.billingCity,
            billingState: body.billingState,
            billingPostcode: body.billingPostcode,
            billingEmail: body.billingEmail ?? null,
            billingPhone: body.billingPhone,
            shippingFirstName: body.shippingFirstName ?? body.billingFirstName,
            shippingLastName: body.shippingLastName ?? body.billingLastName,
            shippingAddress: body.shippingAddress ?? body.billingAddress,
            shippingCity: body.shippingCity ?? body.billingCity,
            shippingState: body.shippingState ?? body.billingState,
            shippingPostcode: body.shippingPostcode ?? body.billingPostcode,
            shippingEmail: body.shippingEmail ?? body.billingEmail ?? null,
            shippingPhone: body.shippingPhone ?? body.billingPhone,
            differentShip: body.differentShip,
            pickupOnStore: body.pickupOnStore,
            checkoutNotes: body.checkoutNotes ?? null,
            subtotal: roundMoney(body.subtotal),
            taxAmount:
              body.taxAmount !== undefined && body.taxAmount !== null
                ? roundMoney(body.taxAmount)
                : null,
            taxCalcType: body.taxCalcType ?? null,
            taxRate: body.taxRate ?? null,
            deliveryFee: roundMoney(body.deliveryFee),
            paymentFee:
              body.paymentFee !== undefined && body.paymentFee !== null
                ? roundMoney(body.paymentFee)
                : null,
            grandTotal:
              body.grandTotal !== undefined && body.grandTotal !== null
                ? roundMoney(body.grandTotal)
                : null,
            paymentMethod: body.paymentMethod ?? null,
            paymentTxId: body.paymentTxId ?? null,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });

        await recordChangelog(tx, {
          entityType: 'orders',
          entityId: order.id,
          operation: SyncOperation.UPSERT,
          payload: order as unknown as Record<string, unknown>,
          originDeviceId: authUser.deviceId,
        });

        const createdItems = [];
        for (const item of body.items) {
          const itemId = item.id ?? generateUuidV7();
          const lineTotal =
            item.lineTotal !== undefined && item.lineTotal !== null
              ? roundMoney(item.lineTotal)
              : item.unitPrice !== undefined && item.unitPrice !== null
                ? roundMoney(item.quantity * item.unitPrice)
                : null;

          const oi = await tx.orderItem.create({
            data: {
              id: itemId,
              orderId: order.id,
              productId: item.productId ?? null,
              quantity: item.quantity,
              unitPrice: item.unitPrice ?? null,
              lineTotal,
              attributeValueIds: item.attributeValueIds,
              productSnapshot: item.productSnapshot as Prisma.InputJsonValue,
              lastModifiedByDeviceId: authUser.deviceId,
            },
          });
          createdItems.push(oi);

          await recordChangelog(tx, {
            entityType: 'order_items',
            entityId: oi.id,
            operation: SyncOperation.UPSERT,
            payload: oi as unknown as Record<string, unknown>,
            originDeviceId: authUser.deviceId,
          });
        }

        return { ...order, items: createdItems };
      });

      return reply.status(201).send({ data: created });
    },
  );

  app.patch(
    '/api/v1/orders/:id',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = patchOrderBodySchema.parse(request.body);
      const authUser = request.authUser!;

      const existing = await prisma.order.findUnique({ where: { id } });
      if (!existing || existing.deletedAt !== null) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Order not found',
        });
      }

      const isAdmin =
        authUser.role === UserRole.ADMIN ||
        authUser.role === UserRole.SUPER_ADMIN;
      if (existing.paymentStatus === OrderPaymentStatus.PAID && !isAdmin) {
        return reply.status(403).send({
          error: 'ORDER_IMMUTABLE_PAID',
          message: 'Paid invoices can only be edited by ADMIN or SUPER_ADMIN',
        });
      }

      if (
        body.expectedVersion !== undefined &&
        existing.version !== body.expectedVersion
      ) {
        return reply.status(409).send({
          error: 'VERSION_CONFLICT',
          message: 'Order was modified by another device',
          serverVersion: existing.version,
        });
      }

      const { expectedVersion: _ignored, ...updates } = body;
      const updated = await prisma.$transaction(async (tx) => {
        const record = await tx.order.update({
          where: { id },
          data: {
            ...updates,
            version: existing.version + 1,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });

        await recordChangelog(tx, {
          entityType: 'orders',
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
    '/api/v1/orders/:id/convert',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const authUser = request.authUser!;

      const existing = await prisma.order.findUnique({ where: { id } });
      if (!existing || existing.deletedAt !== null) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Estimate not found',
        });
      }

      if (existing.documentType !== OrderDocumentType.ESTIMATE) {
        return reply.status(400).send({
          error: 'ALREADY_INVOICE',
          message: 'Order is already an invoice',
        });
      }

      const nextDocNum = existing.documentNumber.startsWith('EST-')
        ? `INV-${existing.documentNumber.slice(4)}`
        : `INV-${Date.now()}-${existing.id.slice(0, 6).toUpperCase()}`;

      const converted = await prisma.$transaction(async (tx) => {
        const record = await tx.order.update({
          where: { id },
          data: {
            documentType: OrderDocumentType.INVOICE,
            estimateStatus: EstimateStatus.CONVERTED,
            documentNumber: nextDocNum,
            version: existing.version + 1,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });

        await recordChangelog(tx, {
          entityType: 'orders',
          entityId: record.id,
          operation: SyncOperation.UPSERT,
          payload: record as unknown as Record<string, unknown>,
          originDeviceId: authUser.deviceId,
        });

        await tx.auditLog.create({
          data: {
            id: generateUuidV7(),
            actorUserId: authUser.userId,
            deviceId: authUser.deviceId,
            ipAddress: request.ip,
            action: 'ESTIMATE_CONVERTED_TO_INVOICE',
            entityType: 'orders',
            entityId: record.id,
          },
        });

        return record;
      });

      return reply.status(200).send({ data: converted });
    },
  );

  app.delete(
    '/api/v1/orders/:id',
    { preHandler: [authenticate, requireRoles(...ADMIN_STAFF)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const authUser = request.authUser!;

      const existing = await prisma.order.findUnique({ where: { id } });
      if (!existing || existing.deletedAt !== null) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Order not found',
        });
      }

      const deleted = await prisma.$transaction(async (tx) => {
        const record = await tx.order.update({
          where: { id },
          data: {
            deletedAt: new Date(),
            version: existing.version + 1,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });

        await recordChangelog(tx, {
          entityType: 'orders',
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
