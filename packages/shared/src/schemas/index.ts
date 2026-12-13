import { z } from 'zod';
import {
  AppointmentStatus,
  DeliveryCategory,
  DeliveryPlanType,
  DeliveryStatus,
  DumpsterPaymentStatus,
  EstimateStatus,
  OrderDocumentType,
  OrderPaymentStatus,
  StockMovementReason,
  SyncOperation,
  TaxCalcType,
  UserRole,
} from '../enums.js';

export const uuidSchema = z.string().uuid();

export const syncOperationTypeSchema = z.enum([
  SyncOperation.UPSERT,
  SyncOperation.DELETE,
  SyncOperation.STOCK_DELTA,
]);

export const syncEntityTypeSchema = z.enum([
  'users',
  'branches',
  'app_settings',
  'categories',
  'products',
  'attributes',
  'attribute_values',
  'product_attribute_values',
  'product_media',
  'stock_items',
  'stock_movements',
  'orders',
  'order_items',
  'deliveries',
  'dumpster_services',
  'appointments',
  'worker_locations',
]);

export const syncOutboxOperationSchema = z.object({
  operationId: uuidSchema,
  entityType: syncEntityTypeSchema,
  entityId: uuidSchema,
  operation: syncOperationTypeSchema,
  expectedVersion: z.number().int().positive().optional(),
  payload: z.record(z.unknown()),
  createdAt: z.string().datetime(),
});

export const syncPushPayloadSchema = z.object({
  deviceId: uuidSchema,
  operations: z.array(syncOutboxOperationSchema).min(1).max(200),
});
export type SyncPushPayload = z.infer<typeof syncPushPayloadSchema>;

export const syncChangeRecordSchema = z.object({
  seq: z.union([z.number().int().nonnegative(), z.string()]),
  entityType: syncEntityTypeSchema,
  entityId: uuidSchema,
  operation: syncOperationTypeSchema,
  payload: z.record(z.unknown()),
  originDeviceId: uuidSchema.nullable().optional(),
  createdAt: z.string().datetime(),
});

export const syncPullResponseSchema = z.object({
  lastSeq: z.union([z.number().int().nonnegative(), z.string()]),
  hasMore: z.boolean(),
  changes: z.array(syncChangeRecordSchema),
});
export type SyncPullResponse = z.infer<typeof syncPullResponseSchema>;

export const userEntitySchema = z.object({
  id: uuidSchema,
  firstName: z.string().min(1).max(255),
  lastName: z.string().max(255),
  email: z.string().email().nullable().optional(),
  phone: z.string().max(255).nullable().optional(),
  username: z.string().max(255).nullable().optional(),
  role: z.enum([
    UserRole.SUPER_ADMIN,
    UserRole.ADMIN,
    UserRole.SALES,
    UserRole.CUSTOMER,
  ]),
  isPreferred: z.boolean().default(false),
  version: z.number().int().positive().default(1),
});

export const orderItemInputSchema = z.object({
  id: uuidSchema.optional(),
  productId: uuidSchema.nullable().optional(),
  quantity: z.number(),
  unitPrice: z.number().nullable().optional(),
  lineTotal: z.number().nullable().optional(),
  attributeValueIds: z.array(uuidSchema),
  productSnapshot: z.record(z.unknown()),
});

export const orderInputSchema = z.object({
  id: uuidSchema.optional(),
  clientTempCode: z.string().max(100).nullable().optional(),
  documentType: z.enum([
    OrderDocumentType.INVOICE,
    OrderDocumentType.ESTIMATE,
  ]),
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
  paymentStatus: z.enum([
    OrderPaymentStatus.UNPAID,
    OrderPaymentStatus.PAID,
    OrderPaymentStatus.PARTIAL,
    OrderPaymentStatus.CANCELLED,
    OrderPaymentStatus.REFUNDED,
  ]),
  isPreferredSale: z.boolean().default(false),
  customerId: uuidSchema.nullable().optional(),
  branchId: uuidSchema.nullable().optional(),
  taxCalcType: z.enum([TaxCalcType.PERCENTAGE, TaxCalcType.FIXED]).nullable().optional(),
  taxRate: z.number().nullable().optional(),
  subtotal: z.number(),
  taxAmount: z.number().nullable().optional(),
  deliveryFee: z.number().default(0),
  paymentFee: z.number().nullable().optional(),
  grandTotal: z.number().nullable().optional(),
  items: z.array(orderItemInputSchema).min(1),
});

