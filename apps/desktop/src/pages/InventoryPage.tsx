import React, { useMemo, useRef, useState } from 'react';
import { StockMovementReason } from '@raingutters/shared';
import { useApp } from '../context/AppContext.js';
import type { StockItemEntity } from '../services/db/types.js';
import {
  generateInventoryStockExcelBuffer,
  parseInventoryStockExcelBuffer,
  saveBytesAsFile,
} from '../services/export/excelExporter.js';

export const InventoryPage: React.FC = () => {
  const {
    repo,
    data,
    activeBranchId,
    currentUserId,
    refreshLocalData,
    setBannerMessage,
  } = useApp();

  const [branchFilter, setBranchFilter] = useState<string>(activeBranchId || 'ALL');
  const [search, setSearch] = useState('');
  const [adjustItem, setAdjustItem] = useState<StockItemEntity | null>(null);
  const [deltaQty, setDeltaQty] = useState('0');
  const [notes, setNotes] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const productMap = useMemo(
    () => new Map(data.products.map((p) => [p.id, p])),
    [data.products],
  );
  const branchMap = useMemo(
    () => new Map(data.branches.map((b) => [b.id, b])),
    [data.branches],
  );

  const filteredStock = useMemo(
    () =>
      data.stockItems.filter((s) => {
        if (branchFilter !== 'ALL' && s.branchId !== branchFilter) return false;
        if (!search.trim()) return true;
        const p = productMap.get(s.productId);
        return (
          (p?.name ?? '').toLowerCase().includes(search.trim().toLowerCase()) ||
          s.variantKey.toLowerCase().includes(search.trim().toLowerCase())
        );
      }),
    [data.stockItems, branchFilter, search, productMap],
  );

  const handleApplyDelta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustItem) return;
    const delta = Number(deltaQty);
    if (!delta || Number.isNaN(delta)) return;

    await repo.adjustStockOffline({
      stockItemId: adjustItem.id,
      branchId: adjustItem.branchId,
      productId: adjustItem.productId,
      deltaQty: delta,
      reason: StockMovementReason.MANUAL_ADJUSTMENT,
      notes: notes || 'Ajuste manual desktop',
      performedByUserId: currentUserId,
    });
    setAdjustItem(null);
    setDeltaQty('0');
    setNotes('');
    await refreshLocalData();
    setBannerMessage(`Movimiento por delta (${delta > 0 ? `+${delta}` : delta}) registrado en Kardex y outbox.`);
  };

  const handleExportExcel = async () => {
    const bytes = await generateInventoryStockExcelBuffer({
      branches: data.branches,
      products: data.products,
      stockItems: data.stockItems,
      attributes: data.attributes,
      attributeValues: data.attributeValues,
    });
    await saveBytesAsFile(
      bytes,
      `raingutters-stock-${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const deltas = await parseInventoryStockExcelBuffer(buf, data.stockItems);
    for (const d of deltas) {
      await repo.adjustStockOffline({
        stockItemId: d.stockItemId,
        branchId: d.branchId,
        productId: d.productId,
        deltaQty: d.deltaQty,
        reason: StockMovementReason.EXCEL_IMPORT,
        notes: `Importado Excel (${d.currentQty} -> ${d.importedQty})`,
        performedByUserId: currentUserId,
      });
    }
    e.target.value = '';
    await refreshLocalData();
    setBannerMessage(`Excel importado: ${deltas.length} ajuste(s) por delta aplicados.`);
  };

  return (
    <div>
      <div className="page-header">
        <h1>Inventario Multi-Sucursal & Kardex</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => void handleExportExcel()}>
            Exportar Stock Excel
          </button>
          <button
            className="btn btn-primary"
            onClick={() => fileInputRef.current?.click()}
          >
            Importar Stock Excel (Deltas)
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx"
            style={{ display: 'none' }}
            onChange={(e) => void handleImportExcel(e)}
          />
        </div>
      </div>

      <div className="card" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
          <option value="ALL">Todas las sucursales</option>
          {data.branches.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
        <input
          type="text"
          placeholder="Filtrar producto..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="card table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Sucursal</th>
              <th>Producto</th>
              <th>Variante</th>
              <th>Disponible (On Hand)</th>
              <th>En Camino</th>
              <th>Acción</th>
            </tr>
          </thead>
          <tbody>
            {filteredStock.map((item) => {
              const branch = branchMap.get(item.branchId);
              const prod = productMap.get(item.productId);
              const isNeg = item.qtyOnHand < 0;
              return (
                <tr key={item.id} className={isNeg ? 'row-negative' : ''}>
                  <td>{branch?.name ?? item.branchId}</td>
                  <td><strong>{prod?.name ?? item.productId}</strong></td>
                  <td><code>{item.variantKey}</code></td>
                  <td>
                    <strong style={{ color: isNeg ? '#dc2626' : '#0f172a' }}>
                      {item.qtyOnHand}
                    </strong>
                    {isNeg && (
                      <span className="badge badge-red" style={{ marginLeft: 6 }}>
                        Negativo
                      </span>
                    )}
                  </td>
                  <td>{item.qtyOnRoad}</td>
                  <td>
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        setAdjustItem(item);
                        setDeltaQty('0');
                      }}
                    >
                      Ajustar (+/- Delta)
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {data.stockMovements.length > 0 && (
        <div className="card">
          <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>
            Últimos Movimientos Kardex ({data.stockMovements.length})
          </h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Fecha</th><th>Producto</th><th>Delta</th><th>Saldo</th><th>Motivo</th><th>Notas</th></tr>
              </thead>
              <tbody>
                {data.stockMovements.slice(0, 15).map((m) => (
                  <tr key={m.id}>
                    <td>{m.createdAt.slice(0, 19).replace('T', ' ')}</td>
                    <td>{productMap.get(m.productId)?.name ?? m.productId}</td>
                    <td><strong>{m.deltaQty > 0 ? `+${m.deltaQty}` : m.deltaQty}</strong></td>
                    <td>{m.balanceAfter ?? '-'}</td>
                    <td><span className="badge badge-gray">{m.reason}</span></td>
                    <td>{m.notes ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {adjustItem && (
        <div className="modal-backdrop">
          <form className="modal-panel" onSubmit={(e) => void handleApplyDelta(e)}>
            <h2 style={{ marginTop: 0 }}>
              Ajuste por Delta — {productMap.get(adjustItem.productId)?.name}
            </h2>
            <p style={{ fontSize: 13, color: '#475569' }}>
              Saldo actual: <strong>{adjustItem.qtyOnHand}</strong>. Ingresa delta positivo (ej. <code>25</code>) o negativo (ej. <code>-5</code>).
            </p>
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="field">
                <label>Delta Cantidad *</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={deltaQty}
                  onChange={(e) => setDeltaQty(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Motivo / Notas</label>
                <input value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setAdjustItem(null)}>Cancelar</button>
              <button type="submit" className="btn btn-primary">Guardar Movimiento</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
