import React, { useMemo, useState } from 'react';
import {
  OrderDocumentType,
  OrderPaymentStatus,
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

interface CartLine {
  key: string;
  productId: string;
  productName: string;
  isGutterFeet: boolean;
  isDecimal: boolean;
  quantity: number;
  unitPrice: number;
  attributeValueIds: string[];
  attributeNames: string[];
  isOversize: boolean;
}

export const PosInvoicePage: React.FC = () => {
  const {
    repo,
    data,
    activeBranchId,
    currentUserId,
    refreshLocalData,
    setBannerMessage,
  } = useApp();

  const [documentType, setDocumentType] = useState<OrderDocumentType>(
    OrderDocumentType.INVOICE,
  );
  const [branchId, setBranchId] = useState(activeBranchId);
  const [customerId, setCustomerId] = useState<string>('');
  const [isPreferredSale, setIsPreferredSale] = useState(false);
  const [billingFirstName, setBillingFirstName] = useState('');
  const [billingLastName, setBillingLastName] = useState('');
  const [billingPhone, setBillingPhone] = useState('');
  const [billingEmail, setBillingEmail] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [billingPostcode, setBillingPostcode] = useState('');
  const [pickupOnStore, setPickupOnStore] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<OrderPaymentStatus>(
    OrderPaymentStatus.UNPAID,
  );
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [includeCardFee, setIncludeCardFee] = useState(false);
  const [checkoutNotes, setCheckoutNotes] = useState('');

  const [search, setSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<string>(
    data.products[0]?.id ?? '',
  );
  const [selectedAttrIds, setSelectedAttrIds] = useState<string[]>([]);
  const [lineQty, setLineQty] = useState<number>(1);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [saving, setSaving] = useState(false);
  const [lastCreated, setLastCreated] = useState<{
    order: OrderEntity;
    items: OrderItemEntity[];
  } | null>(null);

  const visibleCustomers = useMemo(
    () =>
      data.users.filter(
        (u) => u.accountStatus !== 'QUARANTINED' && u.role === 'CUSTOMER',
      ),
    [data.users],
  );

  const activeProducts = useMemo(
    () =>
      data.products.filter(
        (p) =>
          p.isActive &&
          (!search.trim() ||
            p.name.toLowerCase().includes(search.trim().toLowerCase()) ||
            (p.sku ?? '').toLowerCase().includes(search.trim().toLowerCase())),
      ),
    [data.products, search],
  );

  const selectedProduct = useMemo(
    () => data.products.find((p) => p.id === selectedProductId) ?? activeProducts[0],
    [data.products, activeProducts, selectedProductId],
  );

  const productAttrOptions = useMemo(() => {
    if (!selectedProduct) return [];
    const pavs = data.productAttributeValues.filter(
      (pav) => pav.productId === selectedProduct.id,
    );
    return pavs
      .map((pav) => {
        const val = data.attributeValues.find(
          (av) => av.id === pav.attributeValueId,
        );
        const attr = val
          ? data.attributes.find((a) => a.id === val.attributeId)
          : undefined;
        return val ? { pav, val, attr } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [selectedProduct, data]);

  const handleSelectCustomer = (id: string) => {
    setCustomerId(id);
    const cust = visibleCustomers.find((c) => c.id === id);
    if (cust) {
      setBillingFirstName(cust.firstName);
      setBillingLastName(cust.lastName);
      setBillingPhone(cust.phone ?? '');
      setBillingEmail(cust.email ?? '');
      setIsPreferredSale(cust.isPreferred);
    }
  };

  const toggleAttrValue = (valId: string) => {
    setSelectedAttrIds((prev) =>
      prev.includes(valId) ? prev.filter((id) => id !== valId) : [...prev, valId],
    );
  };

  const computedLineUnitPrice = useMemo(() => {
    if (!selectedProduct) return 0;
    let total = Number(selectedProduct.basePrice);
    for (const opt of productAttrOptions) {
      if (selectedAttrIds.includes(opt.val.id)) {
        total += Number(opt.pav.priceDelta ?? opt.val.defaultPriceDelta ?? 0);
      }
    }
    return roundMoney(total);
  }, [selectedProduct, productAttrOptions, selectedAttrIds]);

  const addToCart = () => {
    if (!selectedProduct || lineQty <= 0) return;
    const chosenOpts = productAttrOptions.filter((o) =>
      selectedAttrIds.includes(o.val.id),
    );
    const attributeNames = chosenOpts.map((o) => o.val.name);
    const isOversize = chosenOpts.some((o) => o.val.extraTag === 'oversize');
    const qty =
      selectedProduct.isGutterFeet || selectedProduct.isDecimal
        ? Number(lineQty)
        : Math.trunc(Number(lineQty));
    if (qty <= 0) return;

    setCart((prev) => [
      ...prev,
      {
        key: `${selectedProduct.id}-${Date.now()}-${Math.random()}`,
        productId: selectedProduct.id,
        productName: selectedProduct.name,
        isGutterFeet: selectedProduct.isGutterFeet,
        isDecimal: selectedProduct.isDecimal,
        quantity: qty,
        unitPrice: computedLineUnitPrice,
        attributeValueIds: chosenOpts.map((o) => o.val.id),
        attributeNames,
        isOversize,
      },
    ]);
    setSelectedAttrIds([]);
    setLineQty(1);
  };

  const subtotal = useMemo(
    () =>
      roundMoney(
        cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
      ),
    [cart],
  );

  const settings = data.appSettings;
  const totals = useMemo(() => {
    const deliveryFee =
      pickupOnStore || cart.length === 0
        ? 0
        : Number(settings?.deliveryBaseFee ?? 0);
    return calculateOrderTotals({
      subtotal,
      taxType: (settings?.tax1Type as TaxCalcType) ?? TaxCalcType.PERCENTAGE,
      taxValue: Number(settings?.tax1Value ?? 0),
      deliveryFee,
      paymentFeePercent: includeCardFee
        ? Number(settings?.paymentFeePercent ?? 0)
        : 0,
    });
  }, [subtotal, pickupOnStore, cart.length, settings, includeCardFee]);

  const handleSaveOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) {
      setBannerMessage('Agrega al menos un producto al carrito.');
      return;
    }
    setSaving(true);
    try {
      const effectiveBranch = branchId || activeBranchId || null;
      const result = await repo.createOrderOffline({
        documentType,
        paymentStatus,
        isPreferredSale,
        customerId: customerId || null,
        createdByUserId: currentUserId,
        branchId: effectiveBranch,
        billingFirstName: billingFirstName || 'Walk-In',
        billingLastName: billingLastName || 'Customer',
        billingAddress: billingAddress || 'N/A',
        billingPostcode: billingPostcode || '00000',
        billingEmail: billingEmail || null,
        billingPhone: billingPhone || '000-000-0000',
        pickupOnStore,
        checkoutNotes: checkoutNotes || null,
        subtotal: totals.subtotal,
        taxAmount: totals.taxAmount,
        taxCalcType: settings?.tax1Type ?? TaxCalcType.PERCENTAGE,
        taxRate: settings?.tax1Value ?? 0,
        deliveryFee: totals.deliveryFee,
        paymentFee: totals.paymentFee,
        grandTotal: totals.grandTotal,
        paymentMethod,
        items: cart.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineTotal: roundMoney(line.unitPrice * line.quantity),
          attributeValueIds: line.attributeValueIds,
          productSnapshot: {
            name: line.productName,
            isGutterFeet: line.isGutterFeet,
            isDecimal: line.isDecimal,
            attributes: line.attributeNames,
            isOversize: line.isOversize,
          },
        })),
      });

      setLastCreated(result);
      setCart([]);
      await refreshLocalData();
      setBannerMessage(
        `${documentType === 'ESTIMATE' ? 'Estimado' : 'Factura'} ${result.order.documentNumber} guardado localmente y encolado para sincronización.`,
      );
    } finally {
      setSaving(false);
    }
  };

  const handleExportLastExcel = async () => {
    if (!lastCreated) return;
    const tpl = await loadTemplateBytes(lastCreated.order.documentType);
    const lines = buildExcelLinesFromOrderItems(
      lastCreated.items,
      data.products,
      data.attributeValues,
    );
    const bytes = await generateOrderExcelBuffer({
      templateBuffer: tpl,
      order: lastCreated.order,
      lines,
    });
    await saveBytesAsFile(bytes, `${lastCreated.order.documentNumber}.xlsx`);
  };

  return (
    <div>
      <div className="page-header">
        <h1>POS / Creador de Facturas y Estimados (Offline-First)</h1>
        {lastCreated && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-success btn-sm" onClick={() => void handleExportLastExcel()}>
              Descargar Excel ({lastCreated.order.documentNumber})
            </button>
            <button
              className="btn btn-sm"
              onClick={() =>
                printHtmlDocument(
                  buildOrderPrintHtml(lastCreated.order, lastCreated.items),
                )
              }
            >
              Imprimir PDF
            </button>
          </div>
        )}
      </div>

      <div className="pos-grid">
        <div className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>
            1. Catálogo y Variantes (Ordenado por Sort Order)
          </h2>

          <div className="form-grid" style={{ marginBottom: 12 }}>
            <div className="field">
              <label>Buscar producto o SKU</label>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Gutter, Downspout, Elbow..."
              />
            </div>
            <div className="field">
              <label>Sucursal que descuenta stock</label>
              <select
                value={branchId || activeBranchId}
                onChange={(e) => setBranchId(e.target.value)}
              >
                {data.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field" style={{ marginBottom: 12 }}>
            <label>Producto ({activeProducts.length})</label>
            <select
              value={selectedProduct?.id ?? ''}
              onChange={(e) => {
                setSelectedProductId(e.target.value);
                setSelectedAttrIds([]);
              }}
            >
              {activeProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  #{p.sortOrder ?? '-'} | {p.name} (${Number(p.basePrice).toFixed(2)})
                  {p.isGutterFeet ? ' [Gutter Feet]' : ''}
                </option>
              ))}
            </select>
          </div>

          {productAttrOptions.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#475569',
                  marginBottom: 6,
                }}
              >
                Atributos / Variantes (Color, Size, Oversize)
              </label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {productAttrOptions.map((opt) => {
                  const checked = selectedAttrIds.includes(opt.val.id);
                  return (
                    <button
                      type="button"
                      key={opt.val.id}
                      className={`btn btn-sm ${checked ? 'btn-primary' : ''}`}
                      onClick={() => toggleAttrValue(opt.val.id)}
                    >
                      {opt.attr?.name}: {opt.val.name} (+$
                      {Number(opt.pav.priceDelta).toFixed(2)})
                      {opt.val.extraTag === 'oversize' ? ' [Col D Oversize]' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div
            style={{
              display: 'flex',
              gap: 10,
              alignItems: 'flex-end',
              flexWrap: 'wrap',
              paddingTop: 8,
              borderTop: '1px solid #e2e8f0',
            }}
          >
            <div className="field" style={{ width: 140 }}>
              <label>
                Cantidad {selectedProduct?.isGutterFeet ? '(Feet decimal)' : '(Entero)'}
              </label>
              <input
                type="number"
                step={selectedProduct?.isGutterFeet || selectedProduct?.isDecimal ? '0.1' : '1'}
                min="0.1"
                value={lineQty}
                onChange={(e) => setLineQty(Number(e.target.value))}
              />
            </div>
            <div style={{ fontSize: 13, paddingBottom: 6 }}>
              Precio Unitario Calculado:{' '}
              <strong>${computedLineUnitPrice.toFixed(2)}</strong>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={addToCart}
            >
              + Agregar al documento
            </button>
          </div>

          <div className="table-wrap" style={{ marginTop: 16 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Cant.</th>
                  <th>Producto / Atributos</th>
                  <th>Columna Excel</th>
                  <th>P. Unit</th>
                  <th>Total</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {cart.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ color: '#64748b', textAlign: 'center' }}>
                      Carrito vacío. Agrega productos arriba.
                    </td>
                  </tr>
                ) : (
                  cart.map((line) => (
                    <tr key={line.key}>
                      <td>{line.quantity}</td>
                      <td>
                        <strong>{line.productName}</strong>
                        {line.attributeNames.length > 0 && (
                          <div style={{ fontSize: 11, color: '#475569' }}>
                            {line.attributeNames.join(', ')}
                          </div>
                        )}
                      </td>
                      <td>
                        <span className="badge badge-gray">
                          {line.isGutterFeet ? 'Col A' : line.isOversize ? 'Col D' : 'Col B'}
                        </span>
                      </td>
                      <td>${line.unitPrice.toFixed(2)}</td>
                      <td>${roundMoney(line.unitPrice * line.quantity).toFixed(2)}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setCart((prev) => prev.filter((c) => c.key !== line.key))
                          }
                        >
                          Quitar
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <form className="card" onSubmit={(e) => void handleSaveOrder(e)}>
          <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>
            2. Cliente y Totales
          </h2>

          <div className="form-grid" style={{ marginBottom: 12 }}>
            <div className="field">
              <label>Tipo de Documento</label>
              <select
                value={documentType}
                onChange={(e) =>
                  setDocumentType(e.target.value as OrderDocumentType)
                }
              >
                <option value={OrderDocumentType.INVOICE}>
                  INVOICE (Descuenta Stock)
                </option>
                <option value={OrderDocumentType.ESTIMATE}>
                  ESTIMATE (No descuenta stock)
                </option>
              </select>
            </div>
            <div className="field">
              <label>Cliente Existente</label>
              <select
                value={customerId}
                onChange={(e) => handleSelectCustomer(e.target.value)}
              >
                <option value="">-- Cliente Nuevo / Mostrador --</option>
                {visibleCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.firstName} {c.lastName}{' '}
                    {c.isPreferred ? '★ Preferred' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-grid" style={{ marginBottom: 12 }}>
            <div className="field">
              <label>Nombre *</label>
              <input
                required
                value={billingFirstName}
                onChange={(e) => setBillingFirstName(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Apellido / Empresa *</label>
              <input
                required
                value={billingLastName}
                onChange={(e) => setBillingLastName(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Teléfono *</label>
              <input
                required
                value={billingPhone}
                onChange={(e) => setBillingPhone(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Email</label>
              <input
                type="email"
                value={billingEmail}
                onChange={(e) => setBillingEmail(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Dirección *</label>
              <input
                required
                value={billingAddress}
                onChange={(e) => setBillingAddress(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Código Postal (ZIP) *</label>
              <input
                required
                value={billingPostcode}
                onChange={(e) => setBillingPostcode(e.target.value)}
              />
            </div>
          </div>

          <div className="form-grid" style={{ marginBottom: 12 }}>
            <div className="field">
              <label>Estado de Pago</label>
              <select
                value={paymentStatus}
                onChange={(e) =>
                  setPaymentStatus(e.target.value as OrderPaymentStatus)
                }
              >
                <option value={OrderPaymentStatus.UNPAID}>UNPAID</option>
                <option value={OrderPaymentStatus.PAID}>PAID</option>
                <option value={OrderPaymentStatus.PARTIAL}>PARTIAL</option>
              </select>
            </div>
            <div className="field">
              <label>Método</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
              >
                <option value="CASH">Efectivo</option>
                <option value="CHECK">Cheque</option>
                <option value="CARD">Tarjeta</option>
                <option value="TRANSFER">Transferencia</option>
              </select>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              gap: 14,
              flexWrap: 'wrap',
              marginBottom: 12,
              fontSize: 13,
            }}
          >
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={pickupOnStore}
                onChange={(e) => setPickupOnStore(e.target.checked)}
              />
              Retiro en tienda (Delivery $0)
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={includeCardFee}
                onChange={(e) => setIncludeCardFee(e.target.checked)}
              />
              Incluir Fee Tarjeta ({settings?.paymentFeePercent ?? 0}%)
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                checked={isPreferredSale}
                onChange={(e) => setIsPreferredSale(e.target.checked)}
              />
              Venta Preferred
            </label>
          </div>

          <div className="field" style={{ marginBottom: 14 }}>
            <label>Notas</label>
            <textarea
              rows={2}
              value={checkoutNotes}
              onChange={(e) => setCheckoutNotes(e.target.value)}
            />
          </div>

          <div
            style={{
              background: '#f8fafc',
              borderRadius: 8,
              padding: 12,
              marginBottom: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Subtotal:</span>
              <strong>${totals.subtotal.toFixed(2)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Tax ({settings?.tax1Value ?? 0}%):</span>
              <strong>${totals.taxAmount.toFixed(2)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Delivery:</span>
              <strong>${totals.deliveryFee.toFixed(2)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Card Fee:</span>
              <strong>${totals.paymentFee.toFixed(2)}</strong>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                borderTop: '1px solid #cbd5e1',
                paddingTop: 6,
                fontSize: 16,
              }}
            >
              <strong>Grand Total:</strong>
              <strong>${totals.grandTotal.toFixed(2)}</strong>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', justifyContent: 'center' }}
            disabled={saving || cart.length === 0}
          >
            {saving
              ? 'Guardando...'
              : documentType === 'ESTIMATE'
                ? 'Guardar Estimado Offline'
                : 'Emitir Factura Offline (Código OFF-...)'}
          </button>
        </form>
      </div>
    </div>
  );
};
