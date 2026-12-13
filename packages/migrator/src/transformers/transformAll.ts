import {
  AccountStatus,
  DeliveryCategory,
  DeliveryLegacySource,
  DeliveryPlanType,
  DumpsterPaymentStatus,
  MediaKind,
  MediaLegacySource,
  OrderDocumentType,
  PasswordAlgo,
  ProductType,
  StockLegacySource,
  StockMovementReason,
  TaxCalcType,
  UserRole,
  legacyUuid,
  roundMoney,
} from '@raingutters/shared';
import type { ParsedMysqlDump, SqlRow } from '../parser/mysqlDumpParser.js';
import {
  asBoolean,
  asInt,
  asNumber,
  asString,
  asTrimmedString,
  mapLegacyRole,
  mysqlTimestampToIso,
  mysqlTimestampToNullableIso,
  normalizeStorageKey,
  parseAppointmentStatus,
  parseAttributeValueIds,
  parseDeliveryDate,
  parseDeliveryStatus,
  parseEstimateStatus,
  parseLonLat,
  parseMoney,
  parseOrderPaymentStatus,
  parseScheduledDatetime,
  parseTaxType,
  parseUnixEpochSeconds,
} from './normalizers.js';
import { detectSpamUser } from './spamDetector.js';
import type {
  MigrationWarning,
  SourceFinancialTotals,
  TransformedAppointment,
  TransformedAttribute,
  TransformedAttributeValue,
  TransformedBranch,
  TransformedCategory,
  TransformedDataset,
  TransformedDelivery,
  TransformedDumpsterService,
  TransformedOrder,
  TransformedOrderItem,
  TransformedProduct,
  TransformedProductAttributeValue,
  TransformedProductMedia,
  TransformedStockItem,
  TransformedStockMovement,
  TransformedUser,
  TransformedWorkerLocation,
} from './types.js';

const EXCLUDED_TABLES = [
  'shopping_sessions',
  'cart_items',
  'html_content_dynamic',
  'migrations',
  'password_resets',
  'failed_jobs',
  'personal_access_tokens',
];

function toCents(amount: number | null): number {
  if (amount === null) return 0;
  return Math.round(amount * 100);
}

