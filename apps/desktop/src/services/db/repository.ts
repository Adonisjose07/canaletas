import {
  EstimateStatus,
  OrderDocumentType,
  OrderPaymentStatus,
  StockMovementReason,
  SyncOperation,
  generateUuidV7,
} from '@raingutters/shared';
import {
  TABLE_META,
  entityToSqliteRecord,
  normalizePayloadForSync,
  sqliteRowToEntity,
} from './columnMaps.js';
import type {
  ConflictDetail,
  DeferredJobRow,
  DeferredJobType,
  LocalDb,
  OrderEntity,
  OrderItemEntity,
  StockItemEntity,
  StockMovementEntity,
  SyncEntityTable,
  SyncOutboxRow,
  SyncStateRow,
} from './types.js';

export interface CreateOrderItemInput {
  productId: string | null;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  attributeValueIds: string[];
  variantKey?: string;
  productSnapshot: Record<string, unknown>;
}

export interface CreateOrderOfflineInput {
  documentType: OrderDocumentType | string;
  estimateStatus?: EstimateStatus | string | null;
  paymentStatus?: OrderPaymentStatus | string;
  isPreferredSale?: boolean;
  customerId?: string | null;
  createdByUserId?: string | null;
  branchId: string | null;
  billingFirstName: string;
  billingLastName: string;
  billingAddress: string;
  billingAddress2?: string | null;
  billingCity?: string;
  billingState?: string;
  billingPostcode: string;
  billingEmail?: string | null;
  billingPhone: string;
  shippingFirstName?: string;
  shippingLastName?: string;
  shippingAddress?: string;
  shippingAddress2?: string | null;
  shippingCity?: string;
  shippingState?: string;
  shippingPostcode?: string;
  shippingEmail?: string | null;
  shippingPhone?: string;
  differentShip?: boolean;
  pickupOnStore?: boolean;
  checkoutNotes?: string | null;
  subtotal: number;
  taxAmount: number;
  taxCalcType?: string | null;
  taxRate?: number | null;
  deliveryFee: number;
  paymentFee: number;
  grandTotal: number;
  paymentMethod?: string | null;
  items: CreateOrderItemInput[];
}

export interface StockDeltaInput {
  stockItemId: string;
  branchId: string;
  productId: string;
  deltaQty: number;
  reason: StockMovementReason | string;
  referenceType?: string | null;
  referenceId?: string | null;
  notes?: string | null;
  performedByUserId?: string | null;
  idempotencyKey?: string;
}

export interface RemoteSyncChange {
  seq: number;
  entityType: SyncEntityTable;
  entityId: string;
  operation: string;
  payload: Record<string, unknown>;
}

export interface DesktopRepository {
  init(defaultDeviceId?: string): Promise<void>;
  getSyncState(): Promise<SyncStateRow>;
  updateSyncState(
    patch: Partial<Pick<SyncStateRow, 'deviceId' | 'lastSeq' | 'lastPullAt' | 'lastPushAt'>>,
  ): Promise<void>;
  listPendingOutbox(limit?: number): Promise<SyncOutboxRow[]>;
  listOutboxByStatus(statuses?: SyncOutboxRow['status'][]): Promise<SyncOutboxRow[]>;
  getOutboxCounts(): Promise<{ pending: number; conflict: number; failed: number }>;
  listConflicts(): Promise<ConflictDetail[]>;
  markOutboxSynced(operationId: string): Promise<void>;
  markOutboxConflict(
    operationId: string,
    detail: { serverVersion: number; serverRecord: Record<string, unknown> },
  ): Promise<void>;
  markOutboxFailed(operationId: string, errorMessage: string): Promise<void>;
  resolveConflictKeepServer(operationId: string): Promise<void>;
  resolveConflictRetryLocal(operationId: string): Promise<void>;
  applyRemoteChanges(changes: RemoteSyncChange[]): Promise<void>;

