import React, { useState } from 'react';
import { AppointmentStatus, generateUuidV7 } from '@raingutters/shared';
import { useApp } from '../context/AppContext.js';
import type { AppointmentEntity } from '../services/db/types.js';

export const AppointmentsAndMapPage: React.FC = () => {
  const { repo, data, isOnline, refreshLocalData, setBannerMessage } = useApp();
  const [tab, setTab] = useState<'appointments' | 'map'>('appointments');

  const [subject, setSubject] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [startHour, setStartHour] = useState('09:00AM');
  const [notes, setNotes] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await repo.saveEntityLocalAndEnqueue<AppointmentEntity>(
      'appointments',
      {
        id: generateUuidV7(),
        assignedUserId: null,
        assignedUserEmail: null,
        subject,
        message: null,
        customerName: customerName || null,
        customerEmail: customerEmail || null,
        startDate: `${startDate}T00:00:00.000Z`,
        startHour: startHour || null,
        endDate: null,
        notes: notes || null,
        status: AppointmentStatus.PENDING,
      },
      true,
    );
    setSubject('');
    setCustomerName('');
    setNotes('');
    await refreshLocalData();
    setBannerMessage('Cita registrada en SQLite.');
  };

  const handleStatusChange = async (
    a: AppointmentEntity,
    status: AppointmentStatus,
  ) => {
    await repo.saveEntityLocalAndEnqueue<AppointmentEntity>(
      'appointments',
      { id: a.id, status },
      false,
      a.version,
    );
    await refreshLocalData();
  };

  return (
    <div>
      <div className="page-header">
        <h1>Citas y Localizador Visual (GPS)</h1>
      </div>

      <div className="tabs">
        <button
          className={`tab-btn ${tab === 'appointments' ? 'active' : ''}`}
          onClick={() => setTab('appointments')}
        >
          Citas ({data.appointments.length})
        </button>
        <button
          className={`tab-btn ${tab === 'map' ? 'active' : ''}`}
          onClick={() => setTab('map')}
        >
          Localizador Visual ({data.workerLocations.length})
        </button>
      </div>

      {tab === 'appointments' ? (
        <>
          <form className="card" onSubmit={(e) => void handleCreate(e)}>
            <h2 style={{ margin: '0 0 10px', fontSize: 15 }}>Nueva Cita</h2>
            <div className="form-grid" style={{ marginBottom: 10 }}>
              <div className="field">
                <label>Asunto *</label>
                <input required value={subject} onChange={(e) => setSubject(e.target.value)} />
              </div>
              <div className="field">
                <label>Cliente</label>
                <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
              </div>
              <div className="field">
                <label>Email Cliente</label>
                <input type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} />
              </div>
              <div className="field">
                <label>Fecha *</label>
                <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div className="field">
                <label>Hora</label>
                <input value={startHour} onChange={(e) => setStartHour(e.target.value)} />
              </div>
              <div className="field">
                <label>Notas</label>
                <input value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-sm">Crear Cita</button>
          </form>

          <div className="card table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Fecha</th><th>Hora</th><th>Asunto</th><th>Cliente</th><th>Estado</th></tr>
              </thead>
              <tbody>
                {data.appointments.map((a) => (
                  <tr key={a.id}>
                    <td>{a.startDate.slice(0, 10)}</td>
                    <td>{a.startHour ?? '-'}</td>
                    <td><strong>{a.subject ?? 'Sin asunto'}</strong></td>
                    <td>{a.customerName ?? '-'}</td>
                    <td>
                      <select
                        value={a.status}
                        onChange={(e) =>
                          void handleStatusChange(a, e.target.value as AppointmentStatus)
                        }
                      >
                        <option value={AppointmentStatus.PENDING}>PENDING</option>
                        <option value={AppointmentStatus.CONFIRMED}>CONFIRMED</option>
                        <option value={AppointmentStatus.DONE}>DONE</option>
                        <option value={AppointmentStatus.CANCELLED}>CANCELLED</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="card">
          {!isOnline && (
            <div className="alert alert-warning">
              Sin conexión a Internet: los mapas interactivos externos requieren conexión, pero las coordenadas sincronizadas siguen disponibles localmente.
            </div>
          )}
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Técnico / ID</th><th>Latitud</th><th>Longitud</th><th>Registrado</th><th>Mapa</th></tr>
              </thead>
              <tbody>
                {data.workerLocations.map((loc) => {
                  const u = data.users.find((x) => x.id === loc.userId);
                  const mapsUrl = `https://www.google.com/maps?q=${loc.latitude},${loc.longitude}`;
                  return (
                    <tr key={loc.id}>
                      <td>{u ? `${u.firstName} ${u.lastName}` : (loc.userId ?? 'Trabajador')}</td>
                      <td>{loc.latitude}</td>
                      <td>{loc.longitude}</td>
                      <td>{loc.recordedAt.slice(0, 19).replace('T', ' ')}</td>
                      <td>
                        {isOnline ? (
                          <a href={mapsUrl} target="_blank" rel="noreferrer">
                            Abrir en Google Maps
                          </a>
                        ) : (
                          <span style={{ color: '#64748b' }}>Requiere red</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
