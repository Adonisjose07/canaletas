export const UserRole = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  SALES: 'SALES',
  CUSTOMER: 'CUSTOMER',
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const AccountStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  QUARANTINED: 'QUARANTINED',
} as const;
export type AccountStatus = (typeof AccountStatus)[keyof typeof AccountStatus];

export const PasswordAlgo = {
  BCRYPT_LEGACY: 'BCRYPT_LEGACY',
  ARGON2ID: 'ARGON2ID',
  NONE: 'NONE',
} as const;
export type PasswordAlgo = (typeof PasswordAlgo)[keyof typeof PasswordAlgo];

export const TaxCalcType = {
  PERCENTAGE: 'PERCENTAGE',
  FIXED: 'FIXED',
} as const;
export type TaxCalcType = (typeof TaxCalcType)[keyof typeof TaxCalcType];

export const ProductType = {
  PHYSICAL: 'PHYSICAL',
  SERVICE: 'SERVICE',
} as const;
export type ProductType = (typeof ProductType)[keyof typeof ProductType];

export const MediaKind = {
  GALLERY: 'GALLERY',
  ATTRIBUTE_VARIANT: 'ATTRIBUTE_VARIANT',
} as const;
export type MediaKind = (typeof MediaKind)[keyof typeof MediaKind];

export const MediaLegacySource = {
  PRODUCT_MEDIA: 'PRODUCT_MEDIA',
  ATTRIBUTE_IMAGE: 'ATTRIBUTE_IMAGE',
} as const;
export type MediaLegacySource =
  (typeof MediaLegacySource)[keyof typeof MediaLegacySource];

export const StockLegacySource = {
  PRODUCT_QUANTITIES: 'PRODUCT_QUANTITIES',
  PRODUCT_QUANTITY: 'PRODUCT_QUANTITY',
} as const;
export type StockLegacySource =
  (typeof StockLegacySource)[keyof typeof StockLegacySource];

export const StockMovementReason = {
  INITIAL_IMPORT: 'INITIAL_IMPORT',
  MANUAL_ADJUSTMENT: 'MANUAL_ADJUSTMENT',
  SALE_ORDER: 'SALE_ORDER',
  ORDER_CANCEL: 'ORDER_CANCEL',
  ORDER_EDIT: 'ORDER_EDIT',
  STOCK_TRANSFER: 'STOCK_TRANSFER',
  EXCEL_IMPORT: 'EXCEL_IMPORT',
} as const;
export type StockMovementReason =
  (typeof StockMovementReason)[keyof typeof StockMovementReason];

export const OrderDocumentType = {
  INVOICE: 'INVOICE',
  ESTIMATE: 'ESTIMATE',
} as const;
export type OrderDocumentType =
  (typeof OrderDocumentType)[keyof typeof OrderDocumentType];

export const EstimateStatus = {
  DRAFT: 'DRAFT',
  SENT: 'SENT',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  CONVERTED: 'CONVERTED',
} as const;
export type EstimateStatus =
  (typeof EstimateStatus)[keyof typeof EstimateStatus];

export const OrderPaymentStatus = {
  UNPAID: 'UNPAID',
  PAID: 'PAID',
  PARTIAL: 'PARTIAL',
  CANCELLED: 'CANCELLED',
  REFUNDED: 'REFUNDED',
} as const;
export type OrderPaymentStatus =
  (typeof OrderPaymentStatus)[keyof typeof OrderPaymentStatus];

export const DeliveryCategory = {
  STANDARD: 'STANDARD',
  DUMPSTER_WEIGHT: 'DUMPSTER_WEIGHT',
} as const;
export type DeliveryCategory =
  (typeof DeliveryCategory)[keyof typeof DeliveryCategory];

export const DeliveryPlanType = {
  PLANNED: 'PLANNED',
  ONLINE: 'ONLINE',
} as const;
export type DeliveryPlanType =
  (typeof DeliveryPlanType)[keyof typeof DeliveryPlanType];

export const DeliveryStatus = {
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  ONLINE_CONFIRMED: 'ONLINE_CONFIRMED',
  FINISHED: 'FINISHED',
  UNSPECIFIED: 'UNSPECIFIED',
} as const;
export type DeliveryStatus =
  (typeof DeliveryStatus)[keyof typeof DeliveryStatus];

export const DeliveryLegacySource = {
  DELIVERS: 'DELIVERS',
  DELIVERS_WEIGHT: 'DELIVERS_WEIGHT',
} as const;
export type DeliveryLegacySource =
  (typeof DeliveryLegacySource)[keyof typeof DeliveryLegacySource];

export const DumpsterPaymentStatus = {
  PENDING: 'PENDING',
  PAID: 'PAID',
  EXPIRED: 'EXPIRED',
  CANCELLED: 'CANCELLED',
} as const;
export type DumpsterPaymentStatus =
  (typeof DumpsterPaymentStatus)[keyof typeof DumpsterPaymentStatus];

export const AppointmentStatus = {
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  DONE: 'DONE',
  CANCELLED: 'CANCELLED',
} as const;
export type AppointmentStatus =
  (typeof AppointmentStatus)[keyof typeof AppointmentStatus];

export const SyncOperation = {
  UPSERT: 'UPSERT',
  DELETE: 'DELETE',
  STOCK_DELTA: 'STOCK_DELTA',
} as const;
export type SyncOperation =
  (typeof SyncOperation)[keyof typeof SyncOperation];
