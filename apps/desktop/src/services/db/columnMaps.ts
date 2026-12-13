import type { SyncEntityTable } from './types.js';

export interface TableSchemaMeta {
  columns: readonly string[];
  booleanColumns: readonly string[];
  jsonColumns: readonly string[];
}

export const TABLE_META: Record<SyncEntityTable, TableSchemaMeta> = {
  users: {
    columns: [
      'id',
      'legacy_user_id',
      'legacy_credential_id',
      'first_name',
      'last_name',
      'email',
      'phone',
      'username',
      'password_hash',
      'password_algo',
      'role',
      'account_status',
      'is_preferred',
      'is_suspected_spam',
      'spam_reason',
      'email_verified_at',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: ['is_preferred', 'is_suspected_spam'],
    jsonColumns: [],
  },
  worker_locations: {
    columns: [
      'id',
      'legacy_id',
      'user_id',
      'legacy_user_id',
      'latitude',
      'longitude',
      'recorded_at',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: [],
    jsonColumns: [],
  },
  branches: {
    columns: [
      'id',
      'legacy_id',
      'code',
      'name',
      'description',
      'phone',
      'address',
      'email',
      'is_active',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: ['is_active'],
    jsonColumns: [],
  },
  app_settings: {
    columns: [
      'id',
      'legacy_id',
      'singleton_key',
      'tax1_type',
      'tax1_value',
      'tax2_type',
      'tax2_value',
      'payment_fee_percent',
      'delivery_base_fee',
      'delivery_extra_fee',
      'delivery_origin_lat',
      'delivery_origin_lng',
      'default_branch_id',
      'online_payment_enabled',
      'stripe_enabled',
      'paypal_enabled',
      'authorizenet_enabled',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: [
      'online_payment_enabled',
      'stripe_enabled',
      'paypal_enabled',
      'authorizenet_enabled',
    ],
    jsonColumns: [],
  },
  categories: {
    columns: [
      'id',
      'legacy_id',
      'name',
      'slug',
      'banner_storage_key',
      'description',
      'sort_order',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: [],
    jsonColumns: [],
  },
  products: {
    columns: [
      'id',
      'legacy_id',
      'category_id',
      'legacy_category_id',
      'sku',
      'product_type',
      'name',
      'slug',
      'is_active',
      'base_price',
      'description',
      'sort_order',
      'is_decimal',
      'is_gutter_feet',
      'copper_request',
      'metadata',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: ['is_active', 'is_decimal', 'is_gutter_feet', 'copper_request'],
    jsonColumns: ['metadata'],
  },
  attributes: {
    columns: [
      'id',
      'legacy_id',
      'code',
      'name',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: [],
    jsonColumns: [],
  },
  attribute_values: {
    columns: [
      'id',
      'legacy_id',
      'attribute_id',
      'name',
      'default_price_delta',
      'extra_tag',
      'sort_order',
      'is_active',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: ['is_active'],
    jsonColumns: [],
  },
  product_attribute_values: {
    columns: [
      'id',
      'legacy_id',
      'product_id',
      'attribute_value_id',
      'price_delta',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: [],
    jsonColumns: [],
  },
  product_media: {
    columns: [
      'id',
      'legacy_source',
      'legacy_id',
      'product_id',
      'legacy_product_id',
      'attribute_value_id',
      'legacy_attribute_value_id',
      'media_kind',
      'file_ext',
      'file_name',
      'file_size_bytes',
      'storage_key',
      'is_featured',
      'is_orphaned_product',
      'is_orphaned_attribute',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: ['is_featured', 'is_orphaned_product', 'is_orphaned_attribute'],
    jsonColumns: [],
  },
  stock_items: {
    columns: [
      'id',
      'legacy_source',
      'legacy_id',
      'branch_id',
      'product_id',
      'variant_key',
      'attribute_value_ids',
      'legacy_attribute_values_raw',
      'is_orphaned_variant',
      'qty_on_hand',
      'qty_on_road',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: ['is_orphaned_variant'],
    jsonColumns: ['attribute_value_ids'],
  },
  stock_movements: {
    columns: [
      'id',
      'stock_item_id',
      'branch_id',
      'product_id',
      'delta_qty',
      'balance_after',
      'reason',
      'reference_type',
      'reference_id',
      'notes',
      'performed_by_user_id',
      'idempotency_key',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: [],
    jsonColumns: [],
  },
  orders: {
    columns: [
      'id',
      'legacy_id',
      'document_number',
      'client_temp_code',
      'document_type',
      'estimate_status',
      'payment_status',
      'is_preferred_sale',
      'customer_id',
      'legacy_user_id',
      'created_by_user_id',
      'branch_id',
      'legacy_inventory_id',
      'billing_country',
      'billing_first_name',
      'billing_last_name',
      'billing_address',
      'billing_address2',
      'billing_city',
      'billing_state',
      'billing_postcode',
      'billing_email',
      'billing_phone',
      'shipping_country',
      'shipping_first_name',
      'shipping_last_name',
      'shipping_address',
      'shipping_address2',
      'shipping_city',
      'shipping_state',
      'shipping_postcode',
      'shipping_email',
      'shipping_phone',
      'different_ship',
      'pickup_on_store',
      'checkout_notes',
      'subtotal',
      'tax_amount',
      'tax_calc_type',
      'tax_rate',
      'tax_type_raw',
      'delivery_fee',
      'payment_fee',
      'grand_total',
      'payment_method',
      'payment_tx_id',
      'scheduled_datetime_raw',
      'scheduled_date',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: ['is_preferred_sale', 'different_ship', 'pickup_on_store'],
    jsonColumns: [],
  },
  order_items: {
    columns: [
      'id',
      'legacy_id',
      'order_id',
      'product_id',
      'legacy_product_id',
      'quantity',
      'unit_price',
      'line_total',
      'attribute_value_ids',
      'product_snapshot',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: [],
    jsonColumns: ['attribute_value_ids', 'product_snapshot'],
  },
  deliveries: {
    columns: [
      'id',
      'legacy_source',
      'legacy_id',
      'delivery_category',
      'delivery_date',
      'legacy_date_raw',
      'time_slot',
      'plan_type',
      'status',
      'legacy_status_raw',
      'map_location',
      'map_marker_url',
      'notes',
      'assigned_driver_id',
      'legacy_user_id',
      'order_id',
      'legacy_order_id',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: [],
    jsonColumns: [],
  },
  dumpster_services: {
    columns: [
      'id',
      'legacy_id',
      'service_date',
      'address',
      'account_name',
      'contact_name',
      'phone',
      'email',
      'trailer_service_price',
      'base_tons_included',
      'extra_ton_rate',
      'total_tons',
      'extra_tons',
      'total_amount',
      'has_fee_included',
      'payment_url',
      'payment_status',
      'payment_due_at',
      'legacy_payment_due_raw',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: ['has_fee_included'],
    jsonColumns: [],
  },
  appointments: {
    columns: [
      'id',
      'legacy_id',
      'assigned_user_id',
      'assigned_user_email',
      'subject',
      'message',
      'customer_name',
      'customer_email',
      'start_date',
      'start_hour',
      'end_date',
      'notes',
      'status',
      'legacy_status_raw',
      'version',
      'created_at',
      'updated_at',
      'deleted_at',
      'last_modified_by_device_id',
    ],
    booleanColumns: [],
    jsonColumns: [],
  },
};

export function snakeToCamel(key: string): string {
  return key.replace(/_([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

export function camelToSnake(key: string): string {
  return key.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`);
}

export function sqliteRowToEntity<T extends object>(
  table: SyncEntityTable,
  row: Record<string, unknown>,
): T {
  const meta = TABLE_META[table];
  const boolSet = new Set(meta.booleanColumns);
  const jsonSet = new Set(meta.jsonColumns);
  const out: Record<string, unknown> = {};

  for (const [col, val] of Object.entries(row)) {
    const camel = snakeToCamel(col);
    if (boolSet.has(col)) {
      out[camel] = val === 1 || val === true;
    } else if (jsonSet.has(col)) {
      if (typeof val === 'string') {
        try {
          out[camel] = JSON.parse(val);
        } catch {
          out[camel] = col === 'attribute_value_ids' ? [] : null;
        }
      } else {
        out[camel] = val ?? (col === 'attribute_value_ids' ? [] : null);
      }
    } else {
      out[camel] = val ?? null;
    }
  }
  return out as T;
}

export function entityToSqliteRecord(
  table: SyncEntityTable,
  entity: Record<string, unknown>,
): Record<string, unknown> {
  const meta = TABLE_META[table];
  const colSet = new Set(meta.columns);
  const boolSet = new Set(meta.booleanColumns);
  const jsonSet = new Set(meta.jsonColumns);
  const out: Record<string, unknown> = {};

  for (const [k, val] of Object.entries(entity)) {
    const col = colSet.has(k) ? k : camelToSnake(k);
    if (!colSet.has(col)) continue;

    if (boolSet.has(col)) {
      out[col] = val === true || val === 1 ? 1 : 0;
    } else if (jsonSet.has(col)) {
      if (val === null || val === undefined) {
        out[col] = col === 'attribute_value_ids' ? '[]' : col === 'product_snapshot' ? '{}' : null;
      } else if (typeof val === 'string') {
        out[col] = val;
      } else {
        out[col] = JSON.stringify(val);
      }
    } else {
      out[col] = val ?? null;
    }
  }
  return out;
}

export function normalizePayloadForSync(
  table: SyncEntityTable,
  entity: Record<string, unknown>,
): Record<string, unknown> {
  const meta = TABLE_META[table];
  const boolSet = new Set(meta.booleanColumns);
  const jsonSet = new Set(meta.jsonColumns);
  const allowedCols = new Set(meta.columns);
  const out: Record<string, unknown> = {};

  for (const [k, val] of Object.entries(entity)) {
    const col = allowedCols.has(k) ? k : camelToSnake(k);
    if (!allowedCols.has(col)) continue;
    const camel = snakeToCamel(col);

    if (boolSet.has(col)) {
      out[camel] = val === true || val === 1;
    } else if (jsonSet.has(col)) {
      if (typeof val === 'string') {
        try {
          out[camel] = JSON.parse(val);
        } catch {
          out[camel] = col === 'attribute_value_ids' ? [] : {};
        }
      } else {
        out[camel] = val;
      }
    } else {
      out[camel] = val;
    }
  }
  return out;
}