  listEntities<T extends object>(
    table: SyncEntityTable,
    opts?: { includeDeleted?: boolean },
  ): Promise<T[]>;
  getEntityById<T extends object>(
    table: SyncEntityTable,
    id: string,
  ): Promise<T | null>;
  saveEntityLocalAndEnqueue<T extends object>(
    table: SyncEntityTable,
    entity: Partial<T> & { id?: string },
    isNew: boolean,
    expectedVersion?: number,
  ): Promise<T>;
  softDeleteEntityLocalAndEnqueue(
    table: SyncEntityTable,
    id: string,
    expectedVersion?: number,
  ): Promise<void>;
  adjustStockOffline(input: StockDeltaInput): Promise<StockItemEntity>;
  createOrderOffline(
    input: CreateOrderOfflineInput,
  ): Promise<{ order: OrderEntity; items: OrderItemEntity[] }>;
  convertEstimateToInvoiceOffline(
    orderId: string,
    actorUserId: string | null,
  ): Promise<OrderEntity>;
  applyOrderServerAssignment(
    orderId: string,
    documentNumber: string,
    serverVersion: number,
  ): Promise<void>;

  enqueueDeferredJob(
    jobType: DeferredJobType,
    targetId: string,
    payload: Record<string, unknown>,
  ): Promise<DeferredJobRow>;
  listDeferredJobs(status?: DeferredJobRow['status']): Promise<DeferredJobRow[]>;
  markDeferredJobStatus(
    id: string,
    status: DeferredJobRow['status'],
    lastError?: string | null,
  ): Promise<void>;
}

export class SqliteRepository implements DesktopRepository {
  constructor(private readonly db: LocalDb) {}

  async init(defaultDeviceId?: string): Promise<void> {
    await this.db.init();
    const rows = await this.db.query<{ id: number }>(
      'SELECT id FROM sync_state WHERE id = 1',
    );
    if (rows.length === 0) {
      await this.db.execute(
        'INSERT INTO sync_state (id, device_id, last_seq) VALUES (1, ?, 0)',
        [defaultDeviceId ?? generateUuidV7()],
      );
    }
  }

  async getSyncState(): Promise<SyncStateRow> {
    const rows = await this.db.query<Record<string, unknown>>(
      'SELECT id, device_id, last_seq, last_pull_at, last_push_at FROM sync_state WHERE id = 1',
    );
    const row = rows[0];
    if (!row) {
      const id = generateUuidV7();
      await this.db.execute(
        'INSERT INTO sync_state (id, device_id, last_seq) VALUES (1, ?, 0)',
        [id],
      );
      return {
        id: 1,
        deviceId: id,
        lastSeq: 0,
        lastPullAt: null,
        lastPushAt: null,
      };
    }
    return {
      id: Number(row.id),
      deviceId: String(row.device_id),
      lastSeq: Number(row.last_seq ?? 0),
      lastPullAt: (row.last_pull_at as string | null) ?? null,
      lastPushAt: (row.last_push_at as string | null) ?? null,
    };
  }

  async updateSyncState(
    patch: Partial<Pick<SyncStateRow, 'deviceId' | 'lastSeq' | 'lastPullAt' | 'lastPushAt'>>,
  ): Promise<void> {
    const sets: string[] = [];
    const params: unknown[] = [];
    if (patch.deviceId !== undefined) {
      sets.push('device_id = ?');
      params.push(patch.deviceId);
    }
    if (patch.lastSeq !== undefined) {
      sets.push('last_seq = ?');
      params.push(patch.lastSeq);
    }
    if (patch.lastPullAt !== undefined) {
      sets.push('last_pull_at = ?');
      params.push(patch.lastPullAt);
    }
    if (patch.lastPushAt !== undefined) {
      sets.push('last_push_at = ?');
      params.push(patch.lastPushAt);
    }
    if (sets.length === 0) return;
    await this.db.execute(`UPDATE sync_state SET ${sets.join(', ')} WHERE id = 1`, params);
  }

