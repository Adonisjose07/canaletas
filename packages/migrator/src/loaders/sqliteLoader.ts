import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type {
  SourceFinancialTotals,
  TransformedDataset,
} from '../transformers/types.js';

interface SqliteStatement {
  run: (...params: unknown[]) => unknown;
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Record<string, unknown>[];
}

interface SqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
  close: () => void;
}

const require = createRequire(import.meta.url);

function openSqlite(dbPath: string): SqliteDatabase {
  const sqliteMod = require('node:sqlite') as {
    DatabaseSync: new (path: string) => SqliteDatabase;
  };
  return new sqliteMod.DatabaseSync(dbPath);
}

export interface DestinationVerification {
  engine: 'sqlite' | 'postgres';
  counts: Record<string, number>;
  financialCents: SourceFinancialTotals;
  foreignKeyViolations: number;
}

export function loadIntoSqlite(
  dataset: TransformedDataset,
  sqlitePath: string,
  schemaSqlPath: string,
): DestinationVerification {
  const absDbPath = path.resolve(sqlitePath);
  fs.mkdirSync(path.dirname(absDbPath), { recursive: true });
  if (fs.existsSync(absDbPath)) {
    fs.rmSync(absDbPath, { force: true });
  }
  const walPath = `${absDbPath}-wal`;
  const shmPath = `${absDbPath}-shm`;
  if (fs.existsSync(walPath)) fs.rmSync(walPath, { force: true });
  if (fs.existsSync(shmPath)) fs.rmSync(shmPath, { force: true });

  const schemaSql = fs.readFileSync(schemaSqlPath, 'utf8');
  const db = openSqlite(absDbPath);

  try {
    db.exec(schemaSql);
    db.exec('BEGIN IMMEDIATE;');

    try {
      const insertBranch = db.prepare(`
        INSERT INTO branches (
          id, legacy_id, code, name, description, phone, address, email,
          is_active, version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const b of dataset.branches) {
        insertBranch.run(
          b.id,
          b.legacyId,
          b.code,
          b.name,
          b.description,
          b.phone,
          b.address,
          b.email,
          b.isActive ? 1 : 0,
          b.createdAt,
          b.updatedAt,
        );
      }

      const insertSetting = db.prepare(`
        INSERT INTO app_settings (
          id, legacy_id, singleton_key, tax1_type, tax1_value, tax2_type, tax2_value,
          payment_fee_percent, delivery_base_fee, delivery_extra_fee,
          delivery_origin_lat, delivery_origin_lng, default_branch_id,
          online_payment_enabled, stripe_enabled, paypal_enabled, authorizenet_enabled,
          version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const s of dataset.appSettings) {
        insertSetting.run(
          s.id,
          s.legacyId,
          s.singletonKey,
          s.tax1Type,
          s.tax1Value,
          s.tax2Type,
          s.tax2Value,
          s.paymentFeePercent,
          s.deliveryBaseFee,
          s.deliveryExtraFee,
          s.deliveryOriginLat,
          s.deliveryOriginLng,
          s.defaultBranchId,
          s.onlinePaymentEnabled ? 1 : 0,
          s.stripeEnabled ? 1 : 0,
          s.paypalEnabled ? 1 : 0,
          s.authorizenetEnabled ? 1 : 0,
          s.createdAt,
          s.updatedAt,
        );
      }

      const insertCategory = db.prepare(`
        INSERT INTO categories (
          id, legacy_id, name, slug, banner_storage_key, description, sort_order,
          version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const c of dataset.categories) {
        insertCategory.run(
          c.id,
          c.legacyId,
          c.name,
          c.slug,
          c.bannerStorageKey,
          c.description,
          c.sortOrder,
          c.createdAt,
          c.updatedAt,
        );
      }

      const insertProduct = db.prepare(`
        INSERT INTO products (
          id, legacy_id, category_id, legacy_category_id, sku, product_type,
          name, slug, is_active, base_price, description, sort_order,
          is_decimal, is_gutter_feet, copper_request, metadata,
          version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const p of dataset.products) {
        insertProduct.run(
          p.id,
          p.legacyId,
          p.categoryId,
          p.legacyCategoryId,
          p.sku,
          p.productType,
          p.name,
          p.slug,
          p.isActive ? 1 : 0,
          p.basePrice,
          p.description,
          p.sortOrder,
          p.isDecimal ? 1 : 0,
          p.isGutterFeet ? 1 : 0,
          p.copperRequest ? 1 : 0,
          p.metadata ? JSON.stringify(p.metadata) : null,
          p.createdAt,
          p.updatedAt,
        );
      }

      const insertAttr = db.prepare(`
        INSERT INTO attributes (
          id, legacy_id, code, name, version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const a of dataset.attributes) {
        insertAttr.run(a.id, a.legacyId, a.code, a.name, a.createdAt, a.updatedAt);
      }

      const insertAttrVal = db.prepare(`
        INSERT INTO attribute_values (
          id, legacy_id, attribute_id, name, default_price_delta, extra_tag, sort_order, is_active,
          version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const av of dataset.attributeValues) {
        insertAttrVal.run(
          av.id,
          av.legacyId,
          av.attributeId,
          av.name,
          av.defaultPriceDelta,
          av.extraTag,
          av.sortOrder,
          av.isActive ? 1 : 0,
          av.createdAt,
          av.updatedAt,
        );
      }

      const insertPav = db.prepare(`
        INSERT INTO product_attribute_values (
          id, legacy_id, product_id, attribute_value_id, price_delta,
          version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const pav of dataset.productAttributeValues) {
        insertPav.run(
          pav.id,
          pav.legacyId,
          pav.productId,
          pav.attributeValueId,
          pav.priceDelta,
          pav.createdAt,
          pav.updatedAt,
        );
      }

      const insertUser = db.prepare(`
        INSERT INTO users (
          id, legacy_user_id, legacy_credential_id, first_name, last_name,
          email, phone, username, password_hash, password_algo, role,
          account_status, is_preferred, is_suspected_spam, spam_reason, email_verified_at,
          version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const u of dataset.users) {
        insertUser.run(
          u.id,
          u.legacyUserId,
          u.legacyCredentialId,
          u.firstName,
          u.lastName,
          u.email,
          u.phone,
          u.username,
          u.passwordHash,
          u.passwordAlgo,
          u.role,
          u.accountStatus,
          u.isPreferred ? 1 : 0,
          u.isSuspectedSpam ? 1 : 0,
          u.spamReason,
          u.emailVerifiedAt,
          u.createdAt,
          u.updatedAt,
        );
      }

      const insertMedia = db.prepare(`
        INSERT INTO product_media (
          id, legacy_source, legacy_id, product_id, legacy_product_id,
          attribute_value_id, legacy_attribute_value_id, media_kind, file_ext,
          file_name, file_size_bytes, storage_key, is_featured,
          is_orphaned_product, is_orphaned_attribute,
          version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const m of dataset.productMedia) {
        insertMedia.run(
          m.id,
          m.legacySource,
          m.legacyId,
          m.productId,
          m.legacyProductId,
          m.attributeValueId,
          m.legacyAttributeValueId,
          m.mediaKind,
          m.fileExt,
          m.fileName,
          m.fileSizeBytes,
          m.storageKey,
          m.isFeatured ? 1 : 0,
          m.isOrphanedProduct ? 1 : 0,
          m.isOrphanedAttribute ? 1 : 0,
          m.createdAt,
          m.updatedAt,
        );
      }

      const insertStockItem = db.prepare(`
        INSERT INTO stock_items (
          id, legacy_source, legacy_id, branch_id, product_id, variant_key,
          attribute_value_ids, legacy_attribute_values_raw, is_orphaned_variant,
          qty_on_hand, qty_on_road,
          version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const si of dataset.stockItems) {
        insertStockItem.run(
          si.id,
          si.legacySource,
          si.legacyId,
          si.branchId,
          si.productId,
          si.variantKey,
          JSON.stringify(si.attributeValueIds),
          si.legacyAttributeValuesRaw,
          si.isOrphanedVariant ? 1 : 0,
          si.qtyOnHand,
          si.qtyOnRoad,
          si.createdAt,
          si.updatedAt,
        );
      }

      const insertStockMov = db.prepare(`
        INSERT INTO stock_movements (
          id, stock_item_id, branch_id, product_id, delta_qty, balance_after,
          reason, reference_type, reference_id, notes, performed_by_user_id, idempotency_key,
          version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const sm of dataset.stockMovements) {
        insertStockMov.run(
          sm.id,
          sm.stockItemId,
          sm.branchId,
          sm.productId,
          sm.deltaQty,
          sm.balanceAfter,
          sm.reason,
          sm.referenceType,
          sm.referenceId,
          sm.notes,
          sm.performedByUserId,
          sm.idempotencyKey,
          sm.createdAt,
          sm.updatedAt,
        );
      }

      const insertOrder = db.prepare(`
        INSERT INTO orders (
          id, legacy_id, document_number, client_temp_code, document_type,
          estimate_status, payment_status, is_preferred_sale, customer_id, legacy_user_id,
          created_by_user_id, branch_id, legacy_inventory_id,
          billing_country, billing_first_name, billing_last_name, billing_address, billing_address2,
          billing_city, billing_state, billing_postcode, billing_email, billing_phone,
          shipping_country, shipping_first_name, shipping_last_name, shipping_address, shipping_address2,
          shipping_city, shipping_state, shipping_postcode, shipping_email, shipping_phone,
          different_ship, pickup_on_store, checkout_notes,
          subtotal, tax_amount, tax_calc_type, tax_rate, tax_type_raw, delivery_fee, payment_fee, grand_total,
          payment_method, payment_tx_id, scheduled_datetime_raw, scheduled_date,
          version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const o of dataset.orders) {
        insertOrder.run(
          o.id,
          o.legacyId,
          o.documentNumber,
          o.clientTempCode,
          o.documentType,
          o.estimateStatus,
          o.paymentStatus,
          o.isPreferredSale ? 1 : 0,
          o.customerId,
          o.legacyUserId,
          o.createdByUserId,
          o.branchId,
          o.legacyInventoryId,
          o.billingCountry,
          o.billingFirstName,
          o.billingLastName,
          o.billingAddress,
          o.billingAddress2,
          o.billingCity,
          o.billingState,
          o.billingPostcode,
          o.billingEmail,
          o.billingPhone,
          o.shippingCountry,
          o.shippingFirstName,
          o.shippingLastName,
          o.shippingAddress,
          o.shippingAddress2,
          o.shippingCity,
          o.shippingState,
          o.shippingPostcode,
          o.shippingEmail,
          o.shippingPhone,
          o.differentShip ? 1 : 0,
          o.pickupOnStore ? 1 : 0,
          o.checkoutNotes,
          o.subtotal,
          o.taxAmount,
          o.taxCalcType,
          o.taxRate,
          o.taxTypeRaw,
          o.deliveryFee,
          o.paymentFee,
          o.grandTotal,
          o.paymentMethod,
          o.paymentTxId,
          o.scheduledDatetimeRaw,
          o.scheduledDate,
          o.createdAt,
          o.updatedAt,
        );
      }

      const insertOrderItem = db.prepare(`
        INSERT INTO order_items (
          id, legacy_id, order_id, product_id, legacy_product_id, quantity,
          unit_price, line_total, attribute_value_ids, product_snapshot,
          version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const oi of dataset.orderItems) {
        insertOrderItem.run(
          oi.id,
          oi.legacyId,
          oi.orderId,
          oi.productId,
          oi.legacyProductId,
          oi.quantity,
          oi.unitPrice,
          oi.lineTotal,
          JSON.stringify(oi.attributeValueIds),
          JSON.stringify(oi.productSnapshot),
          oi.createdAt,
          oi.updatedAt,
        );
      }

      const insertDelivery = db.prepare(`
        INSERT INTO deliveries (
          id, legacy_source, legacy_id, delivery_category, delivery_date, legacy_date_raw,
          time_slot, plan_type, status, legacy_status_raw, map_location, map_marker_url,
          notes, assigned_driver_id, legacy_user_id, order_id, legacy_order_id,
          version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const d of dataset.deliveries) {
        insertDelivery.run(
          d.id,
          d.legacySource,
          d.legacyId,
          d.deliveryCategory,
          d.deliveryDate,
          d.legacyDateRaw,
          d.timeSlot,
          d.planType,
          d.status,
          d.legacyStatusRaw,
          d.mapLocation,
          d.mapMarkerUrl,
          d.notes,
          d.assignedDriverId,
          d.legacyUserId,
          d.orderId,
          d.legacyOrderId,
          d.createdAt,
          d.updatedAt,
        );
      }

      const insertDumpster = db.prepare(`
        INSERT INTO dumpster_services (
          id, legacy_id, service_date, address, account_name, contact_name, phone, email,
          trailer_service_price, base_tons_included, extra_ton_rate, total_tons, extra_tons,
          total_amount, has_fee_included, payment_url, payment_status, payment_due_at, legacy_payment_due_raw,
          version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const ds of dataset.dumpsterServices) {
        insertDumpster.run(
          ds.id,
          ds.legacyId,
          ds.serviceDate,
          ds.address,
          ds.accountName,
          ds.contactName,
          ds.phone,
          ds.email,
          ds.trailerServicePrice,
          ds.baseTonsIncluded,
          ds.extraTonRate,
          ds.totalTons,
          ds.extraTons,
          ds.totalAmount,
          ds.hasFeeIncluded ? 1 : 0,
          ds.paymentUrl,
          ds.paymentStatus,
          ds.paymentDueAt,
          ds.legacyPaymentDueRaw,
          ds.createdAt,
          ds.updatedAt,
        );
      }

      const insertAppointment = db.prepare(`
        INSERT INTO appointments (
          id, legacy_id, assigned_user_id, assigned_user_email, subject, message,
          customer_name, customer_email, start_date, start_hour, end_date, notes,
          status, legacy_status_raw,
          version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const ap of dataset.appointments) {
        insertAppointment.run(
          ap.id,
          ap.legacyId,
          ap.assignedUserId,
          ap.assignedUserEmail,
          ap.subject,
          ap.message,
          ap.customerName,
          ap.customerEmail,
          ap.startDate,
          ap.startHour,
          ap.endDate,
          ap.notes,
          ap.status,
          ap.legacyStatusRaw,
          ap.createdAt,
          ap.updatedAt,
        );
      }

      const insertLoc = db.prepare(`
        INSERT INTO worker_locations (
          id, legacy_id, user_id, legacy_user_id, latitude, longitude, recorded_at,
          version, created_at, updated_at, deleted_at, last_modified_by_device_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL)
      `);
      for (const wl of dataset.workerLocations) {
        insertLoc.run(
          wl.id,
          wl.legacyId,
          wl.userId,
          wl.legacyUserId,
          wl.latitude,
          wl.longitude,
          wl.recordedAt,
          wl.createdAt,
          wl.updatedAt,
        );
      }

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    const fkErrors = db.prepare('PRAGMA foreign_key_check;').all();

    const tablesToCount = [
      'branches',
      'app_settings',
      'categories',
      'products',
      'attributes',
      'attribute_values',
      'product_attribute_values',
      'users',
      'product_media',
      'stock_items',
      'stock_movements',
      'orders',
      'order_items',
      'deliveries',
      'dumpster_services',
      'appointments',
      'worker_locations',
    ];

    const counts: Record<string, number> = {};
    for (const tbl of tablesToCount) {
      const row = db
        .prepare(`SELECT COUNT(*) AS cnt FROM ${tbl}`)
        .get();
      counts[tbl] = Number(row?.cnt ?? 0);
    }

    const orderSums = db
      .prepare(`
        SELECT
          COALESCE(SUM(CAST(ROUND(COALESCE(subtotal, 0) * 100) AS INTEGER)), 0) AS subtotal_cents,
          COALESCE(SUM(CAST(ROUND(COALESCE(grand_total, 0) * 100) AS INTEGER)), 0) AS grand_total_cents,
          COALESCE(SUM(CAST(ROUND(COALESCE(tax_amount, 0) * 100) AS INTEGER)), 0) AS tax_cents,
          COALESCE(SUM(CAST(ROUND(COALESCE(delivery_fee, 0) * 100) AS INTEGER)), 0) AS delivery_cents
        FROM orders
      `)
      .get();

    const dumpsterSums = db
      .prepare(`
        SELECT
          COALESCE(SUM(CAST(ROUND(COALESCE(total_amount, 0) * 100) AS INTEGER)), 0) AS total_amount_cents
        FROM dumpster_services
      `)
      .get();

    return {
      engine: 'sqlite',
      counts,
      financialCents: {
        ordersSubtotalCents: Number(orderSums?.subtotal_cents ?? 0),
        ordersGrandTotalCents: Number(orderSums?.grand_total_cents ?? 0),
        ordersTaxCents: Number(orderSums?.tax_cents ?? 0),
        ordersDeliveryCents: Number(orderSums?.delivery_cents ?? 0),
        dumpsterTotalAmountCents: Number(dumpsterSums?.total_amount_cents ?? 0),
      },
      foreignKeyViolations: fkErrors.length,
    };
  } finally {
    db.close();
  }
}
