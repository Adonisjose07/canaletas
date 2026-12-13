import React from 'react';
import { OrderDocumentType } from '@raingutters/shared';
import { useApp } from '../context/AppContext.js';

export const DashboardPage: React.FC = () => {
  const {
    data,
    syncState,
    outboxCounts,
    outboxRows,
    deferredJobs,
    setActiveNav,
    setConflictDrawerOpen,
  } = useApp();

  const invoices = data.orders.filter(
    (o) => o.documentType === OrderDocumentType.INVOICE,
  );
  const openEstimates = data.orders.filter(
    (o) =>
      o.documentType === OrderDocumentType.ESTIMATE &&
      o.estimateStatus !== 'CONVERTED',
  );
  const pendingDeliveries = data.deliveries.filter(
    (d) => d.status !== 'FINISHED',
  );
  const negativeStock = data.stockItems.filter((s) => s.qtyOnHand < 0);
  const dumpsterTotal = data.dumpsterServices.reduce(
    (sum, d) => sum + Number(d.totalAmount ?? d.trailerServicePrice ?? 0),
    0,
  );
  const invoiceRevenue = invoices.reduce(
    (sum, o) => sum + Number(o.grandTotal ?? o.subtotal ?? 0),
    0,
  );

  return (
    <div>
      <div className="page-header">
        <h1>Panel de Control Local (SQLite)</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className="btn btn-primary"
            onClick={() => setActiveNav('pos')}
          >
            + Nueva Factura POS
          </button>
          <button className="btn" onClick={() => setActiveNav('inventory')}>
            Ver Inventario
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Facturas Locales</div>
          <div className="kpi-value">{invoices.length}</div>
          <div style={{ fontSize: 12, color: '#16a34a' }}>
            Total: ${invoiceRevenue.toFixed(2)}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Estimados Abiertos</div>
          <div className="kpi-value">{openEstimates.length}</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>
            Listos para convertir
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Entregas Pendientes</div>
          <div className="kpi-value">{pendingDeliveries.length}</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>
            Estándar + Dumpster Weight
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Servicios Dumpsters</div>
          <div className="kpi-value">{data.dumpsterServices.length}</div>
          <div style={{ fontSize: 12, color: '#1e40af' }}>
            ${dumpsterTotal.toFixed(2)} acumulado
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Alertas Stock Negativo</div>
          <div
            className="kpi-value"
            style={{ color: negativeStock.length > 0 ? '#dc2626' : '#16a34a' }}
          >
            {negativeStock.length}
          </div>
          <div style={{ fontSize: 12, color: '#64748b' }}>
            Sucursales activas: {data.branches.length}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="page-header" style={{ marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Estado de Sincronización Offline</h2>
          {outboxCounts.conflict > 0 && (
            <button
              className="btn btn-sm"
              onClick={() => setConflictDrawerOpen(true)}
            >
              Resolver {outboxCounts.conflict} conflicto(s)
            </button>
          )}
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
          <div>
            <strong>Device ID:</strong>{' '}
            <code>{syncState?.deviceId.slice(0, 12) ?? 'N/A'}...</code>
          </div>
          <div>
            <strong>Último seq Cloud:</strong> #{syncState?.lastSeq ?? 0}
          </div>
          <div>
            <strong>Outbox Pendiente:</strong> {outboxCounts.pending}
          </div>
          <div>
            <strong>Conflictos:</strong> {outboxCounts.conflict}
          </div>
          <div>
            <strong>Errores:</strong> {outboxCounts.failed}
          </div>
          <div>
            <strong>Tareas Diferidas Online:</strong>{' '}
            {deferredJobs.filter((j) => j.status === 'PENDING').length}
          </div>
        </div>

        {outboxRows.length > 0 && (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Entidad</th>
                  <th>Operación</th>
                  <th>Estado</th>
                  <th>Intentos</th>
                  <th>Actualizado</th>
                </tr>
              </thead>
              <tbody>
                {outboxRows.slice(0, 8).map((row) => (
                  <tr key={row.operationId}>
                    <td>
                      <code>{row.entityType}</code> ({row.entityId.slice(0, 8)})
                    </td>
                    <td>{row.operation}</td>
                    <td>
                      <span
                        className={`badge ${
                          row.status === 'SYNCED'
                            ? 'badge-green'
                            : row.status === 'CONFLICT'
                              ? 'badge-amber'
                              : row.status === 'FAILED'
                                ? 'badge-red'
                                : 'badge-blue'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td>{row.attempts}</td>
                    <td>{row.updatedAt.slice(0, 19).replace('T', ' ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