  private mapOutboxRow(r: Record<string, unknown>): SyncOutboxRow {
    return {
      operationId: String(r.operation_id),
      entityType: r.entity_type as SyncEntityTable,
      entityId: String(r.entity_id),
      operation: String(r.operation),
      expectedVersion:
        r.expected_version !== null && r.expected_version !== undefined
          ? Number(r.expected_version)
          : null,
      payloadJson: String(r.payload_json),
      status: r.status as SyncOutboxRow['status'],
      attempts: Number(r.attempts ?? 0),
      lastError: (r.last_error as string | null) ?? null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  async listPendingOutbox(limit: number = 200): Promise<SyncOutboxRow[]> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM sync_outbox WHERE status = 'PENDING' ORDER BY created_at ASC LIMIT ?`,
      [limit],
    );
    return rows.map((r) => this.mapOutboxRow(r));
  }

  async listOutboxByStatus(
    statuses?: SyncOutboxRow['status'][],
  ): Promise<SyncOutboxRow[]> {
    if (!statuses || statuses.length === 0) {
      const rows = await this.db.query<Record<string, unknown>>(
        'SELECT * FROM sync_outbox ORDER BY created_at DESC LIMIT 200',
      );
      return rows.map((r) => this.mapOutboxRow(r));
    }
    const placeholders = statuses.map(() => '?').join(', ');
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM sync_outbox WHERE status IN (${placeholders}) ORDER BY created_at DESC LIMIT 200`,
      statuses,
    );
    return rows.map((r) => this.mapOutboxRow(r));
  }

  async getOutboxCounts(): Promise<{
    pending: number;
    conflict: number;
    failed: number;
  }> {
    const rows = await this.db.query<{ status: string; cnt: number }>(
      `SELECT status, COUNT(*) AS cnt FROM sync_outbox WHERE status IN ('PENDING', 'CONFLICT', 'FAILED') GROUP BY status`,
    );
    let pending = 0;
    let conflict = 0;
    let failed = 0;
    for (const r of rows) {
      if (r.status === 'PENDING') pending = Number(r.cnt);
      if (r.status === 'CONFLICT') conflict = Number(r.cnt);
      if (r.status === 'FAILED') failed = Number(r.cnt);
    }
    return { pending, conflict, failed };
  }

  async listConflicts(): Promise<ConflictDetail[]> {
    const rows = await this.listOutboxByStatus(['CONFLICT']);
    const out: ConflictDetail[] = [];
    for (const r of rows) {
      let localPayload: Record<string, unknown> = {};
      let serverVersion = 0;
      let serverRecord: Record<string, unknown> = {};
      try {
        localPayload = JSON.parse(r.payloadJson) as Record<string, unknown>;
      } catch {
        localPayload = {};
      }
      if (r.lastError) {
        try {
          const parsed = JSON.parse(r.lastError) as {
            serverVersion?: number;
            serverRecord?: Record<string, unknown>;
          };
          serverVersion = parsed.serverVersion ?? 0;
          serverRecord = parsed.serverRecord ?? {};
        } catch {
          serverRecord = {};
        }
      }
      out.push({
        operationId: r.operationId,
        entityType: r.entityType,
        entityId: r.entityId,
        operation: r.operation,
        expectedVersion: r.expectedVersion,
        localPayload,
        serverVersion,
        serverRecord,
        detectedAt: r.updatedAt,
      });
    }
    return out;
  }

  async markOutboxSynced(operationId: string): Promise<void> {
    await this.db.execute(
      `UPDATE sync_outbox SET status = 'SYNCED', attempts = attempts + 1, last_error = NULL, updated_at = ? WHERE operation_id = ?`,
      [new Date().toISOString(), operationId],
    );
  }