export const stockDeltaSchema = z.object({
  stockItemId: uuidSchema,
  branchId: uuidSchema,
  productId: uuidSchema,
  deltaQty: z.number(),
  reason: z.enum([
    StockMovementReason.INITIAL_IMPORT,
    StockMovementReason.MANUAL_ADJUSTMENT,
    StockMovementReason.SALE_ORDER,
    StockMovementReason.ORDER_CANCEL,
    StockMovementReason.ORDER_EDIT,
    StockMovementReason.STOCK_TRANSFER,
    StockMovementReason.EXCEL_IMPORT,
  ]),
  referenceType: z.string().max(64).nullable().optional(),
  referenceId: uuidSchema.nullable().optional(),
  notes: z.string().max(1024).nullable().optional(),
  idempotencyKey: z.string().min(1).max(160),
});

export const deliveryInputSchema = z.object({
  id: uuidSchema.optional(),
  deliveryCategory: z.enum([
    DeliveryCategory.STANDARD,
    DeliveryCategory.DUMPSTER_WEIGHT,
  ]),
  deliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeSlot: z.string().min(1).max(64),
  planType: z.enum([DeliveryPlanType.PLANNED, DeliveryPlanType.ONLINE]),
  status: z.enum([
    DeliveryStatus.PENDING,
    DeliveryStatus.CONFIRMED,
    DeliveryStatus.ONLINE_CONFIRMED,
    DeliveryStatus.FINISHED,
    DeliveryStatus.UNSPECIFIED,
  ]),
  mapLocation: z.string().max(500).nullable().optional(),
  mapMarkerUrl: z.string().max(1024).nullable().optional(),
  notes: z.string().max(2048).nullable().optional(),
  assignedDriverId: uuidSchema.nullable().optional(),
  orderId: uuidSchema.nullable().optional(),
});

export const dumpsterInputSchema = z.object({
  id: uuidSchema.optional(),
  serviceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  address: z.string().min(1).max(255),
  accountName: z.string().max(255).nullable().optional(),
  contactName: z.string().max(255).nullable().optional(),
  phone: z.string().max(255).nullable().optional(),
  email: z.string().max(255).nullable().optional(),
  trailerServicePrice: z.number().default(500),
  baseTonsIncluded: z.number().int().nullable().optional(),
  extraTonRate: z.number().nullable().optional(),
  totalTons: z.number().nullable().optional(),
  extraTons: z.number().nullable().optional(),
  totalAmount: z.number().nullable().optional(),
  hasFeeIncluded: z.boolean().default(false),
  paymentStatus: z.enum([
    DumpsterPaymentStatus.PENDING,
    DumpsterPaymentStatus.PAID,
    DumpsterPaymentStatus.EXPIRED,
    DumpsterPaymentStatus.CANCELLED,
  ]),
});

export const appointmentInputSchema = z.object({
  id: uuidSchema.optional(),
  assignedUserId: uuidSchema.nullable().optional(),
  assignedUserEmail: z.string().max(500).nullable().optional(),
  subject: z.string().max(120).nullable().optional(),
  message: z.string().max(1024).nullable().optional(),
  customerName: z.string().max(100).nullable().optional(),
  customerEmail: z.string().max(80).nullable().optional(),
  startDate: z.string().datetime(),
  startHour: z.string().max(22).nullable().optional(),
  endDate: z.string().datetime().nullable().optional(),
  notes: z.string().max(1024).nullable().optional(),
  status: z.enum([
    AppointmentStatus.PENDING,
    AppointmentStatus.CONFIRMED,
    AppointmentStatus.DONE,
    AppointmentStatus.CANCELLED,
  ]),
});

export const loginInputSchema = z.object({
  identifier: z.string().trim().min(1).max(255),
  password: z.string().min(1).max(255),
  deviceName: z.string().trim().min(1).max(120),
  platform: z.enum(['windows', 'macos', 'linux', 'web']).default('windows'),
  appVersion: z.string().trim().max(32).optional(),
});
export type LoginInput = z.infer<typeof loginInputSchema>;

export const refreshInputSchema = z.object({
  refreshToken: z.string().min(20).max(512),
});
export type RefreshInput = z.infer<typeof refreshInputSchema>;
