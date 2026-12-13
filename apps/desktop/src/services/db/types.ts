import type {
  AccountStatus,
  AppointmentStatus,
  DeliveryCategory,
  DeliveryPlanType,
  DeliveryStatus,
  DumpsterPaymentStatus,
  EstimateStatus,
  MediaKind,
  MediaLegacySource,
  OrderDocumentType,
  OrderPaymentStatus,
  PasswordAlgo,
  ProductType,
  StockLegacySource,
  StockMovementReason,
  SyncOperation,
  TaxCalcType,
  UserRole,
} from '@raingutters/shared';

export interface BaseSyncEntity {
  id: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  lastModifiedByDeviceId?: string | null;
}

export interface UserEntity extends BaseSyncEntity {
  legacyUserId?: number | null;
  legacyCredentialId?: number | null;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  username: string | null;
  passwordHash?: string | null;
  passwordAlgo: PasswordAlgo | string;
  role: UserRole | string;
  accountStatus: AccountStatus | string;
  isPreferred: boolean;
  isSuspectedSpam: boolean;
  spamReason: string | null;
  emailVerifiedAt: string | null;
}

export interface WorkerLocationEntity extends BaseSyncEntity {
  legacyId?: number | null;
  userId: string | null;
  legacyUserId?: number | null;
  latitude: number;
  longitude: number;
  recordedAt: string;
}

export interface BranchEntity extends BaseSyncEntity {
  legacyId?: number | null;
  code: string;
  name: string;
  description: string | null;
  phone: string | null;
  address: string | null;
  email: string | null;
  isActive: boolean;
}

export interface AppSettingEntity extends BaseSyncEntity {
  legacyId?: number | null;
  singletonKey: string;
  tax1Type: TaxCalcType | string;
  tax1Value: number;
  tax2Type: TaxCalcType | string;
  tax2Value: number;
  paymentFeePercent: number;
  deliveryBaseFee: number;
  deliveryExtraFee: number;
  deliveryOriginLat: number | null;
  deliveryOriginLng: number | null;
  defaultBranchId: string | null;
  onlinePaymentEnabled: boolean;
  stripeEnabled: boolean;
  paypalEnabled: boolean;
  authorizenetEnabled: boolean;
}

export interface CategoryEntity extends BaseSyncEntity {
  legacyId?: number | null;
  name: string;
  slug: string;
  bannerStorageKey: string | null;
  description: string | null;
  sortOrder: number;
}

export interface ProductEntity extends BaseSyncEntity {
  legacyId?: number | null;
  categoryId: string | null;
  legacyCategoryId?: number | null;
  sku: string | null;
  productType: ProductType | string;
  name: string;
  slug: string;
  isActive: boolean;
  basePrice: number;
  description: string;
  sortOrder: number | null;
  isDecimal: boolean;
  isGutterFeet: boolean;
  copperRequest: boolean;
  metadata: Record<string, unknown> | null;
}

export interface AttributeEntity extends BaseSyncEntity {
  legacyId?: number | null;
  code: string;
  name: string;
}

export interface AttributeValueEntity extends BaseSyncEntity {
  legacyId?: number | null;
  attributeId: string;
  name: string;
  defaultPriceDelta: number | null;
  extraTag: string | null;
  sortOrder: number | null;
  isActive: boolean;
}

export interface ProductAttributeValueEntity extends BaseSyncEntity {
  legacyId?: number | null;
  productId: string;
  attributeValueId: string;
  priceDelta: number;
}

export interface ProductMediaEntity extends BaseSyncEntity {
  legacySource: MediaLegacySource | string;
  legacyId?: number | null;
  productId: string | null;
  legacyProductId?: number | null;
  attributeValueId: string | null;
  legacyAttributeValueId?: number | null;
  mediaKind: MediaKind | string;
  fileExt: string | null;
  fileName: string;
  fileSizeBytes: number | null;
  storageKey: string;
  isFeatured: boolean;
  isOrphanedProduct: boolean;
  isOrphanedAttribute: boolean;
}

export interface StockItemEntity extends BaseSyncEntity {
  legacySource?: StockLegacySource | string | null;
  legacyId?: number | null;
  branchId: string;
  productId: string;
  variantKey: string;
  attributeValueIds: string[];
  legacyAttributeValuesRaw?: string | null;
  isOrphanedVariant: boolean;
  qtyOnHand: number;
  qtyOnRoad: number;
}

export interface StockMovementEntity extends BaseSyncEntity {
  stockItemId: string;
  branchId: string;
  productId: string;
  deltaQty: number;
  balanceAfter: number | null;
  reason: StockMovementReason | string;
  referenceType: string | null;
  referenceId: string | null;
  notes: string | null;
  performedByUserId: string | null;
  idempotencyKey: string;
}

