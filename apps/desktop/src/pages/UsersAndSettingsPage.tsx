import React, { useMemo, useState } from 'react';
import {
  AccountStatus,
  PasswordAlgo,
  TaxCalcType,
  UserRole,
  generateUuidV7,
} from '@raingutters/shared';
import { useApp } from '../context/AppContext.js';
import type { AppSettingEntity, UserEntity } from '../services/db/types.js';

export const UsersAndSettingsPage: React.FC = () => {
  const { repo, data, currentRole, refreshLocalData, setBannerMessage } =
    useApp();
  const [tab, setTab] = useState<'users' | 'settings'>('users');
  const [showQuarantined, setShowQuarantined] = useState(false);

  // User form
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<UserRole>(UserRole.CUSTOMER);
  const [isPreferred, setIsPreferred] = useState(false);

  // Settings form
  const s = data.appSettings;
  const [tax1Type, setTax1Type] = useState<string>(s?.tax1Type ?? TaxCalcType.PERCENTAGE);
  const [tax1Value, setTax1Value] = useState(String(s?.tax1Value ?? 10.25));
  const [paymentFeePercent, setPaymentFeePercent] = useState(
    String(s?.paymentFeePercent ?? 3),
  );
  const [deliveryBaseFee, setDeliveryBaseFee] = useState(
    String(s?.deliveryBaseFee ?? 60),
  );
  const [deliveryExtraFee, setDeliveryExtraFee] = useState(
    String(s?.deliveryExtraFee ?? 25),
  );
  const [defaultBranchId, setDefaultBranchId] = useState(
    s?.defaultBranchId ?? data.branches[0]?.id ?? '',
  );

  const visibleUsers = useMemo(
    () =>
      data.users.filter((u) =>
        showQuarantined ? true : u.accountStatus !== AccountStatus.QUARANTINED,
      ),
    [data.users, showQuarantined],
  );

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    await repo.saveEntityLocalAndEnqueue<UserEntity>(
      'users',
      {
        id: generateUuidV7(),
        firstName,
        lastName,
        email: email || null,
        phone: phone || null,
        username: null,
        passwordAlgo: PasswordAlgo.NONE,
        role,
        accountStatus: AccountStatus.ACTIVE,
        isPreferred,
        isSuspectedSpam: false,
        spamReason: null,
        emailVerifiedAt: null,
      },
      true,
    );
    setFirstName('');
    setLastName('');
    setEmail('');
    setPhone('');
    await refreshLocalData();
    setBannerMessage('Usuario / cliente creado localmente y encolado en outbox.');
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!s) return;
    await repo.saveEntityLocalAndEnqueue<AppSettingEntity>(
      'app_settings',
      {
        id: s.id,
        tax1Type,
        tax1Value: Number(tax1Value),
        paymentFeePercent: Number(paymentFeePercent),
        deliveryBaseFee: Number(deliveryBaseFee),
        deliveryExtraFee: Number(deliveryExtraFee),
        defaultBranchId: defaultBranchId || null,
      },
      false,
      s.version,
    );
    await refreshLocalData();
    setBannerMessage('Configuración financiera guardada y encolada para sincronización.');
  };

  return (
    <div>
      <div className="page-header">
        <h1>Usuarios y Configuración Operativa</h1>
      </div>

      <div className="tabs">
        <button
          className={`tab-btn ${tab === 'users' ? 'active' : ''}`}
          onClick={() => setTab('users')}
        >
          Clientes y Staff ({visibleUsers.length})
        </button>
        <button
          className={`tab-btn ${tab === 'settings' ? 'active' : ''}`}
          onClick={() => setTab('settings')}
        >
          Parámetros y Impuestos
        </button>
      </div>

      {tab === 'users' ? (
        <>
          <form className="card" onSubmit={(e) => void handleCreateUser(e)}>
            <h2 style={{ margin: '0 0 10px', fontSize: 15 }}>Crear Cliente o Staff</h2>
            <div className="form-grid" style={{ marginBottom: 10 }}>
              <div className="field">
                <label>Nombre *</label>
                <input required value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              </div>
              <div className="field">
                <label>Apellido / Empresa</label>
                <input value={lastName} onChange={(e) => setLastName(e.target.value)} />
              </div>
              <div className="field">
                <label>Email</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="field">
                <label>Teléfono</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="field">
                <label>Rol</label>
                <select value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
                  <option value={UserRole.CUSTOMER}>CUSTOMER</option>
                  <option value={UserRole.SALES}>SALES</option>
                  {currentRole === UserRole.SUPER_ADMIN && (
                    <>
                      <option value={UserRole.ADMIN}>ADMIN</option>
                      <option value={UserRole.SUPER_ADMIN}>SUPER_ADMIN</option>
                    </>
                  )}
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label>
                <input type="checkbox" checked={isPreferred} onChange={(e) => setIsPreferred(e.target.checked)} /> Marcar como Preferred
              </label>
              <button type="submit" className="btn btn-primary btn-sm">Guardar Usuario</button>
            </div>
          </form>

          <div className="card">
            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={showQuarantined}
                  onChange={(e) => setShowQuarantined(e.target.checked)}
                />{' '}
                Mostrar cuentas en cuarentena (spam migrado)
              </label>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Nombre</th><th>Email</th><th>Teléfono</th><th>Rol</th><th>Estado</th></tr>
                </thead>
                <tbody>
                  {visibleUsers.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <strong>{u.firstName} {u.lastName}</strong>
                        {u.isPreferred && <span className="badge badge-blue" style={{ marginLeft: 6 }}>Preferred</span>}
                      </td>
                      <td>{u.email ?? '-'}</td>
                      <td>{u.phone ?? '-'}</td>
                      <td>{u.role}</td>
                      <td>
                        <span
                          className={`badge ${
                            u.accountStatus === AccountStatus.QUARANTINED
                              ? 'badge-red'
                              : 'badge-green'
                          }`}
                        >
                          {u.accountStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <form className="card" onSubmit={(e) => void handleSaveSettings(e)}>
          <div className="alert alert-info">
            Seguridad Zero-Secrets: las llaves privadas de Stripe, Authorize.Net, PayPal y Resend viven exclusivamente en variables de entorno de la Cloud API, nunca en la base de datos local ni remota.
          </div>
          <div className="form-grid" style={{ marginBottom: 14 }}>
            <div className="field">
              <label>Tipo Impuesto 1</label>
              <select value={tax1Type} onChange={(e) => setTax1Type(e.target.value)}>
                <option value={TaxCalcType.PERCENTAGE}>PERCENTAGE (%)</option>
                <option value={TaxCalcType.FIXED}>FIXED ($)</option>
              </select>
            </div>
            <div className="field">
              <label>Valor Impuesto 1</label>
              <input type="number" step="0.01" value={tax1Value} onChange={(e) => setTax1Value(e.target.value)} />
            </div>
            <div className="field">
              <label>Card Fee (%)</label>
              <input type="number" step="0.01" value={paymentFeePercent} onChange={(e) => setPaymentFeePercent(e.target.value)} />
            </div>
            <div className="field">
              <label>Delivery Base Fee ($)</label>
              <input type="number" step="0.01" value={deliveryBaseFee} onChange={(e) => setDeliveryBaseFee(e.target.value)} />
            </div>
            <div className="field">
              <label>Delivery Extra Fee ($)</label>
              <input type="number" step="0.01" value={deliveryExtraFee} onChange={(e) => setDeliveryExtraFee(e.target.value)} />
            </div>
            <div className="field">
              <label>Sucursal por Defecto</label>
              <select value={defaultBranchId} onChange={(e) => setDefaultBranchId(e.target.value)}>
                {data.branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          </div>
          <button type="submit" className="btn btn-primary">Guardar Configuración</button>
        </form>
      )}
    </div>
  );
};
