import type { TransformedDataset } from '../transformers/types.js';
import type { DestinationVerification } from '../loaders/sqliteLoader.js';

export interface TableReconciliationRow {
  entity: string;
  legacySource: string;
  sourceCount: number;
  transformedCount: number;
  destinationCount: number | null;
  deltaSourceToTransformed: number;
  status: 'EXACT' | 'EXPLAINED' | 'MISMATCH';
  note?: string;
}

export interface FinancialReconciliationRow {
  metric: string;
  sourceUsd: string;
  destinationUsd: string | null;
  diffCents: number | null;
  status: 'EXACT' | 'MISMATCH' | 'DRY_RUN';
}

export interface ReconciliationReport {
  generatedAt: string;
  mode: 'dry-run' | 'sqlite' | 'postgres';
  foreignKeyViolations: number | null;
  tableReconciliation: TableReconciliationRow[];
  excludedLegacyTables: Record<string, number>;
  financialReconciliation: FinancialReconciliationRow[];
  anomalies: TransformedDataset['anomalies'];
  warnings: TransformedDataset['warnings'];
  passed: boolean;
}

function formatCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${(abs / 100).toFixed(2)}`;
}

export function buildReconciliationReport(
  dataset: TransformedDataset,
  mode: 'dry-run' | 'sqlite' | 'postgres',
  dest: DestinationVerification | null,
): ReconciliationReport {
  const src = dataset.sourceCounts;
  const an = dataset.anomalies;

  const mappings: Array<{
    entity: string;
    legacySource: string;
    sourceCount: number;
    transformedCount: number;
    explainedDelta: number;
    note?: string;
  }> = [
    {
      entity: 'branches',
      legacySource: 'inventory',
      sourceCount: src.inventory ?? 0,
      transformedCount: dataset.branches.length,
      explainedDelta: 0,
    },
    {
      entity: 'app_settings',
      legacySource: 'config',
      sourceCount: src.config ?? 0,
      transformedCount: dataset.appSettings.length,
      explainedDelta: 0,
      note: 'Secrets stripped from app_settings',
    },
    {
      entity: 'categories',
      legacySource: 'product_categories',
      sourceCount: src.product_categories ?? 0,
      transformedCount: dataset.categories.length,
      explainedDelta: 0,
    },
    {
      entity: 'products',
      legacySource: 'products',
      sourceCount: src.products ?? 0,
      transformedCount: dataset.products.length,
      explainedDelta: 0,
    },
    {
      entity: 'attributes',
      legacySource: 'attributes',
      sourceCount: src.attributes ?? 0,
      transformedCount: dataset.attributes.length,
      explainedDelta: 0,
    },
    {
      entity: 'attribute_values',
      legacySource: 'attribute_values',
      sourceCount: src.attribute_values ?? 0,
      transformedCount: dataset.attributeValues.length,
      explainedDelta: 0,
    },
    {
      entity: 'product_attribute_values',
      legacySource: 'attribute_product',
      sourceCount: src.attribute_product ?? 0,
      transformedCount: dataset.productAttributeValues.length,
      explainedDelta: -an.deduplicatedProductAttrValues,
      note:
        an.deduplicatedProductAttrValues > 0
          ? `${an.deduplicatedProductAttrValues} duplicate pairs deduplicated`
          : undefined,
    },
    {
      entity: 'users',
      legacySource: 'users (+credentials)',
      sourceCount: src.users ?? 0,
      transformedCount: dataset.users.length,
      explainedDelta: 0,
      note:
        an.spamUsersQuarantined > 0
          ? `${an.spamUsersQuarantined} suspected spam users marked QUARANTINED (0 rows dropped)`
          : undefined,
    },
    {
      entity: 'product_media',
      legacySource: 'product_media + attribute_image',
      sourceCount: (src.product_media ?? 0) + (src.attribute_image ?? 0),
      transformedCount: dataset.productMedia.length,
      explainedDelta: 0,
      note:
        an.orphanedMediaAttributes > 0 || an.orphanedMediaProducts > 0
          ? `${an.orphanedMediaProducts} orphaned products, ${an.orphanedMediaAttributes} orphaned attributes preserved with nullable FKs`
          : undefined,
    },
    {
      entity: 'stock_items',
      legacySource: 'product_quantities + product_quantity',
      sourceCount: (src.product_quantities ?? 0) + (src.product_quantity ?? 0),
      transformedCount: dataset.stockItems.length,
      explainedDelta: -(an.skippedStockMissingFk + an.deduplicatedStockKeys),
      note:
        an.skippedStockMissingFk + an.deduplicatedStockKeys > 0
          ? `skippedMissingFk=${an.skippedStockMissingFk}, deduplicatedKeys=${an.deduplicatedStockKeys}`
          : undefined,
    },
    {
      entity: 'stock_movements',
      legacySource: 'derived (INITIAL_IMPORT)',
      sourceCount: dataset.stockItems.length,
      transformedCount: dataset.stockMovements.length,
      explainedDelta: 0,
    },
    {
      entity: 'orders',
      legacySource: 'orders',
      sourceCount: src.orders ?? 0,
      transformedCount: dataset.orders.length,
      explainedDelta: 0,
    },
    {
      entity: 'order_items',
      legacySource: 'order_items',
      sourceCount: src.order_items ?? 0,
      transformedCount: dataset.orderItems.length,
      explainedDelta: -an.skippedOrderItemsMissingOrder,
      note:
        an.skippedOrderItemsMissingOrder > 0
          ? `${an.skippedOrderItemsMissingOrder} items referenced deleted orders`
          : undefined,
    },
    {
      entity: 'deliveries',
      legacySource: 'delivers + deliversweight',
      sourceCount: (src.delivers ?? 0) + (src.deliversweight ?? 0),
      transformedCount: dataset.deliveries.length,
      explainedDelta: 0,
      note:
        an.orphanedDeliveryOrders > 0
          ? `${an.orphanedDeliveryOrders} deliveries reference deleted order_id (<64), preserved in legacy_order_id`
          : undefined,
    },
    {
      entity: 'dumpster_services',
      legacySource: 'dumpster_services',
      sourceCount: src.dumpster_services ?? 0,
      transformedCount: dataset.dumpsterServices.length,
      explainedDelta: 0,
    },
    {
      entity: 'appointments',
      legacySource: 'appointments',
      sourceCount: src.appointments ?? 0,
      transformedCount: dataset.appointments.length,
      explainedDelta: 0,
    },
    {
      entity: 'worker_locations',
      legacySource: 'localization',
      sourceCount: src.localization ?? 0,
      transformedCount: dataset.workerLocations.length,
      explainedDelta: 0,
    },
  ];

  let allPassed = true;

  const tableReconciliation: TableReconciliationRow[] = mappings.map((m) => {
    const destCount = dest ? (dest.counts[m.entity] ?? 0) : null;
    const delta = m.transformedCount - m.sourceCount;
    const destMatchesTransformed =
      destCount === null || destCount === m.transformedCount;

    let status: 'EXACT' | 'EXPLAINED' | 'MISMATCH' = 'EXACT';
    if (!destMatchesTransformed || delta !== m.explainedDelta) {
      status = 'MISMATCH';
      allPassed = false;
    } else if (delta !== 0) {
      status = 'EXPLAINED';
    }

    return {
      entity: m.entity,
      legacySource: m.legacySource,
      sourceCount: m.sourceCount,
      transformedCount: m.transformedCount,
      destinationCount: destCount,
      deltaSourceToTransformed: delta,
      status,
      note: m.note,
    };
  });

  const sf = dataset.sourceFinancials;
  const df = dest?.financialCents ?? null;

  const finMetrics: Array<{
    metric: string;
    srcCents: number;
    destCents: number | null;
  }> = [
    {
      metric: 'orders.subtotal',
      srcCents: sf.ordersSubtotalCents,
      destCents: df ? df.ordersSubtotalCents : null,
    },
    {
      metric: 'orders.grand_total',
      srcCents: sf.ordersGrandTotalCents,
      destCents: df ? df.ordersGrandTotalCents : null,
    },
    {
      metric: 'orders.tax',
      srcCents: sf.ordersTaxCents,
      destCents: df ? df.ordersTaxCents : null,
    },
    {
      metric: 'orders.delivery',
      srcCents: sf.ordersDeliveryCents,
      destCents: df ? df.ordersDeliveryCents : null,
    },
    {
      metric: 'dumpster_services.total_amount',
      srcCents: sf.dumpsterTotalAmountCents,
      destCents: df ? df.dumpsterTotalAmountCents : null,
    },
  ];

  const financialReconciliation: FinancialReconciliationRow[] = finMetrics.map(
    (fm) => {
      if (fm.destCents === null) {
        return {
          metric: fm.metric,
          sourceUsd: formatCents(fm.srcCents),
          destinationUsd: null,
          diffCents: null,
          status: 'DRY_RUN',
        };
      }
      const diffCents = fm.destCents - fm.srcCents;
      if (diffCents !== 0) allPassed = false;
      return {
        metric: fm.metric,
        sourceUsd: formatCents(fm.srcCents),
        destinationUsd: formatCents(fm.destCents),
        diffCents,
        status: diffCents === 0 ? 'EXACT' : 'MISMATCH',
      };
    },
  );

  if (dest && dest.foreignKeyViolations > 0) {
    allPassed = false;
  }

  return {
    generatedAt: new Date().toISOString(),
    mode,
    foreignKeyViolations: dest ? dest.foreignKeyViolations : null,
    tableReconciliation,
    excludedLegacyTables: dataset.excludedLegacyTables,
    financialReconciliation,
    anomalies: dataset.anomalies,
    warnings: dataset.warnings,
    passed: allPassed,
  };
}
