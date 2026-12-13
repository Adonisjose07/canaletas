import type {
  DumpsterServiceEntity,
  OrderEntity,
  OrderItemEntity,
} from '../db/types.js';

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function money(val: number | null | undefined): string {
  return `$${Number(val ?? 0).toFixed(2)}`;
}

export function buildOrderPrintHtml(
  order: OrderEntity,
  items: OrderItemEntity[],
): string {
  const title =
    order.documentType === 'ESTIMATE' ? 'ESTIMATE / PRESUPUESTO' : 'INVOICE / FACTURA';
  const rowsHtml = items
    .map((item) => {
      const snap = item.productSnapshot ?? {};
      const name = typeof snap.name === 'string' ? snap.name : 'Producto';
      const attrs = Array.isArray(snap.attributes)
        ? snap.attributes.join(', ')
        : '';
      return `<tr>
        <td>${esc(item.quantity)}</td>
        <td>${esc(name)}${attrs ? ` <small>(${esc(attrs)})</small>` : ''}</td>
        <td class="num">${money(item.unitPrice)}</td>
        <td class="num">${money(item.lineTotal)}</td>
      </tr>`;
    })
    .join('');

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(order.documentNumber)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #111827; padding: 28px; max-width: 820px; margin: 0 auto; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #1e3a8a; padding-bottom: 14px; margin-bottom: 18px; }
    h1 { margin: 0; font-size: 22px; color: #1e3a8a; }
    .meta { text-align: right; font-size: 13px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 18px; font-size: 13px; }
    .box { border: 1px solid #d1d5db; border-radius: 6px; padding: 10px 12px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 13px; }
    th, td { border-bottom: 1px solid #e5e7eb; padding: 8px; text-align: left; }
    th { background: #f3f4f6; }
    .num { text-align: right; }
    .totals { width: 300px; margin-left: auto; font-size: 13px; }
    .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
    .totals .grand { font-weight: bold; font-size: 16px; border-top: 2px solid #111827; padding-top: 8px; margin-top: 4px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>RainGutters Admin</h1>
      <div>${esc(title)}</div>
    </div>
    <div class="meta">
      <div><strong>Documento:</strong> ${esc(order.documentNumber)}</div>
      <div><strong>Fecha:</strong> ${esc(order.createdAt.slice(0, 10))}</div>
      <div><strong>Estado Pago:</strong> ${esc(order.paymentStatus)}</div>
    </div>
  </div>
  <div class="grid">
    <div class="box">
      <strong>Facturación / Billing</strong><br/>
      ${esc(order.billingFirstName)} ${esc(order.billingLastName)}<br/>
      ${esc(order.billingAddress)} ${esc(order.billingAddress2 ?? '')}<br/>
      ${esc(order.billingPostcode)} | ${esc(order.billingPhone)}<br/>
      ${esc(order.billingEmail ?? '')}
    </div>
    <div class="box">
      <strong>Notas / Entrega</strong><br/>
      ${order.pickupOnStore ? 'Retiro en tienda (Pickup)<br/>' : 'Envío / Delivery<br/>'}
      ${esc(order.checkoutNotes ?? 'Sin notas adicionales')}
    </div>
  </div>
  <table>
    <thead>
      <tr><th>Cant.</th><th>Descripción</th><th class="num">P. Unit.</th><th class="num">Total</th></tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="totals">
    <div><span>Subtotal</span><span>${money(order.subtotal)}</span></div>
    <div><span>Tax</span><span>${money(order.taxAmount)}</span></div>
    <div><span>Delivery</span><span>${money(order.deliveryFee)}</span></div>
    <div><span>Card Fee</span><span>${money(order.paymentFee)}</span></div>
    <div class="grand"><span>Grand Total</span><span>${money(order.grandTotal)}</span></div>
  </div>
</body>
</html>`;
}

export function buildDumpsterReceiptHtml(d: DumpsterServiceEntity): string {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Dumpster Receipt ${esc(d.id.slice(0, 8))}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #111827; padding: 28px; max-width: 700px; margin: 0 auto; }
    h1 { color: #1e3a8a; border-bottom: 2px solid #1e3a8a; padding-bottom: 8px; }
    .row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #e5e7eb; font-size: 14px; }
    .total { font-size: 18px; font-weight: bold; margin-top: 12px; }
  </style>
</head>
<body>
  <h1>RainGutters — Dumpster Service Receipt</h1>
  <div class="row"><span>Cuenta / Contacto</span><span>${esc(d.accountName ?? '')} (${esc(d.contactName ?? '')})</span></div>
  <div class="row"><span>Dirección</span><span>${esc(d.address)}</span></div>
  <div class="row"><span>Fecha Servicio</span><span>${esc(d.serviceDate ?? 'N/A')}</span></div>
  <div class="row"><span>Teléfono / Email</span><span>${esc(d.phone ?? '')} / ${esc(d.email ?? '')}</span></div>
  <div class="row"><span>Trailer Service Base</span><span>${money(d.trailerServicePrice)}</span></div>
  <div class="row"><span>Toneladas Incluidas / Totales</span><span>${esc(d.baseTonsIncluded ?? 0)} / ${esc(d.totalTons ?? 0)}</span></div>
  <div class="row"><span>Toneladas Extra x Tarifa</span><span>${esc(d.extraTons ?? 0)} x ${money(d.extraTonRate)}</span></div>
  <div class="row"><span>Fee 3% incluido</span><span>${d.hasFeeIncluded ? 'Sí' : 'No'}</span></div>
  <div class="row"><span>Estado de Pago</span><span>${esc(d.paymentStatus)}</span></div>
  <div class="row total"><span>Total a Pagar</span><span>${money(d.totalAmount)}</span></div>
</body>
</html>`;
}

export function printHtmlDocument(html: string): void {
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) {
    window.print();
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 250);
}
