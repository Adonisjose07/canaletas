import React, { useMemo } from 'react';
import { OrderDocumentType } from '@raingutters/shared';
import { useApp } from '../context/AppContext.js';
import type { OrderEntity } from '../services/db/types.js';
import {
  buildExcelLinesFromOrderItems,
  generateOrderExcelBuffer,
  loadTemplateBytes,
  saveBytesAsFile,
} from '../services/export/excelExporter.js';
import {
  buildOrderPrintHtml,
  printHtmlDocument,
} from '../services/export/pdfPrinter.js';

export const EstimatesPage: React.FC = () => {
  const {
    repo,
    data,
    currentUserId,
    refreshLocalData,
    setBannerMessage,
    setActiveNav,
  } = useApp();

  const estimates = useMemo(
    () =>
      data.orders.filter(
        (o) =>
          o.documentType === OrderDocumentType.ESTIMATE ||
          o.estimateStatus === 'CONVERTED',
      ),
    [data.orders],
  );

  const handleConvert = async (order: OrderEntity) => {
    await repo.convertEstimateToInvoiceOffline(order.id, currentUserId);
    await refreshLocalData();
    setBannerMessage(
      `Estimado ${order.documentNumber} convertido a Factura y stock descontado en SQLite.`,
    );
  };

  const handleExcel = async (order: OrderEntity) => {
    const items = data.orderItems.filter((i) => i.orderId === order.id);
    const tpl = await loadTemplateBytes('ESTIMATE');
    const lines = buildExcelLinesFromOrderItems(
      items,
      data.products,
      data.attributeValues,
    );
    const bytes = await generateOrderExcelBuffer({
      templateBuffer: tpl,
      order,
      lines,
    });
    await saveBytesAsFile(bytes, `${order.documentNumber}.xlsx`);
  };

  return (
    <div>
      <div className="page-header">
        <h1>Estimados (Estimates)</h1>
        <button className="btn btn-primary" onClick={() => setActiveNav('pos')}>
          + Crear Estimado en POS
        </button>
      </div>

      <div className="card table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Código</th>
              <th>Fecha</th>
              <th>Cliente</th>
              <th>Estado</th>
              <th>Total</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {estimates.map((est) => {
              const items = data.orderItems.filter((i) => i.orderId === est.id);
              const isEstimate = est.documentType === OrderDocumentType.ESTIMATE;
              return (
                <tr key={est.id}>
                  <td>
                    <strong>{est.documentNumber}</strong>
                  </td>
                  <td>{est.createdAt.slice(0, 10)}</td>
                  <td>
                    {est.billingFirstName} {est.billingLastName}
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        est.estimateStatus === 'CONVERTED'
                          ? 'badge-green'
                          : 'badge-blue'
                      }`}
                    >
                      {est.estimateStatus ?? 'DRAFT'}
                    </span>
                  </td>
                  <td>${Number(est.grandTotal ?? est.subtotal).toFixed(2)}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        className="btn btn-sm"
                        onClick={() => void handleExcel(est)}
                      >
                        Excel Estimate
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() =>
                          printHtmlDocument(buildOrderPrintHtml(est, items))
                        }
                      >
                        PDF
                      </button>
                      {isEstimate && (
                        <button
                          className="btn btn-success btn-sm"
                          onClick={() => void handleConvert(est)}
                        >
                          Convertir a Factura
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
