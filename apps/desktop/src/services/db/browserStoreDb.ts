import {
  AccountStatus,
  AppointmentStatus,
  DeliveryCategory,
  DeliveryPlanType,
  DeliveryStatus,
  DumpsterPaymentStatus,
  EstimateStatus,
  OrderDocumentType,
  OrderPaymentStatus,
  PasswordAlgo,
  ProductType,
  StockMovementReason,
  SyncOperation,
  TaxCalcType,
  UserRole,
  generateUuidV7,
  legacyUuid,
} from '@raingutters/shared';
import type {
  ConflictDetail,
  DeferredJobRow,
  DeferredJobType,
  OrderEntity,
  OrderItemEntity,
  StockItemEntity,
  StockMovementEntity,
  SyncEntityTable,
  SyncOutboxRow,
  SyncStateRow,
} from './types.js';
import type {
  CreateOrderOfflineInput,
  DesktopRepository,
  RemoteSyncChange,
  StockDeltaInput,
} from './repository.js';

const STORAGE_KEY = 'raingutters_desktop_demo_store_v1';

interface BrowserStoreSnapshot {
  syncState: SyncStateRow;
  outbox: SyncOutboxRow[];
  deferredJobs: DeferredJobRow[];
  tables: Record<SyncEntityTable, Record<string, unknown>[]>;
}