  async markOutboxConflict(
    operationId: string,
    detail: { serverVersion: number; serverRecord: Record<string, unknown> },
  ): Promise<void> {
    await this.db.execute(
      `UPDATE sync_outbox SET status = 'CONFLICT', attempts = attempts + 1, last_error = ?, updated_at = ? WHERE operation_id = ?`,
      [JSON.stringify(detail), new Date().toISOString(), operationId],
    );
  }

  async markOutboxFailed(operationId: string, errorMessage: string): Promise<void> {
    await this.db.execute(
      `UPDATE sync_outbox SET status = 'FAILED', attempts = attempts + 1, last_error = ?, updated_at = ? WHERE operation_id = ?`,
      [errorMessage, new Date().toISOString(), operationId],
    );
  }

  async resolveConflictKeepServer(operationId: string): Promise<void> {
    const conflicts = await this.listConflicts();
    const conflict = conflicts.find((c) => c.operationId === operationId);
    if (!conflict) return;

    await this.db.transaction(async () => {
      if (Object.keys(conflict.serverRecord).length > 0) {
        await this.upsertRawSqliteRow(conflict.entityType, conflict.serverRecord);
      }
      await this.db.execute(
        `UPDATE sync_outbox SET status = 'SYNCED', last_error = NULL, updated_at = ? WHERE operation_id = ?`,
        [new Date().toISOString(), operationId],
      );
    });
  }

  async resolveConflictRetryLocal(operationId: string): Promise<void> {
    const conflicts = await this.listConflicts();
    const conflict = conflicts.find((c) => c.operationId === operationId);
    if (!conflict) return;

    await this.db.execute(
      `UPDATE sync_outbox SET status = 'PENDING', expected_version = ?, last_error = NULL, updated_at = ? WHERE operation_id = ?`,
      [conflict.serverVersion, new Date().toISOString(), operationId],
    );
  }

  private buildNormalizedSqliteRow(
    table: SyncEntityTable,
    payload: Record<string, unknown>,
  ): Record<string, unknown> {
    const now = new Date().toISOString();
    const sqliteRecord = entityToSqliteRecord(table, payload);
    if (sqliteRecord.created_at === null || sqliteRecord.created_at === undefined) {
      sqliteRecord.created_at = now;
    }
    if (sqliteRecord.updated_at === null || sqliteRecord.updated_at === undefined) {
      sqliteRecord.updated_at = now;
    }
    if (sqliteRecord.version === null || sqliteRecord.version === undefined) {
      sqliteRecord.version = 1;
    }
    return sqliteRecord;
  }

