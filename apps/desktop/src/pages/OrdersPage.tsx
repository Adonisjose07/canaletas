import React, { useMemo, useState } from 'react';
import {
  OrderDocumentType,
  OrderPaymentStatus,
  StockMovementReason,
  TaxCalcType,
  calculateOrderTotals,
  roundMoney,
} from '@raingutters/shared';
import { useApp } from '../context/AppContext.js';
import type { OrderEntity, OrderItemEntity } from '../services/db/types.js';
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

export const OrdersPage: React.FC = () => {
  const {
    repo,
    data,
    isOnline,
    currentUserId,
    refreshLocalData,
    setBannerMessage,
  } = useApp();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [editingOrder, setEditingOrder] = useState<OrderEntity | null>(null);
  const [editQuantities, setEditQuantities] = useState<Record<string, number>>({});

  const invoices = useMemo(
    () =>
      data.orders.filter((o) => {
        if (o.documentType !== OrderDocumentType.INVOICE) return false;
        if (statusFilter !== 'ALL' && o.paymentStatus !== statusFilter)
          return false;
        if (!query.trim()) return true;
        const q = query.trim().toLowerCase();
        return (
          o.documentNumber.toLowerCase().includes(q) ||
          `${o.billingFirstName} ${o.billingLastName}`.toLowerCase().includes(q) ||
          o.billingPhone.toLowerCase().includes(q)
        );
      }),
    [data.orders, query, statusFilter],
  );

  const openQuickEdit = (order: OrderEntity) => {
    const items = data.orderItems.filter((i) => i.orderId === order.id);
    const map: Record<string, number> = {};
    for (const item of items) {
      map[item.id] = item.quantity;
    }
    setEditQuantities(map);
    setEditingOrder(order);
  };

  const handleSaveQuickEdit = async () => {
    if (!editingOrder) return;
    const items = data.orderItems.filter((i) => i.orderId === editingOrder.id);
    let newSubtotal = 0;

    for (const item of items) {
      const nextQty = Number(editQuantities[item.id] ?? item.quantity);
      const oldQty = Number(item.quantity);
      const unitPrice = Number(item.unitPrice ?? 0);
      const lineTotal = roundMoney(nextQty * unitPrice);
      newSubtotal += lineTotal;

      if (nextQty !== oldQty) {
        await repo.saveEntityLocalAndEnqueue<OrderItemEntity>(
          'order_items',
          { id: item.id, quantity: nextQty, lineTotal },
          false,
          item.version,
        );

        const diff = oldQty - nextQty; // positive restores stock, negative consumes more
        if (editingOrder.branchId && item.productId && diff !== 0) {
          const stock = data.stockItems.find(
            (s) =>
              s.branchId === editingOrder.branchId &&
              s.productId === item.productId,
          );
          if (stock) {
            await repo.adjustStockOffline({
              stockItemId: stock.id,
              branchId: editingOrder.branchId,
              productId: item.productId,
              deltaQty: diff,
              reason: StockMovementReason.ORDER_EDIT,
              referenceType: 'orders',
              referenceId: editingOrder.id,
              notes: `Quick Edit ${editingOrder.documentNumber}`,
              performedByUserId: currentUserId,
            });
          }
        }
      }
    }

    const totals = calculateOrderTotals({
      subtotal: roundMoney(newSubtotal),
      taxType: (editingOrder.taxCalcType as TaxCalcType) ?? TaxCalcType.PERCENTAGE,
      taxValue: Number(editingOrder.taxRate ?? 0),
      deliveryFee: Number(editingOrder.deliveryFee ?? 0),
      explicitPaymentFee: Number(editingOrder.paymentFee ?? 0),
    });

    await repo.saveEntityLocalAndEnqueue<OrderEntity>(
      'orders',
      {
        id: editingOrder.id,
        subtotal: totals.subtotal,
        taxAmount: totals.taxAmount,
        grandTotal: totals.grandTotal,
      },
      false,
      editingOrder.version,
    );

    setEditingOrder(null);
    await refreshLocalData();
    setBannerMessage(`Cantidades actualizadas en ${editingOrder.documentNumber}.`);
  };

  const handleMarkPaid = async (order: OrderEntity) => {
    await repo.saveEntityLocalAndEnqueue<OrderEntity>(
      'orders',
      { id: order.id, paymentStatus: OrderPaymentStatus.PAID },
      false,
      order.version,
    );
    await refreshLocalData();
    setBannerMessage(`Factura ${order.documentNumber} marcada como PAID.`);
  };

  const handleExportExcel = async (order: OrderEntity) => {
    const items = data.orderItems.filter((i) => i.orderId === order.id);
    const tpl = await loadTemplateBytes(order.documentType);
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

  const handleQueueEmail = async (order: OrderEntity) => {
    await repo.enqueueDeferredJob('SEND_INVOICE_EMAIL', order.id, {
      documentNumber: order.documentNumber,
      to: order.billingEmail,
    });
    await refreshLocalData();
    setBannerMessage(
      isOnline
        ? `Correo encolado para ${order.documentNumber} (se ejecutará en la próxima sincronización).`
        : `Sin conexión: correo para ${order.documentNumber} encolado como tarea diferida.`,
    );
  };

  return (
    <div>
      <div className="page-header">
        <h1>Facturas (Orders)</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            placeholder="Buscar número, cliente o teléfono..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">Todos los estados</option>
            <option value={OrderPaymentStatus.PAID}>PAID</option>
            <option value={OrderPaymentStatus.UNPAID}>UNPAID</option>
            <option value={OrderPaymentStatus.PARTIAL}>PARTIAL</option>
            <option value={OrderPaymentStatus.CANCELLED}>CANCELLED</option>
          </select>
        </div>
      </div>

      <div className="card table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Documento</th>
              <th>Fecha</th>
              <th>Cliente</th>
              <th>Estado</th>
              <th>Total</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((order) => {
              const items = data.orderItems.filter((i) => i.orderId === order.id);
              const isPaid = order.paymentStatus === OrderPaymentStatus.PAID;
              return (
                <tr key={order.id}>
                  <td>
                    <strong>{order.documentNumber}</strong>
                    {order.isPreferredSale && (
                      <span className="badge badge-blue" style={{ marginLeft: 6 }}>
                        Preferred
                      </span>
                    )}
                  </td>
                  <td>{order.createdAt.slice(0, 10)}</td>
                  <td>
                    {order.billingFirstName} {order.billingLastName}
                    <div style={{ fontSize: 11, color: '#64748b' }}>
                      {order.billingPhone}
                    </div>
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        isPaid ? 'badge-green' : 'badge-amber'
                      }`}
                    >
                      {order.paymentStatus}
                    </span>
                  </td>
                  <td>
                    <strong>${Number(order.grandTotal ?? order.subtotal).toFixed(2)}</strong>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        className="btn btn-sm"
                        onClick={() => void handleExportExcel(order)}
                      >
                        Excel
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() =>
                          printHtmlDocument(buildOrderPrintHtml(order, items))
                        }
                      >
                        PDF
                      </button>
                      {!isPaid && (
                        <>
                          <button
                            className="btn btn-sm"
                            onClick={() => openQuickEdit(order)}
                          >
                            Quick Edit
                          </button>
                          <button
                            className="btn btn-success btn-sm"
                            onClick={() => void handleMarkPaid(order)}
                          >
                            Marcar PAID
                          </button>
                        </>
                      )}
                      {order.billingEmail && (
                        <button
                          className="btn btn-sm"
                          onClick={() => void handleQueueEmail(order)}
                        >
                          Enviar Email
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

      {editingOrder && (
        <div className="modal-backdrop">
          <div className="modal-panel">
            <h2 style={{ marginTop: 0 }}>
              Quick Edit Cantidades — {editingOrder.documentNumber}
            </h2>
            <table className="data-table" style={{ marginBottom: 16 }}>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>P. Unit</th>
                  <th>Cantidad</th>
                </tr>
              </thead>
              <tbody>
                {data.orderItems
                  .filter((i) => i.orderId === editingOrder.id)
                  .map((item) => (
                    <tr key={item.id}>
                      <td>
                        {String(item.productSnapshot?.name ?? item.productId ?? 'Item')}
                      </td>
                      <td>${Number(item.unitPrice ?? 0).toFixed(2)}</td>
                      <td>
                        <input
                          type="number"
                          step="0.1"
                          value={editQuantities[item.id] ?? item.quantity}
                          onChange={(e) =>
                            setEditQuantities((prev) => ({
                              ...prev,
                              [item.id]: Number(e.target.value),
                            }))
                          }
                        />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn" onClick={() => setEditingOrder(null)}>
                Cancelar
              </button>
              <button
                className="btn btn-primary"
                onClick={() => void handleSaveQuickEdit()}
              >
                Guardar y ajustar Stock (ORDER_EDIT)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