export interface OrderEntity extends BaseSyncEntity {
  legacyId?: number | null;
  documentNumber: string;
  clientTempCode: string | null;
  documentType: OrderDocumentType | string;
  estimateStatus: EstimateStatus | string | null;
  paymentStatus: OrderPaymentStatus | string;
  isPreferredSale: boolean;
  customerId: string | null;
  legacyUserId?: number | null;
  createdByUserId: string | null;
  branchId: string | null;
  legacyInventoryId?: number | null;
  billingCountry: string;
  billingFirstName: string;
  billingLastName: string;
  billingAddress: string;
  billingAddress2: string | null;
  billingCity: string;
  billingState: string;
  billingPostcode: string;
  billingEmail: string | null;
  billingPhone: string;
  shippingCountry: string;
  shippingFirstName: string;
  shippingLastName: string;
  shippingAddress: string;
  shippingAddress2: string | null;
  shippingCity: string;
  shippingState: string;
  shippingPostcode: string;
  shippingEmail: string | null;
  shippingPhone: string;
  differentShip: boolean;
  pickupOnStore: boolean;
  checkoutNotes: string | null;
  subtotal: number;
  taxAmount: number | null;
  taxCalcType: TaxCalcType | string | null;
  taxRate: number | null;
  taxTypeRaw?: string | null;
  deliveryFee: number;
  paymentFee: number | null;
  grandTotal: number | null;
  paymentMethod: string | null;
  paymentTxId: string | null;
  scheduledDatetimeRaw?: string | null;
  scheduledDate: string | null;
}

export interface OrderItemEntity extends BaseSyncEntity {
  legacyId?: number | null;
  orderId: string;
  productId: string | null;
  legacyProductId?: number | null;
  quantity: number;
  unitPrice: number | null;
  lineTotal: number | null;
  attributeValueIds: string[];
  productSnapshot: Record<string, unknown>;
}

export interface DeliveryEntity extends BaseSyncEntity {
  legacySource: string;
  legacyId?: number | null;
  deliveryCategory: DeliveryCategory | string;
  deliveryDate: string;
  legacyDateRaw?: string | null;
  timeSlot: string;
  planType: DeliveryPlanType | string;
  status: DeliveryStatus | string;
  legacyStatusRaw?: string | null;
  mapLocation: string | null;
  mapMarkerUrl: string | null;
  notes: string | null;
  assignedDriverId: string | null;
  legacyUserId?: number | null;
  orderId: string | null;
  legacyOrderId?: number | null;
}

export interface DumpsterServiceEntity extends BaseSyncEntity {
  legacyId?: number | null;
  serviceDate: string | null;
  address: string;
  accountName: string | null;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  trailerServicePrice: number;
  baseTonsIncluded: number | null;
  extraTonRate: number | null;
  totalTons: number | null;
  extraTons: number | null;
  totalAmount: number | null;
  hasFeeIncluded: boolean;
  paymentUrl: string | null;
  paymentStatus: DumpsterPaymentStatus | string;
  paymentDueAt: string | null;
  legacyPaymentDueRaw?: string | null;
}

export interface AppointmentEntity extends BaseSyncEntity {
  legacyId?: number | null;
  assignedUserId: string | null;
  assignedUserEmail: string | null;
  subject: string | null;
  message: string | null;
  customerName: string | null;
  customerEmail: string | null;
  startDate: string;
  startHour: string | null;
  endDate: string | null;
  notes: string | null;
  status: AppointmentStatus | string;
  legacyStatusRaw?: string | null;
}

export type SyncEntityTable =
  | 'users'
  | 'worker_locations'
  | 'branches'
  | 'app_settings'
  | 'categories'
  | 'products'
  | 'attributes'
  | 'attribute_values'
  | 'product_attribute_values'
  | 'product_media'
  | 'stock_items'
  | 'stock_movements'
  | 'orders'
  | 'order_items'
  | 'deliveries'
  | 'dumpster_services'
  | 'appointments';

export interface SyncStateRow {
  id: number;
  deviceId: string;
  lastSeq: number;
  lastPullAt: string | null;
  lastPushAt: string | null;
}

export type SyncOutboxStatus = 'PENDING' | 'SYNCED' | 'CONFLICT' | 'FAILED';

export interface SyncOutboxRow {
  operationId: string;
  entityType: SyncEntityTable;
  entityId: string;
  operation: SyncOperation | string;
  expectedVersion: number | null;
  payloadJson: string;
  status: SyncOutboxStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConflictDetail {
  operationId: string;
  entityType: SyncEntityTable;
  entityId: string;
  operation: string;
  expectedVersion: number | null;
  localPayload: Record<string, unknown>;
  serverVersion: number;
  serverRecord: Record<string, unknown>;
  detectedAt: string;
}

export type DeferredJobType = 'SEND_INVOICE_EMAIL' | 'CREATE_STRIPE_LINK';

export interface DeferredJobRow {
  id: string;
  jobType: DeferredJobType;
  targetId: string;
  payloadJson: string;
  status: 'PENDING' | 'DONE' | 'FAILED';
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocalDb {
  init(): Promise<void>;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  execute(sql: string, params?: unknown[]): Promise<{ changes: number }>;
  transaction<T>(fn: (db: LocalDb) => Promise<T>): Promise<T>;
  close?(): Promise<void>;
}
