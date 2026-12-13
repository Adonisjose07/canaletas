import type { FastifyInstance } from 'fastify';
import { Prisma, type PrismaClient } from '@raingutters/database';
import {
  ProductType,
  SyncOperation,
  UserRole,
  generateUuidV7,
} from '@raingutters/shared';
import { z } from 'zod';
import { authenticate, requireRoles } from '../../plugins/auth.js';
import { recordChangelog } from '../sync/sync.service.js';

const ALL_STAFF = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SALES];
const ADMIN_STAFF = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

const createCategorySchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(255),
  slug: z.string().trim().min(1).max(255),
  bannerStorageKey: z.string().max(255).nullable().optional(),
  description: z.string().max(1000).nullable().optional(),
  sortOrder: z.number().int().default(0),
});

const createProductSchema = z.object({
  id: z.string().uuid().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  sku: z.string().max(64).nullable().optional(),
  productType: z
    .enum([ProductType.PHYSICAL, ProductType.SERVICE])
    .default(ProductType.PHYSICAL),
  name: z.string().trim().min(1).max(300),
  slug: z.string().trim().min(1).max(255),
  isActive: z.boolean().default(true),
  basePrice: z.number().min(0).default(0),
  description: z.string().default(''),
  sortOrder: z.number().int().nullable().optional(),
  isDecimal: z.boolean().default(false),
  isGutterFeet: z.boolean().default(false),
  copperRequest: z.boolean().default(false),
  metadata: z.record(z.unknown()).nullable().optional(),
});

const updateProductSchema = createProductSchema.partial().omit({ id: true });

export function registerCatalogRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
): void {
  app.get(
    '/api/v1/catalog/categories',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async () => {
      const categories = await prisma.category.findMany({
        where: { deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      });
      return { data: categories };
    },
  );

  app.post(
    '/api/v1/catalog/categories',
    { preHandler: [authenticate, requireRoles(...ADMIN_STAFF)] },
    async (request, reply) => {
      const body = createCategorySchema.parse(request.body);
      const authUser = request.authUser!;

      const created = await prisma.$transaction(async (tx) => {
        const record = await tx.category.create({
          data: {
            id: body.id ?? generateUuidV7(),
            name: body.name,
            slug: body.slug,
            bannerStorageKey: body.bannerStorageKey ?? null,
            description: body.description ?? null,
            sortOrder: body.sortOrder,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });
        await recordChangelog(tx, {
          entityType: 'categories',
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

  app.get(
    '/api/v1/catalog/products',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async (request) => {
      const { activeOnly } = request.query as { activeOnly?: string };
      const where: Prisma.ProductWhereInput = {
        deletedAt: null,
        ...(activeOnly === 'true' ? { isActive: true } : {}),
      };

      const products = await prisma.product.findMany({
        where,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        include: {
          attributeValues: {
            where: { deletedAt: null },
            include: { attributeValue: true },
          },
          media: {
            where: { deletedAt: null },
          },
        },
      });
      return { data: products };
    },
  );

  app.post(
    '/api/v1/catalog/products',
    { preHandler: [authenticate, requireRoles(...ADMIN_STAFF)] },
    async (request, reply) => {
      const body = createProductSchema.parse(request.body);
      const authUser = request.authUser!;

      const created = await prisma.$transaction(async (tx) => {
        const record = await tx.product.create({
          data: {
            id: body.id ?? generateUuidV7(),
            categoryId: body.categoryId ?? null,
            sku: body.sku ?? null,
            productType: body.productType,
            name: body.name,
            slug: body.slug,
            isActive: body.isActive,
            basePrice: body.basePrice,
            description: body.description,
            sortOrder: body.sortOrder ?? null,
            isDecimal: body.isDecimal,
            isGutterFeet: body.isGutterFeet,
            copperRequest: body.copperRequest,
            metadata:
              body.metadata === undefined
                ? Prisma.JsonNull
                : body.metadata === null
                  ? Prisma.JsonNull
                  : (body.metadata as Prisma.InputJsonValue),
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });
        await recordChangelog(tx, {
          entityType: 'products',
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
    '/api/v1/catalog/products/:id',
    { preHandler: [authenticate, requireRoles(...ADMIN_STAFF)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateProductSchema.parse(request.body);
      const authUser = request.authUser!;

      const existing = await prisma.product.findUnique({ where: { id } });
      if (!existing || existing.deletedAt !== null) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Product not found',
        });
      }

      const { metadata, ...scalarFields } = body;
      const updated = await prisma.$transaction(async (tx) => {
        const record = await tx.product.update({
          where: { id },
          data: {
            ...scalarFields,
            ...(metadata !== undefined
              ? {
                  metadata:
                    metadata === null
                      ? Prisma.JsonNull
                      : (metadata as Prisma.InputJsonValue),
                }
              : {}),
            version: existing.version + 1,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });
        await recordChangelog(tx, {
          entityType: 'products',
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
    '/api/v1/catalog/products/:id',
    { preHandler: [authenticate, requireRoles(...ADMIN_STAFF)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const authUser = request.authUser!;

      const existing = await prisma.product.findUnique({ where: { id } });
      if (!existing || existing.deletedAt !== null) {
        return reply.status(404).send({
          error: 'NOT_FOUND',
          message: 'Product not found',
        });
      }

      const deleted = await prisma.$transaction(async (tx) => {
        const record = await tx.product.update({
          where: { id },
          data: {
            deletedAt: new Date(),
            isActive: false,
            version: existing.version + 1,
            lastModifiedByDeviceId: authUser.deviceId,
          },
        });
        await recordChangelog(tx, {
          entityType: 'products',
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

  app.get(
    '/api/v1/catalog/attributes',
    { preHandler: [authenticate, requireRoles(...ALL_STAFF)] },
    async () => {
      const attributes = await prisma.attribute.findMany({
        where: { deletedAt: null },
        orderBy: { name: 'asc' },
        include: {
          values: {
            where: { deletedAt: null, isActive: true },
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          },
        },
      });
      return { data: attributes };
    },
  );
}
