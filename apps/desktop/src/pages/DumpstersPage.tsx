import React, { useMemo, useState } from 'react';
import {
  DumpsterPaymentStatus,
  calculateDumpsterTotals,
  generateUuidV7,
} from '@raingutters/shared';
import { useApp } from '../context/AppContext.js';
import type { DumpsterServiceEntity } from '../services/db/types.js';
import {
  buildDumpsterReceiptHtml,
  printHtmlDocument,
} from '../services/export/pdfPrinter.js';

export const DumpstersPage: React.FC = () => {
  const { repo, data, isOnline, session, refreshLocalData, setBannerMessage } =
    useApp();

  const [serviceDate, setServiceDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [address, setAddress] = useState('');
  const [accountName, setAccountName] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [trailerServicePrice, setTrailerServicePrice] = useState(500);
  const [baseTonsIncluded, setBaseTonsIncluded] = useState(2);
  const [extraTonRate, setExtraTonRate] = useState(85);
  const [totalTons, setTotalTons] = useState(2);
  const [hasFeeIncluded, setHasFeeIncluded] = useState(false);

  const calc = useMemo(
    () =>
      calculateDumpsterTotals({
        trailerServicePrice: Number(trailerServicePrice),
        totalTons: Number(totalTons),
        baseTonsIncluded: Number(baseTonsIncluded),
        extraTonRate: Number(extraTonRate),
        hasFeeIncluded,
        feePercent: Number(data.appSettings?.paymentFeePercent ?? 3),
      }),
    [
      trailerServicePrice,
      totalTons,
      baseTonsIncluded,
      extraTonRate,
      hasFeeIncluded,
      data.appSettings?.paymentFeePercent,
    ],
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await repo.saveEntityLocalAndEnqueue<DumpsterServiceEntity>(
      'dumpster_services',
      {
        id: generateUuidV7(),
        serviceDate: serviceDate ? `${serviceDate}T00:00:00.000Z` : null,
        address,
        accountName: accountName || null,
        contactName: contactName || null,
        phone: phone || null,
        email: email || null,
        trailerServicePrice: Number(trailerServicePrice),
        baseTonsIncluded: Number(baseTonsIncluded),
        extraTonRate: Number(extraTonRate),
        totalTons: Number(totalTons),
        extraTons: calc.extraTons,
        totalAmount: calc.totalAmount,
        hasFeeIncluded,
        paymentUrl: null,
        paymentStatus: DumpsterPaymentStatus.PENDING,
        paymentDueAt: null,
      },
      true,
    );
    setAddress('');
    setAccountName('');
    setContactName('');
    await refreshLocalData();
    setBannerMessage('Servicio de Dumpster guardado localmente.');
  };

  const handlePaymentLink = async (d: DumpsterServiceEntity) => {
    if (isOnline && session) {
      try {
        const res = await fetch(
          `${session.apiUrl}/api/v1/dumpsters/${d.id}/payment-link`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session.accessToken}`,
            },
            body: JSON.stringify({}),
          },
        );
        if (res.ok) {
          const json = (await res.json()) as { data: DumpsterServiceEntity };
          await repo.applyRemoteChanges([
            {
              seq: 0,
              entityType: 'dumpster_services',
              entityId: d.id,
              operation: 'UPSERT',
              payload: json.data as unknown as Record<string, unknown>,
            },
          ]);
          await refreshLocalData();
          setBannerMessage(`Link Stripe generado: ${json.data.paymentUrl ?? 'OK'}`);
          return;
        }
      } catch {
        // fallback to deferred queue
      }
    }

    await repo.enqueueDeferredJob('CREATE_STRIPE_LINK', d.id, {});
    await refreshLocalData();
    setBannerMessage(
      'Link de pago Stripe encolado como tarea diferida (se creará al sincronizar online).',
    );
  };

  return (
    <div>
      <div className="page-header">
        <h1>Servicios y Cobro de Dumpsters</h1>
      </div>

      <form className="card" onSubmit={(e) => void handleCreate(e)}>
        <h2 style={{ margin: '0 0 10px', fontSize: 15 }}>Registrar Servicio Dumpster</h2>
        <div className="form-grid" style={{ marginBottom: 10 }}>
          <div className="field">
            <label>Fecha Servicio</label>
            <input type="date" value={serviceDate} onChange={(e) => setServiceDate(e.target.value)} />
          </div>
          <div className="field">
            <label>Dirección *</label>
            <input required value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div className="field">
            <label>Cuenta / Empresa</label>
            <input value={accountName} onChange={(e) => setAccountName(e.target.value)} />
          </div>
          <div className="field">
            <label>Contacto</label>
            <input value={contactName} onChange={(e) => setContactName(e.target.value)} />
          </div>
          <div className="field">
            <label>Teléfono</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="field">
            <label>Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label>Precio Trailer ($)</label>
            <input type="number" step="0.01" value={trailerServicePrice} onChange={(e) => setTrailerServicePrice(Number(e.target.value))} />
          </div>
          <div className="field">
            <label>Toneladas Incluidas</label>
            <input type="number" value={baseTonsIncluded} onChange={(e) => setBaseTonsIncluded(Number(e.target.value))} />
          </div>
          <div className="field">
            <label>Toneladas Totales</label>
            <input type="number" step="0.01" value={totalTons} onChange={(e) => setTotalTons(Number(e.target.value))} />
          </div>
          <div className="field">
            <label>Tarifa Ton Extra ($)</label>
            <input type="number" step="0.01" value={extraTonRate} onChange={(e) => setExtraTonRate(Number(e.target.value))} />
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <label>
            <input type="checkbox" checked={hasFeeIncluded} onChange={(e) => setHasFeeIncluded(e.target.checked)} /> Incluir Fee tarjeta (3%)
          </label>
          <div>
            Toneladas extra: <strong>{calc.extraTons}</strong> | Total calculado:{' '}
            <strong>${calc.totalAmount.toFixed(2)}</strong>
          </div>
          <button type="submit" className="btn btn-primary btn-sm">Guardar Dumpster</button>
        </div>
      </form>

      <div className="card table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Dirección</th>
              <th>Cuenta</th>
              <th>Peso</th>
              <th>Total</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {data.dumpsterServices.map((d) => (
              <tr key={d.id}>
                <td>{d.serviceDate?.slice(0, 10) ?? '-'}</td>
                <td><strong>{d.address}</strong></td>
                <td>{d.accountName ?? d.contactName ?? '-'}</td>
                <td>{d.totalTons ?? 0}t ({d.extraTons ?? 0}t extra)</td>
                <td><strong>${Number(d.totalAmount ?? d.trailerServicePrice).toFixed(2)}</strong></td>
                <td>
                  <span className={`badge ${d.paymentStatus === 'PAID' ? 'badge-green' : 'badge-amber'}`}>
                    {d.paymentStatus}
                  </span>
                </td>
                <td>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="btn btn-sm"
                      onClick={() => printHtmlDocument(buildDumpsterReceiptHtml(d))}
                    >
                      Recibo PDF
                    </button>
                    {d.paymentStatus !== 'PAID' && (
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => void handlePaymentLink(d)}
                      >
                        Link Stripe
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