function createSeedSnapshot(): BrowserStoreSnapshot {
  const now = new Date().toISOString();
  const deviceId = generateUuidV7();
  const branchSur63 = legacyUuid('branches', 1);
  const branchPosen = legacyUuid('branches', 2);
  const catGutters = legacyUuid('categories', 1);
  const catAcc = legacyUuid('categories', 2);
  const attrColor = legacyUuid('attributes', 1);
  const attrSize = legacyUuid('attributes', 2);
  const valWhite = legacyUuid('attribute_values', 1);
  const valBronze = legacyUuid('attribute_values', 2);
  const valSize5 = legacyUuid('attribute_values', 3);
  const valSize6 = legacyUuid('attribute_values', 4);
  const prodGutter = legacyUuid('products', 1);
  const prodDownspout = legacyUuid('products', 2);
  const prodElbow = legacyUuid('products', 3);
  const adminUser = legacyUuid('users', 1);
  const demoCustomer = legacyUuid('users', 200);
  const preferredCustomer = legacyUuid('users', 201);
  const spamCustomer = legacyUuid('users', 999);
  const order1 = legacyUuid('orders', 1);
  const est1 = legacyUuid('orders', 2);

  return {
    syncState: {
      id: 1,
      deviceId,
      lastSeq: 0,
      lastPullAt: null,
      lastPushAt: null,
    },
    outbox: [],
    deferredJobs: [],
    tables: {
      users: [
        {
          id: adminUser,
          firstName: 'Admin',
          lastName: 'Demo',
          email: 'admin@demo.local',
          phone: '555-0100',
          username: 'admin',
          passwordAlgo: PasswordAlgo.NONE,
          role: UserRole.ADMIN,
          accountStatus: AccountStatus.ACTIVE,
          isPreferred: false,
          isSuspectedSpam: false,
          spamReason: null,
          emailVerifiedAt: now,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: demoCustomer,
          firstName: 'Jordan',
          lastName: 'Contracting',
          email: 'customer@demo.local',
          phone: '555-0142',
          username: null,
          passwordAlgo: PasswordAlgo.NONE,
          role: UserRole.CUSTOMER,
          accountStatus: AccountStatus.ACTIVE,
          isPreferred: false,
          isSuspectedSpam: false,
          spamReason: null,
          emailVerifiedAt: null,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: preferredCustomer,
          firstName: 'Midwest',
          lastName: 'Roofing LLC',
          email: 'preferred@demo.local',
          phone: '555-0199',
          username: null,
          passwordAlgo: PasswordAlgo.NONE,
          role: UserRole.CUSTOMER,
          accountStatus: AccountStatus.ACTIVE,
          isPreferred: true,
          isSuspectedSpam: false,
          spamReason: null,
          emailVerifiedAt: null,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: spamCustomer,
          firstName: 'BotAccount',
          lastName: 'TestSpam',
          email: 'spam-example@invalid.test',
          phone: null,
          username: null,
          passwordAlgo: PasswordAlgo.NONE,
          role: UserRole.CUSTOMER,
          accountStatus: AccountStatus.QUARANTINED,
          isPreferred: false,
          isSuspectedSpam: true,
          spamReason: 'Suspicious domain & zero activity (demo)',
          emailVerifiedAt: null,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
      worker_locations: [
        {
          id: legacyUuid('worker_locations', 1),
          userId: adminUser,
          latitude: 41.7798,
          longitude: -87.7056,
          recordedAt: now,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
      branches: [
        {
          id: branchSur63,
          code: 'SUR63',
          name: 'Sur 63 (Chicago)',
          description: 'Sucursal principal Sur 63',
          phone: '555-0101',
          address: '63rd St Warehouse, Chicago IL',
          email: 'sur63@demo.local',
          isActive: true,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: branchPosen,
          code: 'POSEN',
          name: 'Posen Illinois',
          description: 'Sucursal Posen IL',
          phone: '555-0102',
          address: 'Posen Yard, IL 60469',
          email: 'posen@demo.local',
          isActive: true,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
      app_settings: [
        {
          id: legacyUuid('app_settings', 1),
          singletonKey: 'default',
          tax1Type: TaxCalcType.PERCENTAGE,
          tax1Value: 10.25,
          tax2Type: TaxCalcType.PERCENTAGE,
          tax2Value: 0,
          paymentFeePercent: 3.0,
          deliveryBaseFee: 60,
          deliveryExtraFee: 25,
          deliveryOriginLat: 41.7798,
          deliveryOriginLng: -87.7056,
          defaultBranchId: branchSur63,
          onlinePaymentEnabled: true,
          stripeEnabled: true,
          paypalEnabled: false,
          authorizenetEnabled: false,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
      categories: [
        {
          id: catGutters,
          name: 'K-Style Gutters',
          slug: 'k-style-gutters',
          bannerStorageKey: null,
          description: 'Seamless aluminum & copper gutters',
          sortOrder: 1,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: catAcc,
          name: 'Downspouts & Elbows',
          slug: 'downspouts-elbows',
          bannerStorageKey: null,
          description: 'Downspouts, elbows, hangers and miters',
          sortOrder: 2,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
      products: [
        {
          id: prodGutter,
          categoryId: catGutters,
          sku: 'GUT-FEET',
          productType: ProductType.PHYSICAL,
          name: 'Seamless Gutter (Per Foot)',
          slug: 'seamless-gutter-feet',
          isActive: true,
          basePrice: 5.5,
          description: 'Custom extruded seamless aluminum gutter per foot',
          sortOrder: 1,
          isDecimal: true,
          isGutterFeet: true,
          copperRequest: false,
          metadata: null,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: prodDownspout,
          categoryId: catAcc,
          sku: 'DSP-10FT',
          productType: ProductType.PHYSICAL,
          name: 'Downspout 10ft',
          slug: 'downspout-10ft',
          isActive: true,
          basePrice: 18.0,
          description: 'Standard 10-foot aluminum downspout',
          sortOrder: 2,
          isDecimal: false,
          isGutterFeet: false,
          copperRequest: false,
          metadata: null,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: prodElbow,
          categoryId: catAcc,
          sku: 'ELB-A',
          productType: ProductType.PHYSICAL,
          name: 'A-Elbow',
          slug: 'a-elbow',
          isActive: true,
          basePrice: 4.25,
          description: 'Aluminum A-style elbow',
          sortOrder: 3,
          isDecimal: false,
          isGutterFeet: false,
          copperRequest: true,
          metadata: null,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
      attributes: [
        {
          id: attrColor,
          code: 'color',
          name: 'Color',
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: attrSize,
          code: 'size',
          name: 'Size',
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
      attribute_values: [
        {
          id: valWhite,
          attributeId: attrColor,
          name: 'White 30°',
          defaultPriceDelta: 0,
          extraTag: null,
          sortOrder: 1,
          isActive: true,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: valBronze,
          attributeId: attrColor,
          name: 'Royal Brown',
          defaultPriceDelta: 0.5,
          extraTag: null,
          sortOrder: 2,
          isActive: true,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: valSize5,
          attributeId: attrSize,
          name: '5" Standard',
          defaultPriceDelta: 0,
          extraTag: null,
          sortOrder: 1,
          isActive: true,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: valSize6,
          attributeId: attrSize,
          name: '6" Commercial',
          defaultPriceDelta: 2.25,
          extraTag: 'oversize',
          sortOrder: 2,
          isActive: true,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
      product_attribute_values: [
        {
          id: legacyUuid('pav', 1),
          productId: prodGutter,
          attributeValueId: valWhite,
          priceDelta: 0,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: legacyUuid('pav', 2),
          productId: prodGutter,
          attributeValueId: valBronze,
          priceDelta: 0.75,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: legacyUuid('pav', 3),
          productId: prodGutter,
          attributeValueId: valSize5,
          priceDelta: 0,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: legacyUuid('pav', 4),
          productId: prodGutter,
          attributeValueId: valSize6,
          priceDelta: 2.5,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: legacyUuid('pav', 5),
          productId: prodDownspout,
          attributeValueId: valWhite,
          priceDelta: 0,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: legacyUuid('pav', 6),
          productId: prodDownspout,
          attributeValueId: valSize6,
          priceDelta: 4.0,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
      product_media: [],
      stock_items: [
        {
          id: legacyUuid('stock_items', 1),
          branchId: branchSur63,
          productId: prodGutter,
          variantKey: 'BASE',
          attributeValueIds: [],
          isOrphanedVariant: false,
          qtyOnHand: 1200,
          qtyOnRoad: 0,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: legacyUuid('stock_items', 2),
          branchId: branchSur63,
          productId: prodDownspout,
          variantKey: 'BASE',
          attributeValueIds: [],
          isOrphanedVariant: false,
          qtyOnHand: 85,
          qtyOnRoad: 10,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: legacyUuid('stock_items', 3),
          branchId: branchPosen,
          productId: prodElbow,
          variantKey: 'BASE',
          attributeValueIds: [],
          isOrphanedVariant: false,
          qtyOnHand: -4,
          qtyOnRoad: 0,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
      stock_movements: [],
      orders: [
        {
          id: order1,
          documentNumber: 'INV-DEMO-0001',
          clientTempCode: null,
          documentType: OrderDocumentType.INVOICE,
          estimateStatus: null,
          paymentStatus: OrderPaymentStatus.PAID,
          isPreferredSale: true,
          customerId: preferredCustomer,
          createdByUserId: adminUser,
          branchId: branchSur63,
          billingCountry: 'US',
          billingFirstName: 'Midwest',
          billingLastName: 'Roofing LLC',
          billingAddress: '100 Main Ave',
          billingAddress2: null,
          billingCity: 'Chicago',
          billingState: 'IL',
          billingPostcode: '60629',
          billingEmail: 'preferred@demo.local',
          billingPhone: '555-0199',
          shippingCountry: 'US',
          shippingFirstName: 'Midwest',
          shippingLastName: 'Roofing LLC',
          shippingAddress: '100 Main Ave',
          shippingAddress2: null,
          shippingCity: 'Chicago',
          shippingState: 'IL',
          shippingPostcode: '60629',
          shippingEmail: 'preferred@demo.local',
          shippingPhone: '555-0199',
          differentShip: false,
          pickupOnStore: false,
          checkoutNotes: 'Demo preferred invoice',
          subtotal: 315,
          taxAmount: 32.29,
          taxCalcType: TaxCalcType.PERCENTAGE,
          taxRate: 10.25,
          deliveryFee: 60,
          paymentFee: 0,
          grandTotal: 407.29,
          paymentMethod: 'CASH',
          paymentTxId: null,
          scheduledDate: null,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: est1,
          documentNumber: 'EST-DEMO-0001',
          clientTempCode: null,
          documentType: OrderDocumentType.ESTIMATE,
          estimateStatus: EstimateStatus.SENT,
          paymentStatus: OrderPaymentStatus.UNPAID,
          isPreferredSale: false,
          customerId: demoCustomer,
          createdByUserId: adminUser,
          branchId: branchPosen,
          billingCountry: 'US',
          billingFirstName: 'Jordan',
          billingLastName: 'Contracting',
          billingAddress: '240 Oak Ln',
          billingAddress2: null,
          billingCity: 'Posen',
          billingState: 'IL',
          billingPostcode: '60469',
          billingEmail: 'customer@demo.local',
          billingPhone: '555-0142',
          shippingCountry: 'US',
          shippingFirstName: 'Jordan',
          shippingLastName: 'Contracting',
          shippingAddress: '240 Oak Ln',
          shippingAddress2: null,
          shippingCity: 'Posen',
          shippingState: 'IL',
          shippingPostcode: '60469',
          shippingEmail: 'customer@demo.local',
          shippingPhone: '555-0142',
          differentShip: false,
          pickupOnStore: true,
          checkoutNotes: 'Pending approval',
          subtotal: 180,
          taxAmount: 18.45,
          taxCalcType: TaxCalcType.PERCENTAGE,
          taxRate: 10.25,
          deliveryFee: 0,
          paymentFee: 0,
          grandTotal: 198.45,
          paymentMethod: null,
          paymentTxId: null,
          scheduledDate: null,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
      order_items: [
        {
          id: legacyUuid('order_items', 1),
          orderId: order1,
          productId: prodGutter,
          quantity: 40,
          unitPrice: 5.5,
          lineTotal: 220,
          attributeValueIds: [valWhite, valSize5],
          productSnapshot: {
            name: 'Seamless Gutter (Per Foot)',
            isGutterFeet: true,
            isDecimal: true,
            attributes: ['White 30°', '5" Standard'],
            isOversize: false,
          },
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: legacyUuid('order_items', 2),
          orderId: est1,
          productId: prodDownspout,
          quantity: 10,
          unitPrice: 18,
          lineTotal: 180,
          attributeValueIds: [valWhite],
          productSnapshot: {
            name: 'Downspout 10ft',
            isGutterFeet: false,
            isDecimal: false,
            attributes: ['White 30°'],
            isOversize: false,
          },
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
      deliveries: [
        {
          id: legacyUuid('deliveries', 1),
          legacySource: 'DELIVERS',
          deliveryCategory: DeliveryCategory.STANDARD,
          deliveryDate: now.slice(0, 10),
          timeSlot: '8:00AM',
          planType: DeliveryPlanType.PLANNED,
          status: DeliveryStatus.CONFIRMED,
          mapLocation: '100 Main Ave, Chicago IL',
          mapMarkerUrl: null,
          notes: 'Call before arrival',
          assignedDriverId: adminUser,
          orderId: order1,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
      dumpster_services: [
        {
          id: legacyUuid('dumpster_services', 1),
          serviceDate: now.slice(0, 10),
          address: '410 Industrial Blvd, Posen IL',
          accountName: 'Midwest Roofing LLC',
          contactName: 'Jordan',
          phone: '555-0199',
          email: 'preferred@demo.local',
          trailerServicePrice: 500,
          baseTonsIncluded: 2,
          extraTonRate: 85,
          totalTons: 3,
          extraTons: 1,
          totalAmount: 602.55,
          hasFeeIncluded: true,
          paymentUrl: null,
          paymentStatus: DumpsterPaymentStatus.PENDING,
          paymentDueAt: null,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
      appointments: [
        {
          id: legacyUuid('appointments', 1),
          assignedUserId: adminUser,
          assignedUserEmail: 'admin@demo.local',
          subject: 'Medición residencial 6" Commercial',
          message: 'Revisar caída de techo norte',
          customerName: 'Jordan Contracting',
          customerEmail: 'customer@demo.local',
          startDate: now,
          startHour: '10:00AM',
          endDate: null,
          notes: null,
          status: AppointmentStatus.CONFIRMED,
          version: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
      ],
    },
  };
}

export class BrowserDemoRepository implements DesktopRepository {
  private state: BrowserStoreSnapshot;

  constructor() {
    this.state = this.load();
  }

  private load(): BrowserStoreSnapshot {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createSeedSnapshot();
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedSnapshot();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    try {
      return JSON.parse(raw) as BrowserStoreSnapshot;
    } catch {
      const seed = createSeedSnapshot();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
  }

  private persist(): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    }
  }

  async init(defaultDeviceId?: string): Promise<void> {
    if (defaultDeviceId && !this.state.syncState.deviceId) {
      this.state.syncState.deviceId = defaultDeviceId;
      this.persist();
    }
  }

  async getSyncState(): Promise<SyncStateRow> {
    return { ...this.state.syncState };
  }

  async updateSyncState(
    patch: Partial<Pick<SyncStateRow, 'deviceId' | 'lastSeq' | 'lastPullAt' | 'lastPushAt'>>,
  ): Promise<void> {
    this.state.syncState = { ...this.state.syncState, ...patch };
    this.persist();
  }

  async listPendingOutbox(limit: number = 200): Promise<SyncOutboxRow[]> {
    return this.state.outbox
      .filter((o) => o.status === 'PENDING')
      .slice(0, limit);
  }

  async listOutboxByStatus(
    statuses?: SyncOutboxRow['status'][],
  ): Promise<SyncOutboxRow[]> {
    if (!statuses || statuses.length === 0) return [...this.state.outbox];
    return this.state.outbox.filter((o) => statuses.includes(o.status));
  }

  async getOutboxCounts(): Promise<{
    pending: number;
    conflict: number;
    failed: number;
  }> {
    let pending = 0;
    let conflict = 0;
    let failed = 0;
    for (const o of this.state.outbox) {
      if (o.status === 'PENDING') pending++;
      if (o.status === 'CONFLICT') conflict++;
      if (o.status === 'FAILED') failed++;
    }
    return { pending, conflict, failed };
  }

  async listConflicts(): Promise<ConflictDetail[]> {
    return this.state.outbox
      .filter((o) => o.status === 'CONFLICT')
      .map((o) => {
        const err = o.lastError
          ? (JSON.parse(o.lastError) as {
              serverVersion?: number;
              serverRecord?: Record<string, unknown>;
            })
          : {};
        return {
          operationId: o.operationId,
          entityType: o.entityType,
          entityId: o.entityId,
          operation: o.operation,
          expectedVersion: o.expectedVersion,
          localPayload: JSON.parse(o.payloadJson) as Record<string, unknown>,
          serverVersion: err.serverVersion ?? 0,
          serverRecord: err.serverRecord ?? {},
          detectedAt: o.updatedAt,
        };
      });
  }

  async markOutboxSynced(operationId: string): Promise<void> {
    const row = this.state.outbox.find((o) => o.operationId === operationId);
    if (row) {
      row.status = 'SYNCED';
      row.attempts++;
      row.lastError = null;
      row.updatedAt = new Date().toISOString();
      this.persist();
    }
  }

  async markOutboxConflict(
    operationId: string,
    detail: { serverVersion: number; serverRecord: Record<string, unknown> },
  ): Promise<void> {
    const row = this.state.outbox.find((o) => o.operationId === operationId);
    if (row) {
      row.status = 'CONFLICT';
      row.attempts++;
      row.lastError = JSON.stringify(detail);
      row.updatedAt = new Date().toISOString();
      this.persist();
    }
  }

  async markOutboxFailed(operationId: string, errorMessage: string): Promise<void> {
    const row = this.state.outbox.find((o) => o.operationId === operationId);
    if (row) {
      row.status = 'FAILED';
      row.attempts++;
      row.lastError = errorMessage;
      row.updatedAt = new Date().toISOString();
      this.persist();
    }
  }

  async resolveConflictKeepServer(operationId: string): Promise<void> {
    const conflicts = await this.listConflicts();
    const conflict = conflicts.find((c) => c.operationId === operationId);
    if (!conflict) return;
    if (Object.keys(conflict.serverRecord).length > 0) {
      await this.applyRemoteChanges([
        {
          seq: 0,
          entityType: conflict.entityType,
          entityId: conflict.entityId,
          operation: SyncOperation.UPSERT,
          payload: conflict.serverRecord,
        },
      ]);
    }
    await this.markOutboxSynced(operationId);
  }

  async resolveConflictRetryLocal(operationId: string): Promise<void> {
    const conflicts = await this.listConflicts();
    const conflict = conflicts.find((c) => c.operationId === operationId);
    const row = this.state.outbox.find((o) => o.operationId === operationId);
    if (!conflict || !row) return;
    row.status = 'PENDING';
    row.expectedVersion = conflict.serverVersion;
    row.lastError = null;
    row.updatedAt = new Date().toISOString();
    this.persist();
  }

  async applyRemoteChanges(changes: RemoteSyncChange[]): Promise<void> {
    for (const ch of changes) {
      const list = this.state.tables[ch.entityType] ?? [];
      const idx = list.findIndex((r) => r.id === ch.entityId);
      const nextRec = {
        ...ch.payload,
        id: ch.entityId,
        ...(ch.operation === SyncOperation.DELETE
          ? { deletedAt: (ch.payload.deletedAt as string) ?? new Date().toISOString() }
          : {}),
      };
      if (idx >= 0) {
        list[idx] = nextRec;
      } else {
        list.push(nextRec);
      }
      this.state.tables[ch.entityType] = list;
    }
    this.persist();
  }

  async listEntities<T extends object>(
    table: SyncEntityTable,
    opts?: { includeDeleted?: boolean },
  ): Promise<T[]> {
    const rows = this.state.tables[table] ?? [];
    const filtered = opts?.includeDeleted
      ? rows
      : rows.filter((r) => r.deletedAt === null || r.deletedAt === undefined);
    return filtered as T[];
  }

  async getEntityById<T extends object>(
    table: SyncEntityTable,
    id: string,
  ): Promise<T | null> {
    const rows = this.state.tables[table] ?? [];
    const found = rows.find((r) => r.id === id);
    return (found as T | undefined) ?? null;
  }

  async saveEntityLocalAndEnqueue<T extends object>(
    table: SyncEntityTable,
    entity: Partial<T> & { id?: string },
    isNew: boolean,
    expectedVersion?: number,
  ): Promise<T> {
    const now = new Date().toISOString();
    const id = entity.id ?? generateUuidV7();
    const list = this.state.tables[table] ?? [];
    const existingIdx = list.findIndex((r) => r.id === id);
    const existing = existingIdx >= 0 ? list[existingIdx] : undefined;
    const entityRec = entity as Record<string, unknown>;
    const baseVersion =
      expectedVersion ??
      (existing && typeof existing.version === 'number' ? existing.version : 1);

    const saved: Record<string, unknown> = {
      ...(existing ?? {}),
      ...entityRec,
      id,
      version: isNew ? 1 : baseVersion + 1,
      createdAt:
        (existing?.createdAt as string | undefined) ??
        (entityRec.createdAt as string | undefined) ??
        now,
      updatedAt: now,
      deletedAt: (entityRec.deletedAt as string | null | undefined) ?? null,
      lastModifiedByDeviceId: this.state.syncState.deviceId,
    };

    if (existingIdx >= 0) {
      list[existingIdx] = saved;
    } else {
      list.unshift(saved);
    }
    this.state.tables[table] = list;

    this.state.outbox.push({
      operationId: generateUuidV7(),
      entityType: table,
      entityId: id,
      operation: SyncOperation.UPSERT,
      expectedVersion: isNew ? null : baseVersion,
      payloadJson: JSON.stringify(saved),
      status: 'PENDING',
      attempts: 0,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    });
    this.persist();
    return saved as T;
  }

  async softDeleteEntityLocalAndEnqueue(
    table: SyncEntityTable,
    id: string,
    expectedVersion?: number,
  ): Promise<void> {
    const existing = await this.getEntityById<Record<string, unknown>>(table, id);
    if (!existing) return;
    const now = new Date().toISOString();
    const baseVersion =
      expectedVersion ??
      (typeof existing.version === 'number' ? existing.version : 1);
    existing.deletedAt = now;
    existing.updatedAt = now;
    existing.version = baseVersion + 1;
    this.state.outbox.push({
      operationId: generateUuidV7(),
      entityType: table,
      entityId: id,
      operation: SyncOperation.DELETE,
      expectedVersion: baseVersion,
      payloadJson: JSON.stringify({ deletedAt: now }),
      status: 'PENDING',
      attempts: 0,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    });
    this.persist();
  }

  async adjustStockOffline(input: StockDeltaInput): Promise<StockItemEntity> {
    const list = this.state.tables.stock_items as unknown as StockItemEntity[];
    const item = list.find((s) => s.id === input.stockItemId);
    if (!item) {
      throw new Error(`StockItem ${input.stockItemId} not found`);
    }
    const now = new Date().toISOString();
    item.qtyOnHand = Number((item.qtyOnHand + input.deltaQty).toFixed(3));
    item.version += 1;
    item.updatedAt = now;

    const movement: StockMovementEntity = {
      id: generateUuidV7(),
      stockItemId: item.id,
      branchId: input.branchId,
      productId: input.productId,
      deltaQty: input.deltaQty,
      balanceAfter: item.qtyOnHand,
      reason: input.reason,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      notes: input.notes ?? null,
      performedByUserId: input.performedByUserId ?? null,
      idempotencyKey:
        input.idempotencyKey ?? `${this.state.syncState.deviceId}:adj:${generateUuidV7()}`,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.state.tables.stock_movements.unshift(
      movement as unknown as Record<string, unknown>,
    );
    this.state.outbox.push({
      operationId: generateUuidV7(),
      entityType: 'stock_items',
      entityId: item.id,
      operation: SyncOperation.STOCK_DELTA,
      expectedVersion: null,
      payloadJson: JSON.stringify({
        stockItemId: item.id,
        branchId: input.branchId,
        productId: input.productId,
        deltaQty: input.deltaQty,
        reason: input.reason,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        notes: input.notes ?? null,
        idempotencyKey: movement.idempotencyKey,
      }),
      status: 'PENDING',
      attempts: 0,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    });
    this.persist();
    return { ...item };
  }

  async createOrderOffline(
    input: CreateOrderOfflineInput,
  ): Promise<{ order: OrderEntity; items: OrderItemEntity[] }> {
    const now = new Date().toISOString();
    const orderId = generateUuidV7();
    const clientTempCode = `OFF-${this.state.syncState.deviceId.slice(-4).toUpperCase()}-${orderId.slice(-8).toUpperCase()}`;

    const order: OrderEntity = {
      id: orderId,
      documentNumber: clientTempCode,
      clientTempCode,
      documentType: input.documentType,
      estimateStatus:
        input.documentType === OrderDocumentType.ESTIMATE
          ? input.estimateStatus ?? EstimateStatus.DRAFT
          : null,
      paymentStatus: input.paymentStatus ?? OrderPaymentStatus.UNPAID,
      isPreferredSale: input.isPreferredSale ?? false,
      customerId: input.customerId ?? null,
      createdByUserId: input.createdByUserId ?? null,
      branchId: input.branchId,
      billingCountry: 'US',
      billingFirstName: input.billingFirstName,
      billingLastName: input.billingLastName,
      billingAddress: input.billingAddress,
      billingAddress2: input.billingAddress2 ?? null,
      billingCity: input.billingCity ?? 'N/A',
      billingState: input.billingState ?? 'N/A',
      billingPostcode: input.billingPostcode,
      billingEmail: input.billingEmail ?? null,
      billingPhone: input.billingPhone,
      shippingCountry: 'US',
      shippingFirstName: input.shippingFirstName ?? input.billingFirstName,
      shippingLastName: input.shippingLastName ?? input.billingLastName,
      shippingAddress: input.shippingAddress ?? input.billingAddress,
      shippingAddress2: input.shippingAddress2 ?? input.billingAddress2 ?? null,
      shippingCity: input.shippingCity ?? input.billingCity ?? 'N/A',
      shippingState: input.shippingState ?? input.billingState ?? 'N/A',
      shippingPostcode: input.shippingPostcode ?? input.billingPostcode,
      shippingEmail: input.shippingEmail ?? input.billingEmail ?? null,
      shippingPhone: input.shippingPhone ?? input.billingPhone,
      differentShip: input.differentShip ?? false,
      pickupOnStore: input.pickupOnStore ?? false,
      checkoutNotes: input.checkoutNotes ?? null,
      subtotal: input.subtotal,
      taxAmount: input.taxAmount,
      taxCalcType: input.taxCalcType ?? 'PERCENTAGE',
      taxRate: input.taxRate ?? 0,
      deliveryFee: input.deliveryFee,
      paymentFee: input.paymentFee,
      grandTotal: input.grandTotal,
      paymentMethod: input.paymentMethod ?? null,
      paymentTxId: null,
      scheduledDate: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      lastModifiedByDeviceId: this.state.syncState.deviceId,
    };

    const savedOrder = await this.saveEntityLocalAndEnqueue<OrderEntity>(
      'orders',
      order,
      true,
    );

    const items: OrderItemEntity[] = [];
    for (const line of input.items) {
      const savedItem = await this.saveEntityLocalAndEnqueue<OrderItemEntity>(
        'order_items',
        {
          id: generateUuidV7(),
          orderId,
          productId: line.productId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineTotal: line.lineTotal,
          attributeValueIds: line.attributeValueIds,
          productSnapshot: line.productSnapshot,
        },
        true,
      );
      items.push(savedItem);

      if (
        input.documentType === OrderDocumentType.INVOICE &&
        input.branchId &&
        line.productId
      ) {
        const stockList = this.state.tables
          .stock_items as unknown as StockItemEntity[];
        const stockItem =
          stockList.find(
            (s) =>
              s.branchId === input.branchId &&
              s.productId === line.productId &&
              s.deletedAt === null,
          ) ?? null;
        if (stockItem) {
          await this.adjustStockOffline({
            stockItemId: stockItem.id,
            branchId: input.branchId,
            productId: line.productId,
            deltaQty: -Math.abs(line.quantity),
            reason: StockMovementReason.SALE_ORDER,
            referenceType: 'orders',
            referenceId: orderId,
            notes: `Offline sale ${clientTempCode}`,
            performedByUserId: input.createdByUserId ?? null,
            idempotencyKey: `${this.state.syncState.deviceId}:sale:${orderId}:${savedItem.id}`,
          });
        }
      }
    }

    return { order: savedOrder, items };
  }

  async convertEstimateToInvoiceOffline(
    orderId: string,
    actorUserId: string | null,
  ): Promise<OrderEntity> {
    const order = await this.getEntityById<OrderEntity>('orders', orderId);
    if (!order) throw new Error(`Estimate ${orderId} not found`);

    const updated = await this.saveEntityLocalAndEnqueue<OrderEntity>(
      'orders',
      {
        id: order.id,
        documentType: OrderDocumentType.INVOICE,
        estimateStatus: EstimateStatus.CONVERTED,
      },
      false,
      order.version,
    );

    const items = (
      await this.listEntities<OrderItemEntity>('order_items')
    ).filter((i) => i.orderId === order.id);
    if (order.branchId) {
      const stockList = this.state.tables
        .stock_items as unknown as StockItemEntity[];
      for (const item of items) {
        const stockItem = stockList.find(
          (s) =>
            s.branchId === order.branchId &&
            s.productId === item.productId &&
            s.deletedAt === null,
        );
        if (stockItem && item.productId) {
          await this.adjustStockOffline({
            stockItemId: stockItem.id,
            branchId: order.branchId,
            productId: item.productId,
            deltaQty: -Math.abs(item.quantity),
            reason: StockMovementReason.SALE_ORDER,
            referenceType: 'orders',
            referenceId: order.id,
            notes: `Converted estimate ${order.documentNumber}`,
            performedByUserId: actorUserId,
          });
        }
      }
    }

    return updated;
  }

  async applyOrderServerAssignment(
    orderId: string,
    documentNumber: string,
    serverVersion: number,
  ): Promise<void> {
    const order = await this.getEntityById<OrderEntity>('orders', orderId);
    if (order) {
      order.documentNumber = documentNumber;
      order.version = serverVersion;
      order.updatedAt = new Date().toISOString();
      this.persist();
    }
  }

  async enqueueDeferredJob(
    jobType: DeferredJobType,
    targetId: string,
    payload: Record<string, unknown>,
  ): Promise<DeferredJobRow> {
    const now = new Date().toISOString();
    const row: DeferredJobRow = {
      id: generateUuidV7(),
      jobType,
      targetId,
      payloadJson: JSON.stringify(payload),
      status: 'PENDING',
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };
    this.state.deferredJobs.unshift(row);
    this.persist();
    return row;
  }

  async listDeferredJobs(
    status?: DeferredJobRow['status'],
  ): Promise<DeferredJobRow[]> {
    return status
      ? this.state.deferredJobs.filter((j) => j.status === status)
      : [...this.state.deferredJobs];
  }

  async markDeferredJobStatus(
    id: string,
    status: DeferredJobRow['status'],
    lastError: string | null = null,
  ): Promise<void> {
    const job = this.state.deferredJobs.find((j) => j.id === id);
    if (job) {
      job.status = status;
      job.lastError = lastError;
      job.updatedAt = new Date().toISOString();
      this.persist();
    }
  }
}