export function transformLegacyDump(parsed: ParsedMysqlDump): TransformedDataset {
  const warnings: MigrationWarning[] = [];
  const getRows = (name: string): SqlRow[] => parsed.tables.get(name) ?? [];

  const sourceCounts: Record<string, number> = {};
  for (const [tableName, rows] of parsed.tables.entries()) {
    sourceCounts[tableName] = rows.length;
  }

  const excludedLegacyTables: Record<string, number> = {};
  for (const tbl of EXCLUDED_TABLES) {
    excludedLegacyTables[tbl] = sourceCounts[tbl] ?? 0;
  }

  // 1. Branches (inventory)
  const branchMap = new Map<number, TransformedBranch>();
  const branches: TransformedBranch[] = [];
  for (const row of getRows('inventory')) {
    const legacyId = asInt(row.id);
    if (legacyId === null) continue;
    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);
    const name = asTrimmedString(row.name) ?? `Branch ${legacyId}`;
    const slugCode = `BRANCH-${String(legacyId).padStart(2, '0')}`;
    const branch: TransformedBranch = {
      id: legacyUuid('branches', legacyId),
      legacyId,
      code: slugCode,
      name,
      description: asTrimmedString(row.description),
      phone: asTrimmedString(row.phone),
      address: asTrimmedString(row.address),
      email: asTrimmedString(row.email),
      isActive: true,
      createdAt,
      updatedAt,
    };
    branches.push(branch);
    branchMap.set(legacyId, branch);
  }

  // 2. AppSettings (config) - strictly ZERO gateway secrets migrated into DB
  const appSettings = getRows('config')
    .map((row) => {
      const legacyId = asInt(row.id) ?? 1;
      const createdAt = mysqlTimestampToIso(row.created_at);
      const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);
      const t1 = parseTaxType(row.tax_type);
      const t2 = parseTaxType(row.tax_type2);
      const { lat, lng } = parseLonLat(row.lonlat_delivery_location);
      const defaultInv = asInt(row.default_inventory);
      const defaultBranchId =
        defaultInv !== null && branchMap.has(defaultInv)
          ? branchMap.get(defaultInv)!.id
          : null;

      return {
        id: legacyUuid('app_settings', legacyId),
        legacyId,
        singletonKey: 'default',
        tax1Type: t1.taxCalcType ?? TaxCalcType.PERCENTAGE,
        tax1Value: asNumber(row.tax_value) ?? 0,
        tax2Type: t2.taxCalcType ?? TaxCalcType.PERCENTAGE,
        tax2Value: asNumber(row.tax_value2) ?? 0,
        paymentFeePercent: asNumber(row.payment_fee) ?? 0,
        deliveryBaseFee: parseMoney(row.delivery) ?? 0,
        deliveryExtraFee: parseMoney(row.delivery_extra) ?? 0,
        deliveryOriginLat: lat,
        deliveryOriginLng: lng,
        defaultBranchId,
        onlinePaymentEnabled: asBoolean(row.online_payment_active, false),
        stripeEnabled: asBoolean(row.stripe_active, false),
        paypalEnabled: asBoolean(row.paypal_active, false),
        authorizenetEnabled: asBoolean(row.authorizenet_active, false),
        createdAt,
        updatedAt,
      };
    })
    .slice(0, 1);

  if (appSettings.length > 0) {
    warnings.push({
      code: 'SECRETS_STRIPPED_FROM_CONFIG',
      table: 'config',
      legacyId: appSettings[0]!.legacyId,
      message:
        'Gateway keys/secrets in legacy `config` were excluded from `app_settings`; configure them exclusively via Cloud API environment variables after rotating exposed production keys.',
    });
  }

  // 3. Categories
  const categoryMap = new Map<number, TransformedCategory>();
  const categories: TransformedCategory[] = [];
  const usedCatSlugs = new Set<string>();
  let catOrder = 0;
  for (const row of getRows('product_categories')) {
    const legacyId = asInt(row.id);
    if (legacyId === null) continue;
    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);
    let slug = asTrimmedString(row.slug) ?? `category-${legacyId}`;
    if (usedCatSlugs.has(slug)) slug = `${slug}-${legacyId}`;
    usedCatSlugs.add(slug);

    const cat: TransformedCategory = {
      id: legacyUuid('categories', legacyId),
      legacyId,
      name: asTrimmedString(row.name) ?? `Category ${legacyId}`,
      slug,
      bannerStorageKey: normalizeStorageKey(row.banner),
      description: asTrimmedString(row.description),
      sortOrder: catOrder++,
      createdAt,
      updatedAt,
    };
    categories.push(cat);
    categoryMap.set(legacyId, cat);
  }

  // Product meta grouped by product_id
  const productMetaByProduct = new Map<number, Record<string, string>>();
  for (const row of getRows('product_meta')) {
    const productId = asInt(row.product_id);
    const metaName = asTrimmedString(row.meta_name);
    const metaValue = asString(row.meta_value);
    if (productId === null || !metaName || metaValue === null) continue;
    let map = productMetaByProduct.get(productId);
    if (!map) {
      map = {};
      productMetaByProduct.set(productId, map);
    }
    map[metaName] = metaValue;
  }

  // 4. Products
  const productMap = new Map<number, TransformedProduct>();
  const products: TransformedProduct[] = [];
  const usedProdSlugs = new Set<string>();
  for (const row of getRows('products')) {
    const legacyId = asInt(row.id);
    if (legacyId === null) continue;
    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);
    const legacyCategoryId = asInt(row.category_id);
    const categoryId =
      legacyCategoryId !== null && categoryMap.has(legacyCategoryId)
        ? categoryMap.get(legacyCategoryId)!.id
        : null;

    let slug = asTrimmedString(row.slug) ?? `product-${legacyId}`;
    if (usedProdSlugs.has(slug)) slug = `${slug}-${legacyId}`;
    usedProdSlugs.add(slug);

    const rawType = asTrimmedString(row.type)?.toUpperCase() ?? 'PHYSIC';
    const productType =
      rawType === 'SERVICE' ? ProductType.SERVICE : ProductType.PHYSICAL;

    const meta = productMetaByProduct.get(legacyId) ?? null;

    const product: TransformedProduct = {
      id: legacyUuid('products', legacyId),
      legacyId,
      categoryId,
      legacyCategoryId,
      sku: null,
      productType,
      name: asTrimmedString(row.name) ?? `Product ${legacyId}`,
      slug,
      isActive: asBoolean(row.active, true),
      basePrice: parseMoney(row.price) ?? 0,
      description: asString(row.description) ?? '',
      sortOrder: asInt(row.sort_order),
      isDecimal: asBoolean(row.is_decimal, false),
      isGutterFeet: asBoolean(row.is_gutter_feet, false),
      copperRequest: asBoolean(row.cooper_request, false),
      metadata: meta,
      createdAt,
      updatedAt,
    };
    products.push(product);
    productMap.set(legacyId, product);
  }

  // 5. Attributes
  const attributeMap = new Map<number, TransformedAttribute>();
  const attributes: TransformedAttribute[] = [];
  const usedAttrCodes = new Set<string>();
  for (const row of getRows('attributes')) {
    const legacyId = asInt(row.id);
    if (legacyId === null) continue;
    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);
    const name = asTrimmedString(row.name) ?? `attribute_${legacyId}`;
    let code = name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    if (usedAttrCodes.has(code)) code = `${code}_${legacyId}`;
    usedAttrCodes.add(code);

    const attr: TransformedAttribute = {
      id: legacyUuid('attributes', legacyId),
      legacyId,
      code,
      name,
      createdAt,
      updatedAt,
    };
    attributes.push(attr);
    attributeMap.set(legacyId, attr);
  }

  // 6. AttributeValues
  const attrValueMap = new Map<number, TransformedAttributeValue>();
  const attributeValues: TransformedAttributeValue[] = [];
  for (const row of getRows('attribute_values')) {
    const legacyId = asInt(row.id);
    const legacyAttrId = asInt(row.attribute_id);
    if (legacyId === null || legacyAttrId === null) continue;
    const parentAttr = attributeMap.get(legacyAttrId);
    if (!parentAttr) {
      warnings.push({
        code: 'ORPHANED_ATTRIBUTE_VALUE_PARENT',
        table: 'attribute_values',
        legacyId,
        message: `Skipped attribute_value legacy_id=${legacyId} because parent attribute_id=${legacyAttrId} does not exist.`,
      });
      continue;
    }

    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);
    const val: TransformedAttributeValue = {
      id: legacyUuid('attribute_values', legacyId),
      legacyId,
      attributeId: parentAttr.id,
      name: asTrimmedString(row.name) ?? `Value ${legacyId}`,
      defaultPriceDelta: parseMoney(row.price),
      extraTag: asTrimmedString(row.extra),
      sortOrder: asInt(row.sort_order),
      isActive: true,
      createdAt,
      updatedAt,
    };
    attributeValues.push(val);
    attrValueMap.set(legacyId, val);
  }

  // 7. ProductAttributeValues (attribute_product)
  const productAttributeValues: TransformedProductAttributeValue[] = [];
  const seenPavPairs = new Set<string>();
  let deduplicatedProductAttrValues = 0;

  for (const row of getRows('attribute_product')) {
    const legacyId = asInt(row.id);
    const legacyProdId = asInt(row.product_id);
    const legacyAttrValId = asInt(row.attribute_id);
    if (legacyId === null || legacyProdId === null || legacyAttrValId === null) {
      continue;
    }
    const product = productMap.get(legacyProdId);
    const attrVal = attrValueMap.get(legacyAttrValId);
    if (!product || !attrVal) {
      warnings.push({
        code: 'SKIPPED_PAV_MISSING_FK',
        table: 'attribute_product',
        legacyId,
        message: `Skipped attribute_product legacy_id=${legacyId} (product=${legacyProdId}, attribute_value=${legacyAttrValId}) due to missing parent.`,
      });
      continue;
    }

    const pairKey = `${product.id}:${attrVal.id}`;
    if (seenPavPairs.has(pairKey)) {
      deduplicatedProductAttrValues++;
      continue;
    }
    seenPavPairs.add(pairKey);

    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);
    productAttributeValues.push({
      id: legacyUuid('product_attribute_values', legacyId),
      legacyId,
      productId: product.id,
      attributeValueId: attrVal.id,
      priceDelta: parseMoney(row.price) ?? 0,
      createdAt,
      updatedAt,
    });
  }

  // Pre-compute order & delivery counts per legacy user_id for safe spam detection
  const orderCountByUser = new Map<number, number>();
  for (const row of getRows('orders')) {
    const uid = asInt(row.user_id);
    if (uid !== null) {
      orderCountByUser.set(uid, (orderCountByUser.get(uid) ?? 0) + 1);
    }
  }
  const deliveryCountByUser = new Map<number, number>();
  for (const row of getRows('delivers')) {
    const uid = asInt(row.user_id);
    if (uid !== null) {
      deliveryCountByUser.set(uid, (deliveryCountByUser.get(uid) ?? 0) + 1);
    }
  }
  for (const row of getRows('deliversweight')) {
    const uid = asInt(row.user_id);
    if (uid !== null) {
      deliveryCountByUser.set(uid, (deliveryCountByUser.get(uid) ?? 0) + 1);
    }
  }

  // Credentials lookup by user_id
  const credentialsByUserId = new Map<number, SqlRow>();
  for (const row of getRows('credentials')) {
    const uid = asInt(row.user_id);
    if (uid === null) continue;
    credentialsByUserId.set(uid, row);
  }

  // 8. Users (users + credentials merged)
  const userMap = new Map<number, TransformedUser>();
  const userByEmail = new Map<string, TransformedUser>();
  const users: TransformedUser[] = [];
  const usedUsernames = new Set<string>();
  let spamUsersQuarantined = 0;

  for (const row of getRows('users')) {
    const legacyUserId = asInt(row.id);
    if (legacyUserId === null) continue;

    const cred = credentialsByUserId.get(legacyUserId);
    const legacyCredentialId = cred ? asInt(cred.id) : null;
    const role = cred ? mapLegacyRole(cred.type) : UserRole.CUSTOMER;
    const firstName = asTrimmedString(row.name) ?? `User ${legacyUserId}`;
    const lastName = asTrimmedString(row.surname) ?? '';
    const email = asTrimmedString(row.email);
    const phone = asTrimmedString(row.phone);

    let username = cred ? asTrimmedString(cred.username) : null;
    if (username) {
      const normalizedKey = username.toLowerCase();
      if (usedUsernames.has(normalizedKey)) {
        warnings.push({
          code: 'DUPLICATE_USERNAME_SUFFIXED',
          table: 'credentials',
          legacyId: legacyCredentialId ?? legacyUserId,
          message: `Duplicate username detected for legacy user_id=${legacyUserId}; suffixed with _${legacyUserId} to preserve uniqueness.`,
        });
        username = `${username}_${legacyUserId}`;
      }
      usedUsernames.add(username.toLowerCase());
    }

    if (legacyCredentialId === 2 && role === UserRole.SALES) {
      warnings.push({
        code: 'LEGACY_SUPERADMIN_ROLE_AUDIT',
        table: 'credentials',
        legacyId: 2,
        message:
          "Legacy credential_id=2 (user_id=2) has type='sales' in the production dump; verify whether this account should be elevated to SUPER_ADMIN post-migration.",
      });
    }

    const passwordHash = cred ? asTrimmedString(cred.password) : null;
    const passwordAlgo = passwordHash
      ? PasswordAlgo.BCRYPT_LEGACY
      : PasswordAlgo.NONE;

    const spam = detectSpamUser({
      role,
      firstName,
      lastName,
      username,
      phone,
      orderCount: orderCountByUser.get(legacyUserId) ?? 0,
      deliveryCount: deliveryCountByUser.get(legacyUserId) ?? 0,
    });

    if (spam.isSuspectedSpam) {
      spamUsersQuarantined++;
    }

    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);

    const user: TransformedUser = {
      id: legacyUuid('users', legacyUserId),
      legacyUserId,
      legacyCredentialId,
      firstName,
      lastName,
      email,
      phone,
      username,
      passwordHash,
      passwordAlgo,
      role,
      accountStatus: spam.isSuspectedSpam
        ? AccountStatus.QUARANTINED
        : AccountStatus.ACTIVE,
      isPreferred: asBoolean(row.is_preferred, false),
      isSuspectedSpam: spam.isSuspectedSpam,
      spamReason: spam.reason,
      emailVerifiedAt: cred
        ? mysqlTimestampToNullableIso(cred.email_verified_at)
        : null,
      createdAt,
      updatedAt,
    };

    users.push(user);
    userMap.set(legacyUserId, user);
    if (email && !spam.isSuspectedSpam) {
      const lowerEmail = email.toLowerCase();
      if (!userByEmail.has(lowerEmail)) {
        userByEmail.set(lowerEmail, user);
      }
    }
  }

  // 9. ProductMedia (product_media + attribute_image)
  const productMedia: TransformedProductMedia[] = [];
  let orphanedMediaProducts = 0;
  let orphanedMediaAttributes = 0;

  for (const row of getRows('product_media')) {
    const legacyId = asInt(row.id);
    if (legacyId === null) continue;
    const legacyProdId = asInt(row.product_id);
    const product =
      legacyProdId !== null ? productMap.get(legacyProdId) : undefined;
    const isOrphanedProduct = legacyProdId !== null && !product;
    if (isOrphanedProduct) orphanedMediaProducts++;

    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);
    const storageKey =
      normalizeStorageKey(row.uri, row.url) ?? `gallery/legacy-${legacyId}`;

    productMedia.push({
      id: legacyUuid('product_media:gallery', legacyId),
      legacySource: MediaLegacySource.PRODUCT_MEDIA,
      legacyId,
      productId: product?.id ?? null,
      legacyProductId: legacyProdId,
      attributeValueId: null,
      legacyAttributeValueId: null,
      mediaKind: MediaKind.GALLERY,
      fileExt: asTrimmedString(row.type),
      fileName: asTrimmedString(row.name) ?? `media-${legacyId}`,
      fileSizeBytes: asInt(row.size),
      storageKey,
      isFeatured: asBoolean(row.featured, false),
      isOrphanedProduct,
      isOrphanedAttribute: false,
      createdAt,
      updatedAt,
    });
  }

  for (const row of getRows('attribute_image')) {
    const legacyId = asInt(row.id);
    if (legacyId === null) continue;
    const legacyProdId = asInt(row.product_id);
    const legacyAttrValId = asInt(row.attribute_value_id);
    const product =
      legacyProdId !== null ? productMap.get(legacyProdId) : undefined;
    const attrVal =
      legacyAttrValId !== null ? attrValueMap.get(legacyAttrValId) : undefined;
    const isOrphanedProduct = legacyProdId !== null && !product;
    const isOrphanedAttribute = legacyAttrValId !== null && !attrVal;

    if (isOrphanedProduct) orphanedMediaProducts++;
    if (isOrphanedAttribute) orphanedMediaAttributes++;

    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);
    const storageKey =
      normalizeStorageKey(row.image_uri, row.image_url) ??
      `attributes/legacy-${legacyId}`;
    const fileName = storageKey.split('/').pop() ?? `attr-${legacyId}`;
    const extMatch = /\.([a-z0-9]+)$/i.exec(fileName);

    productMedia.push({
      id: legacyUuid('product_media:attribute_image', legacyId),
      legacySource: MediaLegacySource.ATTRIBUTE_IMAGE,
      legacyId,
      productId: product?.id ?? null,
      legacyProductId: legacyProdId,
      attributeValueId: attrVal?.id ?? null,
      legacyAttributeValueId: legacyAttrValId,
      mediaKind: MediaKind.ATTRIBUTE_VARIANT,
      fileExt: extMatch?.[1]?.toLowerCase() ?? null,
      fileName,
      fileSizeBytes: null,
      storageKey,
      isFeatured: false,
      isOrphanedProduct,
      isOrphanedAttribute,
      createdAt,
      updatedAt,
    });
  }

  if (orphanedMediaProducts > 0 || orphanedMediaAttributes > 0) {
    warnings.push({
      code: 'ORPHANED_MEDIA_REFERENCES_PRESERVED',
      table: 'product_media',
      message: `Preserved ${orphanedMediaProducts} media rows with deleted product_id and ${orphanedMediaAttributes} media rows with deleted attribute_value_id using nullable FKs.`,
    });
  }

  // 10. StockItems + StockMovements (product_quantities + product_quantity)
  const stockByComposite = new Map<string, TransformedStockItem>();
  let orphanedStockVariants = 0;
  let skippedStockMissingFk = 0;
  let deduplicatedStockKeys = 0;
  let negativeStockItems = 0;
  let nullStockQuantitiesNormalized = 0;

  const upsertStockRecord = (candidate: TransformedStockItem): void => {
    const composite = `${candidate.branchId}:${candidate.productId}:${candidate.variantKey}`;
    const existing = stockByComposite.get(composite);
    if (!existing) {
      stockByComposite.set(composite, candidate);
      return;
    }
    deduplicatedStockKeys++;
    if (candidate.updatedAt >= existing.updatedAt) {
      stockByComposite.set(composite, candidate);
    }
  };

  for (const row of getRows('product_quantities')) {
    const legacyId = asInt(row.id);
    const legacyInvId = asInt(row.inventory_id);
    const legacyProdId = asInt(row.product_id);
    if (legacyId === null || legacyInvId === null || legacyProdId === null) {
      continue;
    }
    const branch = branchMap.get(legacyInvId);
    const product = productMap.get(legacyProdId);
    if (!branch || !product) {
      skippedStockMissingFk++;
      warnings.push({
        code: 'SKIPPED_STOCK_MISSING_FK',
        table: 'product_quantities',
        legacyId,
        message: `Skipped product_quantities legacy_id=${legacyId} (inventory=${legacyInvId}, product=${legacyProdId}) because branch or product does not exist.`,
      });
      continue;
    }

    if (row.qty === null) nullStockQuantitiesNormalized++;
    const qtyOnHand = asNumber(row.qty) ?? 0;
    const qtyOnRoad = asNumber(row.qty_on_road) ?? 0;
    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);

    upsertStockRecord({
      id: legacyUuid('stock_items:product_quantities', legacyId),
      legacySource: StockLegacySource.PRODUCT_QUANTITIES,
      legacyId,
      branchId: branch.id,
      productId: product.id,
      variantKey: 'BASE',
      attributeValueIds: [],
      legacyAttributeValuesRaw: null,
      isOrphanedVariant: false,
      qtyOnHand,
      qtyOnRoad,
      createdAt,
      updatedAt,
    });
  }

  for (const row of getRows('product_quantity')) {
    const legacyId = asInt(row.id);
    const legacyInvId = asInt(row.inventory_id);
    const legacyProdId = asInt(row.product_id);
    if (legacyId === null || legacyInvId === null || legacyProdId === null) {
      continue;
    }
    const branch = branchMap.get(legacyInvId);
    const product = productMap.get(legacyProdId);
    if (!branch || !product) {
      skippedStockMissingFk++;
      warnings.push({
        code: 'SKIPPED_STOCK_MISSING_FK',
        table: 'product_quantity',
        legacyId,
        message: `Skipped product_quantity legacy_id=${legacyId} (inventory=${legacyInvId}, product=${legacyProdId}) because branch or product does not exist.`,
      });
      continue;
    }

    const rawAttrStr = asTrimmedString(row.attribute_values_id);
    const legacyAttrIds = parseAttributeValueIds(rawAttrStr);
    let isOrphanedVariant = false;
    const resolvedUuids: string[] = [];

    for (const attrId of legacyAttrIds) {
      const av = attrValueMap.get(attrId);
      if (av) {
        resolvedUuids.push(av.id);
      } else {
        isOrphanedVariant = true;
      }
    }

    let variantKey = 'BASE';
    if (legacyAttrIds.length > 0) {
      if (isOrphanedVariant) {
        orphanedStockVariants++;
        const sortedLegacy = [...legacyAttrIds].sort((a, b) => a - b).join(',');
        variantKey = `legacy_orphan:${sortedLegacy}`;
      } else {
        resolvedUuids.sort();
        variantKey = resolvedUuids.join(',');
      }
    }

    if (row.qty === null) nullStockQuantitiesNormalized++;
    const qtyOnHand = asNumber(row.qty) ?? 0;
    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);

    upsertStockRecord({
      id: legacyUuid('stock_items:product_quantity', legacyId),
      legacySource: StockLegacySource.PRODUCT_QUANTITY,
      legacyId,
      branchId: branch.id,
      productId: product.id,
      variantKey,
      attributeValueIds: resolvedUuids,
      legacyAttributeValuesRaw: rawAttrStr,
      isOrphanedVariant,
      qtyOnHand,
      qtyOnRoad: 0,
      createdAt,
      updatedAt,
    });
  }

  const stockItems = Array.from(stockByComposite.values());
  const stockMovements: TransformedStockMovement[] = [];
  for (const item of stockItems) {
    if (item.qtyOnHand < 0) negativeStockItems++;
    stockMovements.push({
      id: legacyUuid('stock_movements:initial', `${item.legacySource}:${item.legacyId}`),
      stockItemId: item.id,
      branchId: item.branchId,
      productId: item.productId,
      deltaQty: item.qtyOnHand,
      balanceAfter: item.qtyOnHand,
      reason: StockMovementReason.INITIAL_IMPORT,
      referenceType: item.legacySource,
      referenceId: item.id,
      notes: 'Initial balance imported from legacy MySQL dump',
      performedByUserId: null,
      idempotencyKey: `INITIAL_IMPORT:${item.legacySource}:${item.legacyId}`,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    });
  }

  // 11. Orders
  const orderMap = new Map<number, TransformedOrder>();
  const orders: TransformedOrder[] = [];
  const sourceFinancials: SourceFinancialTotals = {
    ordersSubtotalCents: 0,
    ordersGrandTotalCents: 0,
    ordersTaxCents: 0,
    ordersDeliveryCents: 0,
    dumpsterTotalAmountCents: 0,
  };

  for (const row of getRows('orders')) {
    const legacyId = asInt(row.id);
    const legacyUserId = asInt(row.user_id) ?? 0;
    if (legacyId === null) continue;

    const rawType = asTrimmedString(row.type)?.toLowerCase() ?? 'invoice';
    const documentType =
      rawType === 'estimate'
        ? OrderDocumentType.ESTIMATE
        : OrderDocumentType.INVOICE;
    const prefix = documentType === OrderDocumentType.ESTIMATE ? 'EST' : 'INV';
    const documentNumber = `${prefix}-${String(legacyId).padStart(6, '0')}`;

    const legacyInventoryId = asInt(row.inventory_id);
    const branchId =
      legacyInventoryId !== null && branchMap.has(legacyInventoryId)
        ? branchMap.get(legacyInventoryId)!.id
        : null;
    const customerId = userMap.has(legacyUserId)
      ? userMap.get(legacyUserId)!.id
      : null;

    const subtotal = parseMoney(row.total) ?? 0;
    const taxAmount = parseMoney(row.tax);
    const deliveryFee = parseMoney(row.delivery) ?? 0;
    const paymentFee = parseMoney(row.payment_fee);
    const grandTotal = parseMoney(row.grand_total);
    const { taxCalcType, taxRate } = parseTaxType(row.tax_type);

    sourceFinancials.ordersSubtotalCents += toCents(subtotal);
    sourceFinancials.ordersTaxCents += toCents(taxAmount);
    sourceFinancials.ordersDeliveryCents += toCents(deliveryFee);
    sourceFinancials.ordersGrandTotalCents += toCents(grandTotal);

    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);
    const scheduledRaw = asTrimmedString(row.datetime_selected);

    const order: TransformedOrder = {
      id: legacyUuid('orders', legacyId),
      legacyId,
      documentNumber,
      clientTempCode: null,
      documentType,
      estimateStatus: parseEstimateStatus(row.estimate_status),
      paymentStatus: parseOrderPaymentStatus(row.status),
      isPreferredSale: false,
      customerId,
      legacyUserId,
      createdByUserId: null,
      branchId,
      legacyInventoryId,
      billingCountry: asTrimmedString(row.billing_country) ?? 'US',
      billingFirstName: asTrimmedString(row.billing_first_name) ?? '',
      billingLastName: asTrimmedString(row.billing_last_name) ?? '',
      billingAddress: asTrimmedString(row.billing_address) ?? '',
      billingAddress2: asTrimmedString(row.billing_address2),
      billingCity: asTrimmedString(row.billing_city) ?? 'N/A',
      billingState: asTrimmedString(row.billing_state) ?? 'N/A',
      billingPostcode: asTrimmedString(row.billing_postcode) ?? '',
      billingEmail: asTrimmedString(row.billing_email),
      billingPhone: asTrimmedString(row.billing_phone) ?? '',
      shippingCountry: asTrimmedString(row.shipping_country) ?? 'US',
      shippingFirstName: asTrimmedString(row.shipping_first_name) ?? '',
      shippingLastName: asTrimmedString(row.shipping_last_name) ?? '',
      shippingAddress: asTrimmedString(row.shipping_address) ?? '',
      shippingAddress2: asTrimmedString(row.shipping_address2),
      shippingCity: asTrimmedString(row.shipping_city) ?? 'N/A',
      shippingState: asTrimmedString(row.shipping_state) ?? 'N/A',
      shippingPostcode: asTrimmedString(row.shipping_postcode) ?? '',
      shippingEmail: asTrimmedString(row.shipping_email),
      shippingPhone: asTrimmedString(row.shipping_phone) ?? '',
      differentShip: asBoolean(row.different_ship, false),
      pickupOnStore: asBoolean(row.pickup_on_store, false),
      checkoutNotes: asTrimmedString(row.checkout_notes),
      subtotal,
      taxAmount,
      taxCalcType,
      taxRate,
      taxTypeRaw: asTrimmedString(row.tax_type),
      deliveryFee,
      paymentFee,
      grandTotal,
      paymentMethod: asTrimmedString(row.payment_method),
      paymentTxId: asTrimmedString(row.txid),
      scheduledDatetimeRaw: scheduledRaw,
      scheduledDate: parseScheduledDatetime(scheduledRaw),
      createdAt,
      updatedAt,
    };

    orders.push(order);
    orderMap.set(legacyId, order);
  }

  // 12. OrderItems
  const orderItems: TransformedOrderItem[] = [];
  let orphanedOrderItemProducts = 0;
  let skippedOrderItemsMissingOrder = 0;
  let nullPriceOrderItems = 0;

  for (const row of getRows('order_items')) {
    const legacyId = asInt(row.id);
    const legacyOrderId = asInt(row.order_id);
    const legacyProductId = asInt(row.product_id) ?? 0;
    if (legacyId === null || legacyOrderId === null) continue;

    const order = orderMap.get(legacyOrderId);
    if (!order) {
      skippedOrderItemsMissingOrder++;
      warnings.push({
        code: 'SKIPPED_ORDER_ITEM_MISSING_ORDER',
        table: 'order_items',
        legacyId,
        message: `Skipped order_item legacy_id=${legacyId} because parent order_id=${legacyOrderId} does not exist.`,
      });
      continue;
    }

    const product = productMap.get(legacyProductId);
    if (!product) orphanedOrderItemProducts++;

    const rawAttrStr = asTrimmedString(row.attribute_values_id);
    const rawAttrIds = parseAttributeValueIds(rawAttrStr);
    const resolvedAttributeUuids: string[] = [];
    const resolvedAttributeLabels: Array<{
      legacyId: number;
      name: string | null;
    }> = [];

    for (const aid of rawAttrIds) {
      const av = attrValueMap.get(aid);
      if (av) {
        resolvedAttributeUuids.push(av.id);
        resolvedAttributeLabels.push({ legacyId: aid, name: av.name });
      } else {
        resolvedAttributeLabels.push({ legacyId: aid, name: null });
      }
    }

    const quantity = asNumber(row.quantity) ?? 0;
    const unitPrice = parseMoney(row.price);
    if (unitPrice === null) nullPriceOrderItems++;
    const lineTotal =
      unitPrice !== null ? roundMoney(quantity * unitPrice) : null;

    const createdAt = mysqlTimestampToIso(row.created_at, order.createdAt);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);

    orderItems.push({
      id: legacyUuid('order_items', legacyId),
      legacyId,
      orderId: order.id,
      productId: product?.id ?? null,
      legacyProductId,
      quantity,
      unitPrice,
      lineTotal,
      attributeValueIds: resolvedAttributeUuids,
      productSnapshot: {
        legacyProductId,
        productName: product?.name ?? `Legacy Product #${legacyProductId}`,
        isGutterFeet: product?.isGutterFeet ?? false,
        legacyAttributeValuesRaw: rawAttrStr,
        resolvedAttributes: resolvedAttributeLabels,
      },
      createdAt,
      updatedAt,
    });
  }

  // 13. Deliveries (delivers + deliversweight)
  const deliveries: TransformedDelivery[] = [];
  let orphanedDeliveryOrders = 0;

  for (const row of getRows('delivers')) {
    const legacyId = asInt(row.id);
    if (legacyId === null) continue;
    const dateParsed = parseDeliveryDate(row.date);
    if (dateParsed.usedFallback) {
      warnings.push({
        code: 'DELIVERY_DATE_FALLBACK',
        table: 'delivers',
        legacyId,
        message: `Delivery legacy_id=${legacyId} had unparseable date; used fallback 1970-01-01 preserving legacyDateRaw.`,
      });
    }

    const statusParsed = parseDeliveryStatus(row.status);
    if (!statusParsed.recognized) {
      warnings.push({
        code: 'UNKNOWN_DELIVERY_STATUS',
        table: 'delivers',
        legacyId,
        message: `Delivery legacy_id=${legacyId} had unrecognized status; mapped to UNSPECIFIED preserving legacyStatusRaw.`,
      });
    }

    const legacyUserId = asInt(row.user_id);
    const assignedDriverId =
      legacyUserId !== null && userMap.has(legacyUserId)
        ? userMap.get(legacyUserId)!.id
        : null;

    const legacyOrderId = asInt(row.order_id);
    const orderId =
      legacyOrderId !== null && orderMap.has(legacyOrderId)
        ? orderMap.get(legacyOrderId)!.id
        : null;
    if (legacyOrderId !== null && !orderId) {
      orphanedDeliveryOrders++;
    }

    const planType =
      asTrimmedString(row.type)?.toLowerCase() === 'online'
        ? DeliveryPlanType.ONLINE
        : DeliveryPlanType.PLANNED;
    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);

    deliveries.push({
      id: legacyUuid('deliveries:delivers', legacyId),
      legacySource: DeliveryLegacySource.DELIVERS,
      legacyId,
      deliveryCategory: DeliveryCategory.STANDARD,
      deliveryDate: dateParsed.isoDate,
      legacyDateRaw: asString(row.date) ?? '',
      timeSlot: asTrimmedString(row.time) ?? '8:00AM',
      planType,
      status: statusParsed.status,
      legacyStatusRaw: asTrimmedString(row.status),
      mapLocation: asTrimmedString(row.maplocation),
      mapMarkerUrl: asTrimmedString(row.marker),
      notes: asTrimmedString(row.notes),
      assignedDriverId,
      legacyUserId,
      orderId,
      legacyOrderId,
      createdAt,
      updatedAt,
    });
  }

  for (const row of getRows('deliversweight')) {
    const legacyId = asInt(row.id);
    if (legacyId === null) continue;
    const dateParsed = parseDeliveryDate(row.date);
    const statusParsed = parseDeliveryStatus(row.status);
    const legacyUserId = asInt(row.user_id);
    const assignedDriverId =
      legacyUserId !== null && userMap.has(legacyUserId)
        ? userMap.get(legacyUserId)!.id
        : null;
    const planType =
      asTrimmedString(row.type)?.toLowerCase() === 'online'
        ? DeliveryPlanType.ONLINE
        : DeliveryPlanType.PLANNED;
    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);

    deliveries.push({
      id: legacyUuid('deliveries:deliversweight', legacyId),
      legacySource: DeliveryLegacySource.DELIVERS_WEIGHT,
      legacyId,
      deliveryCategory: DeliveryCategory.DUMPSTER_WEIGHT,
      deliveryDate: dateParsed.isoDate,
      legacyDateRaw: asString(row.date) ?? '',
      timeSlot: asTrimmedString(row.time) ?? '8:00AM',
      planType,
      status: statusParsed.status,
      legacyStatusRaw: asTrimmedString(row.status),
      mapLocation: asTrimmedString(row.maplocation),
      mapMarkerUrl: asTrimmedString(row.marker),
      notes: asTrimmedString(row.notes),
      assignedDriverId,
      legacyUserId,
      orderId: null,
      legacyOrderId: null,
      createdAt,
      updatedAt,
    });
  }

  // 14. DumpsterServices
  const dumpsterServices: TransformedDumpsterService[] = [];
  for (const row of getRows('dumpster_services')) {
    const legacyId = asInt(row.id);
    if (legacyId === null) continue;
    const totalAmount = parseMoney(row.total_amount);
    sourceFinancials.dumpsterTotalAmountCents += toCents(totalAmount);

    const rawPayStatus =
      asTrimmedString(row.payment_status)?.toLowerCase() ?? 'pending';
    let paymentStatus: DumpsterPaymentStatus = DumpsterPaymentStatus.PENDING;
    if (rawPayStatus === 'paid') paymentStatus = DumpsterPaymentStatus.PAID;
    else if (rawPayStatus === 'expired')
      paymentStatus = DumpsterPaymentStatus.EXPIRED;
    else if (rawPayStatus === 'cancelled' || rawPayStatus === 'canceled')
      paymentStatus = DumpsterPaymentStatus.CANCELLED;

    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);
    const rawDue = asTrimmedString(row.payment_due_date);

    dumpsterServices.push({
      id: legacyUuid('dumpster_services', legacyId),
      legacyId,
      serviceDate: asTrimmedString(row.date),
      address: asTrimmedString(row.address) ?? '',
      accountName: asTrimmedString(row.account_name),
      contactName: asTrimmedString(row.contact_name),
      phone: asTrimmedString(row.phone),
      email: asTrimmedString(row.email),
      trailerServicePrice: parseMoney(row.trailer_service_price) ?? 500,
      baseTonsIncluded: asInt(row.base_tons_included),
      extraTonRate: parseMoney(row.extra_ton_rate),
      totalTons: parseMoney(row.total_tons),
      extraTons: parseMoney(row.extra_tons),
      totalAmount,
      hasFeeIncluded: asBoolean(row.has_fee_included, false),
      paymentUrl: asTrimmedString(row.payment_url),
      paymentStatus,
      paymentDueAt: parseUnixEpochSeconds(rawDue),
      legacyPaymentDueRaw: rawDue,
      createdAt,
      updatedAt,
    });
  }

  // 15. Appointments
  const appointments: TransformedAppointment[] = [];
  for (const row of getRows('appointments')) {
    const legacyId = asInt(row.id);
    if (legacyId === null) continue;
    const assignedEmail = asTrimmedString(row.user_email);
    const assignedUser = assignedEmail
      ? userByEmail.get(assignedEmail.toLowerCase())
      : undefined;
    const statusParsed = parseAppointmentStatus(row.status);
    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);

    appointments.push({
      id: legacyUuid('appointments', legacyId),
      legacyId,
      assignedUserId: assignedUser?.id ?? null,
      assignedUserEmail: assignedEmail,
      subject: asTrimmedString(row.subject),
      message: asTrimmedString(row.message),
      customerName: asTrimmedString(row.customer_name),
      customerEmail: asTrimmedString(row.customer_email),
      startDate: mysqlTimestampToIso(row.date_start, createdAt),
      startHour: asTrimmedString(row.hour_start),
      endDate: mysqlTimestampToNullableIso(row.date_end),
      notes: asTrimmedString(row.notes),
      status: statusParsed.status,
      legacyStatusRaw: asString(row.status) ?? '',
      createdAt,
      updatedAt,
    });
  }

  // 16. WorkerLocations (localization)
  const workerLocations: TransformedWorkerLocation[] = [];
  for (const row of getRows('localization')) {
    const legacyId = asInt(row.id);
    if (legacyId === null) continue;
    const legacyUserId = asInt(row.user_id);
    const user =
      legacyUserId !== null ? userMap.get(legacyUserId) : undefined;
    const lat = asNumber(row.latitude);
    const lng = asNumber(row.longitude);
    if (lat === null || lng === null) continue;
    const createdAt = mysqlTimestampToIso(row.created_at);
    const updatedAt = mysqlTimestampToIso(row.updated_at, createdAt);

    workerLocations.push({
      id: legacyUuid('worker_locations', legacyId),
      legacyId,
      userId: user?.id ?? null,
      legacyUserId,
      latitude: lat,
      longitude: lng,
      recordedAt: updatedAt,
      createdAt,
      updatedAt,
    });
  }

  return {
    branches,
    appSettings,
    categories,
    products,
    attributes,
    attributeValues,
    productAttributeValues,
    users,
    productMedia,
    stockItems,
    stockMovements,
    orders,
    orderItems,
    deliveries,
    dumpsterServices,
    appointments,
    workerLocations,
    sourceCounts,
    excludedLegacyTables,
    sourceFinancials,
    anomalies: {
      spamUsersQuarantined,
      orphanedMediaProducts,
      orphanedMediaAttributes,
      orphanedStockVariants,
      skippedStockMissingFk,
      deduplicatedStockKeys,
      deduplicatedProductAttrValues,
      orphanedOrderItemProducts,
      skippedOrderItemsMissingOrder,
      orphanedDeliveryOrders,
      nullPriceOrderItems,
      negativeStockItems,
      nullStockQuantitiesNormalized,
    },
    warnings,
  };
}