  private async upsertRawSqliteBatch(
    table: SyncEntityTable,
    rows: Record<string, unknown>[],
  ): Promise<void> {
    if (rows.length === 0) return;

    if (table === 'stock_movements') {
      for (const row of rows) {
        if (row.idempotency_key && row.id) {
          await this.db.execute(
            `DELETE FROM stock_movements WHERE idempotency_key = ? AND id <> ?`,
            [row.idempotency_key, row.id],
          );
        }
      }
    }

    // Group rows by identical column signature so multi-row VALUES bind cleanly
    const bySignature = new Map<string, Record<string, unknown>[]>();
    for (const row of rows) {
      const cols = Object.keys(row).sort();
      if (cols.length === 0 || !row.id) continue;
      const sig = cols.join(',');
      const bucket = bySignature.get(sig);
      if (bucket) {
        bucket.push(row);
      } else {
        bySignature.set(sig, [row]);
      }
    }

    for (const [sig, bucket] of bySignature.entries()) {
      const cols = sig.split(',');
      const maxRowsPerStmt = Math.max(1, Math.floor(800 / cols.length));
      const rowPlaceholder = `(${cols.map(() => '?').join(', ')})`;
      const updates = cols
        .filter((c) => c !== 'id')
        .map((c) => `${c} = excluded.${c}`)
        .join(', ');

      for (let i = 0; i < bucket.length; i += maxRowsPerStmt) {
        const chunk = bucket.slice(i, i + maxRowsPerStmt);
        const valuesPlaceholders = chunk.map(() => rowPlaceholder).join(', ');
        const params: unknown[] = [];
        for (const r of chunk) {
          for (const c of cols) {
            params.push(r[c]);
          }
        }
        const sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES ${valuesPlaceholders} ON CONFLICT(id) DO UPDATE SET ${updates}`;
        await this.db.execute(sql, params);
      }
    }
  }

  private async upsertRawSqliteRow(
    table: SyncEntityTable,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const sqliteRecord = this.buildNormalizedSqliteRow(table, payload);
    if (!sqliteRecord.id) return;
    await this.upsertRawSqliteBatch(table, [sqliteRecord]);
  }

  async applyRemoteChanges(changes: RemoteSyncChange[]): Promise<void> {
    if (changes.length === 0) return;
    await this.db.transaction(async () => {
      let pendingTable: SyncEntityTable | null = null;
      let pendingRows: Record<string, unknown>[] = [];

      const flushPending = async () => {
        if (pendingTable && pendingRows.length > 0) {
          await this.upsertRawSqliteBatch(pendingTable, pendingRows);
        }
        pendingTable = null;
        pendingRows = [];
      };

      for (const change of changes) {
        const table = change.entityType;
        if (!(table in TABLE_META)) continue;

        if (
          change.operation === SyncOperation.DELETE &&
          Object.keys(change.payload).length === 0
        ) {
          await flushPending();
          const deletedAt = new Date().toISOString();
          await this.db.execute(
            `UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE id = ?`,
            [deletedAt, deletedAt, change.entityId],
          );
          continue;
        }

        const deletedAt =
          change.operation === SyncOperation.DELETE
            ? ((change.payload.deletedAt as string | undefined) ??
              new Date().toISOString())
            : change.payload.deletedAt;

        const normalized = this.buildNormalizedSqliteRow(table, {
          ...change.payload,
          id: change.entityId,
          ...(change.operation === SyncOperation.DELETE ? { deletedAt } : {}),
        });

        if (pendingTable !== table) {
          await flushPending();
          pendingTable = table;
        }
        pendingRows.push(normalized);
      }

      await flushPending();
    });
  }

  async listEntities<T extends object>(
    table: SyncEntityTable,
    opts?: { includeDeleted?: boolean },
  ): Promise<T[]> {
    const whereClause = opts?.includeDeleted ? '' : 'WHERE deleted_at IS NULL';
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM ${table} ${whereClause} ORDER BY created_at DESC`,
    );
    return rows.map((r) => sqliteRowToEntity<T>(table, r));
  }

  async getEntityById<T extends object>(
    table: SyncEntityTable,
    id: string,
  ): Promise<T | null> {
    const rows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM ${table} WHERE id = ? LIMIT 1`,
      [id],
    );
    const first = rows[0];
    return first ? sqliteRowToEntity<T>(table, first) : null;
  }

  private async insertOutboxRow(params: {
    entityType: SyncEntityTable;
    entityId: string;
    operation: SyncOperation;
    expectedVersion: number | null;
    payload: Record<string, unknown>;
    nowIso: string;
  }): Promise<void> {
    await this.db.execute(
      `INSERT INTO sync_outbox (operation_id, entity_type, entity_id, operation, expected_version, payload_json, status, attempts, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING', 0, ?, ?)`,
      [
        generateUuidV7(),
        params.entityType,
        params.entityId,
        params.operation,
        params.expectedVersion,
        JSON.stringify(params.payload),
        params.nowIso,
        params.nowIso,
      ],
    );
  }

  async saveEntityLocalAndEnqueue<T extends object>(
    table: SyncEntityTable,
    entity: Partial<T> & { id?: string },
    isNew: boolean,
    expectedVersion?: number,
  ): Promise<T> {
    const syncState = await this.getSyncState();
    const now = new Date().toISOString();
    const existing =
      !isNew && entity.id ? await this.getEntityById<Record<string, unknown>>(table, entity.id) : null;
    const entityRec = entity as Record<string, unknown>;

    const id = entity.id ?? generateUuidV7();
    const baseVersion =
      expectedVersion ??
      (existing && typeof existing.version === 'number' ? existing.version : 1);

    const merged: Record<string, unknown> = {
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
      lastModifiedByDeviceId: syncState.deviceId,
    };

    const syncPayload = normalizePayloadForSync(table, merged);

    await this.db.transaction(async () => {
      await this.upsertRawSqliteRow(table, syncPayload);
      await this.insertOutboxRow({
        entityType: table,
        entityId: id,
        operation: SyncOperation.UPSERT,
        expectedVersion: isNew ? null : baseVersion,
        payload: syncPayload,
        nowIso: now,
      });
    });

    const saved = await this.getEntityById<T>(table, id);
    return (saved ?? (syncPayload as unknown as T));
  }

  async softDeleteEntityLocalAndEnqueue(
    table: SyncEntityTable,
    id: string,
    expectedVersion?: number,
  ): Promise<void> {
    const syncState = await this.getSyncState();
    const existing = await this.getEntityById<Record<string, unknown>>(table, id);
    if (!existing) return;

    const now = new Date().toISOString();
    const baseVersion =
      expectedVersion ??
      (typeof existing.version === 'number' ? existing.version : 1);

    await this.db.transaction(async () => {
      await this.db.execute(
        `UPDATE ${table} SET deleted_at = ?, updated_at = ?, version = ?, last_modified_by_device_id = ? WHERE id = ?`,
        [now, now, baseVersion + 1, syncState.deviceId, id],
      );
      await this.insertOutboxRow({
        entityType: table,
        entityId: id,
        operation: SyncOperation.DELETE,
        expectedVersion: baseVersion,
        payload: { deletedAt: now },
        nowIso: now,
      });
    });
  }

  async adjustStockOffline(input: StockDeltaInput): Promise<StockItemEntity> {
    const syncState = await this.getSyncState();
    const now = new Date().toISOString();
    const item = await this.getEntityById<StockItemEntity>(
      'stock_items',
      input.stockItemId,
    );
    if (!item) {
      throw new Error(`StockItem ${input.stockItemId} not found locally`);
    }

    const nextQty = Number((item.qtyOnHand + input.deltaQty).toFixed(3));
    const movementId = generateUuidV7();
    const idempotencyKey =
      input.idempotencyKey ?? `${syncState.deviceId}:adj:${movementId}`;

    const movement: StockMovementEntity = {
      id: movementId,
      stockItemId: item.id,
      branchId: input.branchId,
      productId: input.productId,
      deltaQty: input.deltaQty,
      balanceAfter: nextQty,
      reason: input.reason,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      notes: input.notes ?? null,
      performedByUserId: input.performedByUserId ?? null,
      idempotencyKey,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      lastModifiedByDeviceId: syncState.deviceId,
    };

    const deltaPayload = {
      stockItemId: item.id,
      branchId: input.branchId,
      productId: input.productId,
      deltaQty: input.deltaQty,
      reason: input.reason,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      notes: input.notes ?? null,
      idempotencyKey,
    };

    await this.db.transaction(async () => {
      await this.db.execute(
        `UPDATE stock_items SET qty_on_hand = ?, version = version + 1, updated_at = ?, last_modified_by_device_id = ? WHERE id = ?`,
        [nextQty, now, syncState.deviceId, item.id],
      );
      await this.upsertRawSqliteRow(
        'stock_movements',
        movement as unknown as Record<string, unknown>,
      );
      await this.insertOutboxRow({
        entityType: 'stock_items',
        entityId: item.id,
        operation: SyncOperation.STOCK_DELTA,
        expectedVersion: null,
        payload: deltaPayload,
        nowIso: now,
      });
    });

    const updated = await this.getEntityById<StockItemEntity>('stock_items', item.id);
    return updated!;
  }

  private async findStockItemForOrderLine(
    branchId: string,
    productId: string,
    attributeValueIds: string[],
    variantKey?: string,
  ): Promise<StockItemEntity | null> {
    const key =
      variantKey ??
      (attributeValueIds.length > 0
        ? [...attributeValueIds].sort().join('|')
        : 'BASE');

    const exact = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM stock_items WHERE branch_id = ? AND product_id = ? AND variant_key = ? AND deleted_at IS NULL LIMIT 1`,
      [branchId, productId, key],
    );
    if (exact[0]) {
      return sqliteRowToEntity<StockItemEntity>('stock_items', exact[0]);
    }

    const fallback = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM stock_items WHERE branch_id = ? AND product_id = ? AND deleted_at IS NULL ORDER BY CASE WHEN variant_key = 'BASE' THEN 0 ELSE 1 END LIMIT 1`,
      [branchId, productId],
    );
    return fallback[0]
      ? sqliteRowToEntity<StockItemEntity>('stock_items', fallback[0])
      : null;
  }

