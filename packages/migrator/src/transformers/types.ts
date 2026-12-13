import type {
  AccountStatus,
  AppointmentStatus,
  DeliveryCategory,
  DeliveryLegacySource,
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
  TaxCalcType,
  UserRole,
} from '@raingutters/shared';

export interface TransformedUser {
  id: string;
  legacyUserId: number;
  legacyCredentialId: number | null;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  username: string | null;
  passwordHash: string | null;
  passwordAlgo: PasswordAlgo;
  role: UserRole;
  accountStatus: AccountStatus;
  isPreferred: boolean;
  isSuspectedSpam: boolean;
  spamReason: string | null;
  emailVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TransformedBranch {
  id: string;
  legacyId: number;
  code: string;
  name: string;
  description: string | null;
  phone: string | null;
  address: string | null;
  email: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TransformedAppSetting {
  id: string;
  legacyId: number;
  singletonKey: string;
  tax1Type: TaxCalcType;
  tax1Value: number;
  tax2Type: TaxCalcType;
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
  createdAt: string;
  updatedAt: string;
}

export interface TransformedCategory {
  id: string;
  legacyId: number;
  name: string;
  slug: string;
  bannerStorageKey: string | null;
  description: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface TransformedProduct {
  id: string;
  legacyId: number;
  categoryId: string | null;
  legacyCategoryId: number | null;
  sku: string | null;
  productType: ProductType;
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
  createdAt: string;
  updatedAt: string;
}

export interface TransformedAttribute {
  id: string;
  legacyId: number;
  code: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransformedAttributeValue {
  id: string;
  legacyId: number;
  attributeId: string;
  name: string;
  defaultPriceDelta: number | null;
  extraTag: string | null;
  sortOrder: number | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TransformedProductAttributeValue {
  id: string;
  legacyId: number;
  productId: string;
  attributeValueId: string;
  priceDelta: number;
  createdAt: string;
  updatedAt: string;
}

export interface TransformedProductMedia {
  id: string;
  legacySource: MediaLegacySource;
  legacyId: number;
  productId: string | null;
  legacyProductId: number | null;
  attributeValueId: string | null;
  legacyAttributeValueId: number | null;
  mediaKind: MediaKind;
  fileExt: string | null;
  fileName: string;
  fileSizeBytes: number | null;
  storageKey: string;
  isFeatured: boolean;
  isOrphanedProduct: boolean;
  isOrphanedAttribute: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TransformedStockItem {
  id: string;
  legacySource: StockLegacySource;
  legacyId: number;
  branchId: string;
  productId: string;
  variantKey: string;
  attributeValueIds: string[];
  legacyAttributeValuesRaw: string | null;
  isOrphanedVariant: boolean;
  qtyOnHand: number;
  qtyOnRoad: number;
  createdAt: string;
  updatedAt: string;
}

export interface TransformedStockMovement {
  id: string;
  stockItemId: string;
  branchId: string;
  productId: string;
  deltaQty: number;
  balanceAfter: number | null;
  reason: StockMovementReason;
  referenceType: string | null;
  referenceId: string | null;
  notes: string | null;
  performedByUserId: string | null;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransformedOrder {
  id: string;
  legacyId: number;
  documentNumber: string;
  clientTempCode: string | null;
  documentType: OrderDocumentType;
  estimateStatus: EstimateStatus | null;
  paymentStatus: OrderPaymentStatus;
  isPreferredSale: boolean;
  customerId: string | null;
  legacyUserId: number;
  createdByUserId: string | null;
  branchId: string | null;
  legacyInventoryId: number | null;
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
  taxCalcType: TaxCalcType | null;
  taxRate: number | null;
  taxTypeRaw: string | null;
  deliveryFee: number;
  paymentFee: number | null;
  grandTotal: number | null;
  paymentMethod: string | null;
  paymentTxId: string | null;
  scheduledDatetimeRaw: string | null;
  scheduledDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TransformedOrderItem {
  id: string;
  legacyId: number;
  orderId: string;
  productId: string | null;
  legacyProductId: number;
  quantity: number;
  unitPrice: number | null;
  lineTotal: number | null;
  attributeValueIds: string[];
  productSnapshot: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface TransformedDelivery {
  id: string;
  legacySource: DeliveryLegacySource;
  legacyId: number;
  deliveryCategory: DeliveryCategory;
  deliveryDate: string;
  legacyDateRaw: string;
  timeSlot: string;
  planType: DeliveryPlanType;
  status: DeliveryStatus;
  legacyStatusRaw: string | null;
  mapLocation: string | null;
  mapMarkerUrl: string | null;
  notes: string | null;
  assignedDriverId: string | null;
  legacyUserId: number | null;
  orderId: string | null;
  legacyOrderId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface TransformedDumpsterService {
  id: string;
  legacyId: number;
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
  paymentStatus: DumpsterPaymentStatus;
  paymentDueAt: string | null;
  legacyPaymentDueRaw: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TransformedAppointment {
  id: string;
  legacyId: number;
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
  status: AppointmentStatus;
  legacyStatusRaw: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransformedWorkerLocation {
  id: string;
  legacyId: number;
  userId: string | null;
  legacyUserId: number | null;
  latitude: number;
  longitude: number;
  recordedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface MigrationWarning {
  code: string;
  table: string;
  legacyId?: number;
  message: string;
}

export interface SourceFinancialTotals {
  ordersSubtotalCents: number;
  ordersGrandTotalCents: number;
  ordersTaxCents: number;
  ordersDeliveryCents: number;
  dumpsterTotalAmountCents: number;
}

export interface TransformedDataset {
  branches: TransformedBranch[];
  appSettings: TransformedAppSetting[];
  categories: TransformedCategory[];
  products: TransformedProduct[];
  attributes: TransformedAttribute[];
  attributeValues: TransformedAttributeValue[];
  productAttributeValues: TransformedProductAttributeValue[];
  users: TransformedUser[];
  productMedia: TransformedProductMedia[];
  stockItems: TransformedStockItem[];
  stockMovements: TransformedStockMovement[];
  orders: TransformedOrder[];
  orderItems: TransformedOrderItem[];
  deliveries: TransformedDelivery[];
  dumpsterServices: TransformedDumpsterService[];
  appointments: TransformedAppointment[];
  workerLocations: TransformedWorkerLocation[];
  sourceCounts: Record<string, number>;
  excludedLegacyTables: Record<string, number>;
  sourceFinancials: SourceFinancialTotals;
  anomalies: {
    spamUsersQuarantined: number;
    orphanedMediaProducts: number;
    orphanedMediaAttributes: number;
    orphanedStockVariants: number;
    skippedStockMissingFk: number;
    deduplicatedStockKeys: number;
    deduplicatedProductAttrValues: number;
    orphanedOrderItemProducts: number;
    skippedOrderItemsMissingOrder: number;
    orphanedDeliveryOrders: number;
    nullPriceOrderItems: number;
    negativeStockItems: number;
    nullStockQuantitiesNormalized: number;
  };
  warnings: MigrationWarning[];
}
