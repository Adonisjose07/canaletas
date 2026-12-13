import React, { useMemo } from 'react';
import { useApp } from '../context/AppContext.js';

export const PreferredSalesPage: React.FC = () => {
  const { data, setActiveNav } = useApp();

  const preferredUsers = useMemo(
    () =>
      data.users.filter(
        (u) => u.isPreferred && u.accountStatus !== 'QUARANTINED',
      ),
    [data.users],
  );

  const preferredOrders = useMemo(
    () => data.orders.filter((o) => o.isPreferredSale),
    [data.orders],
  );

  return (
    <div>
      <div className="page-header">
        <h1>Clientes y Ventas Preferred</h1>
        <button className="btn btn-primary" onClick={() => setActiveNav('pos')}>
          + Nueva Venta Preferred en POS
        </button>
      </div>

      <div className="card">
        <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>
          Cuentas Preferred ({preferredUsers.length})
        </h2>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Email</th>
                <th>Teléfono</th>
                <th>Rol</th>
              </tr>
            </thead>
            <tbody>
              {preferredUsers.map((u) => (
                <tr key={u.id}>
                  <td>
                    <strong>
                      {u.firstName} {u.lastName}
                    </strong>
                  </td>
                  <td>{u.email ?? '-'}</td>
                  <td>{u.phone ?? '-'}</td>
                  <td>
                    <span className="badge badge-blue">{u.role}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>
          Historial de Ventas Preferred ({preferredOrders.length})
        </h2>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Documento</th>
                <th>Fecha</th>
                <th>Cliente</th>
                <th>Pago</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {preferredOrders.map((o) => (
                <tr key={o.id}>
                  <td>
                    <strong>{o.documentNumber}</strong>
                  </td>
                  <td>{o.createdAt.slice(0, 10)}</td>
                  <td>
                    {o.billingFirstName} {o.billingLastName}
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        o.paymentStatus === 'PAID' ? 'badge-green' : 'badge-amber'
                      }`}
                    >
                      {o.paymentStatus}
                    </span>
                  </td>
                  <td>${Number(o.grandTotal ?? o.subtotal).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