  async createOrderOffline(
    input: CreateOrderOfflineInput,
  ): Promise<{ order: OrderEntity; items: OrderItemEntity[] }> {
    const syncState = await this.getSyncState();
    const now = new Date().toISOString();
    const orderId = generateUuidV7();
    const clientTempCode = `OFF-${syncState.deviceId.slice(-4).toUpperCase()}-${orderId.slice(-8).toUpperCase()}`;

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
      lastModifiedByDeviceId: syncState.deviceId,
    };

    const builtItems: OrderItemEntity[] = input.items.map((item) => ({
      id: generateUuidV7(),
      orderId,
      productId: item.productId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
      attributeValueIds: item.attributeValueIds,
      productSnapshot: item.productSnapshot,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      lastModifiedByDeviceId: syncState.deviceId,
    }));

    const stockAdjustments: StockDeltaInput[] = [];
    if (
      input.documentType === OrderDocumentType.INVOICE &&
      input.branchId !== null
    ) {
      for (let idx = 0; idx < input.items.length; idx++) {
        const rawItem = input.items[idx]!;
        const builtItem = builtItems[idx]!;
        if (!rawItem.productId || rawItem.quantity === 0) continue;

        const stockItem = await this.findStockItemForOrderLine(
          input.branchId,
          rawItem.productId,
          rawItem.attributeValueIds,
          rawItem.variantKey,
        );
        if (stockItem) {
          stockAdjustments.push({
            stockItemId: stockItem.id,
            branchId: input.branchId,
            productId: rawItem.productId,
            deltaQty: -Math.abs(rawItem.quantity),
            reason: StockMovementReason.SALE_ORDER,
            referenceType: 'orders',
            referenceId: orderId,
            notes: `Offline sale ${clientTempCode}`,
            performedByUserId: input.createdByUserId ?? null,
            idempotencyKey: `${syncState.deviceId}:sale:${orderId}:${builtItem.id}`,
          });
        }
      }
    }

