import React, { useMemo, useState } from 'react';
import {
  DeliveryCategory,
  DeliveryPlanType,
  DeliveryStatus,
  generateUuidV7,
} from '@raingutters/shared';
import { useApp } from '../context/AppContext.js';
import type { DeliveryEntity } from '../services/db/types.js';

const TIME_SLOTS = ['8:00AM', '10:00AM', '12:00PM', '1:30PM'] as const;

export const DeliveriesPage: React.FC = () => {
  const { repo, data, refreshLocalData, setBannerMessage } = useApp();

  const [categoryFilter, setCategoryFilter] = useState<'ALL' | DeliveryCategory>('ALL');
  const [dateFilter, setDateFilter] = useState('');
  const [deliveryDate, setDeliveryDate] = useState(new Date().toISOString().slice(0, 10));
  const [timeSlot, setTimeSlot] = useState<string>('8:00AM');
  const [deliveryCategory, setDeliveryCategory] = useState<DeliveryCategory>(
    DeliveryCategory.STANDARD,
  );
  const [mapLocation, setMapLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [orderId, setOrderId] = useState('');
  const [driverId, setDriverId] = useState('');

  const staffUsers = useMemo(
    () => data.users.filter((u) => u.role !== 'CUSTOMER' && u.accountStatus === 'ACTIVE'),
    [data.users],
  );

  const filtered = useMemo(
    () =>
      data.deliveries.filter((d) => {
        if (categoryFilter !== 'ALL' && d.deliveryCategory !== categoryFilter) return false;
        if (dateFilter && !d.deliveryDate.startsWith(dateFilter)) return false;
        return true;
      }),
    [data.deliveries, categoryFilter, dateFilter],
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await repo.saveEntityLocalAndEnqueue<DeliveryEntity>(
      'deliveries',
      {
        id: generateUuidV7(),
        legacySource:
          deliveryCategory === DeliveryCategory.DUMPSTER_WEIGHT
            ? 'DELIVERS_WEIGHT'
            : 'DELIVERS',
        deliveryCategory,
        deliveryDate: `${deliveryDate}T00:00:00.000Z`,
        timeSlot,
        planType: DeliveryPlanType.PLANNED,
        status: DeliveryStatus.PENDING,
        mapLocation: mapLocation || null,
        mapMarkerUrl: null,
        notes: notes || null,
        assignedDriverId: driverId || null,
        orderId: orderId || null,
      },
      true,
    );
    setMapLocation('');
    setNotes('');
    await refreshLocalData();
    setBannerMessage('Entrega programada en SQLite y encolada para sincronización.');
  };

  const handleStatusChange = async (d: DeliveryEntity, nextStatus: DeliveryStatus) => {
    await repo.saveEntityLocalAndEnqueue<DeliveryEntity>(
      'deliveries',
      { id: d.id, status: nextStatus },
      false,
      d.version,
    );
    await refreshLocalData();
  };

  return (
    <div>
      <div className="page-header">
        <h1>Agenda de Entregas (4 Franjas Horarias)</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | DeliveryCategory)}
          >
            <option value="ALL">Estándar + Dumpster Weight</option>
            <option value={DeliveryCategory.STANDARD}>Standard</option>
            <option value={DeliveryCategory.DUMPSTER_WEIGHT}>Dumpster Weight</option>
          </select>
        </div>
      </div>

      <form className="card" onSubmit={(e) => void handleCreate(e)}>
        <h2 style={{ margin: '0 0 10px', fontSize: 15 }}>Programar Entrega</h2>
        <div className="form-grid" style={{ marginBottom: 10 }}>
          <div className="field">
            <label>Fecha *</label>
            <input type="date" required value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} />
          </div>
          <div className="field">
            <label>Franja Horaria *</label>
            <select value={timeSlot} onChange={(e) => setTimeSlot(e.target.value)}>
              {TIME_SLOTS.map((slot) => <option key={slot} value={slot}>{slot}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Tipo</label>
            <select
              value={deliveryCategory}
              onChange={(e) => setDeliveryCategory(e.target.value as DeliveryCategory)}
            >
              <option value={DeliveryCategory.STANDARD}>STANDARD</option>
              <option value={DeliveryCategory.DUMPSTER_WEIGHT}>DUMPSTER_WEIGHT</option>
            </select>
          </div>
          <div className="field">
            <label>Orden Asociada</label>
            <select value={orderId} onChange={(e) => setOrderId(e.target.value)}>
              <option value="">-- Ninguna --</option>
              {data.orders.map((o) => (
                <option key={o.id} value={o.id}>{o.documentNumber}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Chofer</label>
            <select value={driverId} onChange={(e) => setDriverId(e.target.value)}>
              <option value="">Sin asignar</option>
              {staffUsers.map((u) => (
                <option key={u.id} value={u.id}>{u.firstName} {u.lastName}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Dirección / Mapa</label>
            <input value={mapLocation} onChange={(e) => setMapLocation(e.target.value)} />
          </div>
        </div>
        <div className="field" style={{ marginBottom: 10 }}>
          <label>Notas</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primary btn-sm">Agendar Entrega</button>
      </form>

      <div className="card table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Franja</th>
              <th>Tipo</th>
              <th>Ubicación</th>
              <th>Estado</th>
              <th>Notas</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((d) => (
              <tr key={d.id}>
                <td>{d.deliveryDate.slice(0, 10)}</td>
                <td><strong>{d.timeSlot}</strong></td>
                <td><span className="badge badge-gray">{d.deliveryCategory}</span></td>
                <td>{d.mapLocation ?? '-'}</td>
                <td>
                  <select
                    value={d.status}
                    onChange={(e) => void handleStatusChange(d, e.target.value as DeliveryStatus)}
                  >
                    <option value={DeliveryStatus.PENDING}>PENDING</option>
                    <option value={DeliveryStatus.CONFIRMED}>CONFIRMED</option>
                    <option value={DeliveryStatus.ONLINE_CONFIRMED}>ONLINE_CONFIRMED</option>
                    <option value={DeliveryStatus.FINISHED}>FINISHED</option>
                    <option value={DeliveryStatus.UNSPECIFIED}>UNSPECIFIED</option>
                  </select>
                </td>
                <td>{d.notes ?? '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