    await this.db.transaction(async () => {
      const normalizedOrder = normalizePayloadForSync(
        'orders',
        order as unknown as Record<string, unknown>,
      );
      await this.upsertRawSqliteRow('orders', normalizedOrder);
      await this.insertOutboxRow({
        entityType: 'orders',
        entityId: orderId,
        operation: SyncOperation.UPSERT,
        expectedVersion: null,
        payload: normalizedOrder,
        nowIso: now,
      });

      for (const item of builtItems) {
        const normalizedItem = normalizePayloadForSync(
          'order_items',
          item as unknown as Record<string, unknown>,
        );
        await this.upsertRawSqliteRow('order_items', normalizedItem);
        await this.insertOutboxRow({
          entityType: 'order_items',
          entityId: item.id,
          operation: SyncOperation.UPSERT,
          expectedVersion: null,
          payload: normalizedItem,
          nowIso: now,
        });
      }

      for (const adj of stockAdjustments) {
        await this.adjustStockOffline(adj);
      }
    });

    return { order, items: builtItems };
  }

  async convertEstimateToInvoiceOffline(
    orderId: string,
    actorUserId: string | null,
  ): Promise<OrderEntity> {
    const order = await this.getEntityById<OrderEntity>('orders', orderId);
    if (!order) {
      throw new Error(`Estimate ${orderId} not found`);
    }
    if (order.documentType !== OrderDocumentType.ESTIMATE) {
      return order;
    }

    const syncState = await this.getSyncState();
    const itemRows = await this.db.query<Record<string, unknown>>(
      `SELECT * FROM order_items WHERE order_id = ? AND deleted_at IS NULL`,
      [orderId],
    );
    const items = itemRows.map((r) =>
      sqliteRowToEntity<OrderItemEntity>('order_items', r),
    );

    const updatedOrder = await this.saveEntityLocalAndEnqueue<OrderEntity>(
      'orders',
      {
        id: order.id,
        documentType: OrderDocumentType.INVOICE,
        estimateStatus: EstimateStatus.CONVERTED,
        documentNumber: order.documentNumber.startsWith('EST-')
          ? order.documentNumber.replace(/^EST-/, 'OFF-')
          : order.documentNumber,
      },
      false,
      order.version,
    );

    if (order.branchId) {
      for (const item of items) {
        if (!item.productId || item.quantity === 0) continue;
        const stockItem = await this.findStockItemForOrderLine(
          order.branchId,
          item.productId,
          item.attributeValueIds,
        );
        if (stockItem) {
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
            idempotencyKey: `${syncState.deviceId}:convert:${order.id}:${item.id}`,
          });
        }
      }
    }

    return updatedOrder;
  }

  async applyOrderServerAssignment(
    orderId: string,
    documentNumber: string,
    serverVersion: number,
  ): Promise<void> {
    await this.db.execute(
      `UPDATE orders SET document_number = ?, version = ?, updated_at = ? WHERE id = ?`,
      [documentNumber, serverVersion, new Date().toISOString(), orderId],
    );
  }

  async enqueueDeferredJob(
    jobType: DeferredJobType,
    targetId: string,
    payload: Record<string, unknown>,
  ): Promise<DeferredJobRow> {
    const id = generateUuidV7();
    const now = new Date().toISOString();
    await this.db.execute(
      `INSERT INTO deferred_jobs (id, job_type, target_id, payload_json, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'PENDING', ?, ?)`,
      [id, jobType, targetId, JSON.stringify(payload), now, now],
    );
    return {
      id,
      jobType,
      targetId,
      payloadJson: JSON.stringify(payload),
      status: 'PENDING',
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };
  }

  async listDeferredJobs(
    status?: DeferredJobRow['status'],
  ): Promise<DeferredJobRow[]> {
    const rows = status
      ? await this.db.query<Record<string, unknown>>(
          `SELECT * FROM deferred_jobs WHERE status = ? ORDER BY created_at ASC`,
          [status],
        )
      : await this.db.query<Record<string, unknown>>(
          `SELECT * FROM deferred_jobs ORDER BY created_at DESC LIMIT 100`,
        );

    return rows.map((r) => ({
      id: String(r.id),
      jobType: r.job_type as DeferredJobType,
      targetId: String(r.target_id),
      payloadJson: String(r.payload_json),
      status: r.status as DeferredJobRow['status'],
      lastError: (r.last_error as string | null) ?? null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  async markDeferredJobStatus(
    id: string,
    status: DeferredJobRow['status'],
    lastError: string | null = null,
  ): Promise<void> {
    await this.db.execute(
      `UPDATE deferred_jobs SET status = ?, last_error = ?, updated_at = ? WHERE id = ?`,
      [status, lastError, new Date().toISOString(), id],
    );
  }
}
