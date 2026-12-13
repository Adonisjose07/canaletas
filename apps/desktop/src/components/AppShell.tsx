import React from 'react';
import {
  AlertTriangle,
  Boxes,
  Calendar,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Package,
  RefreshCw,
  ShoppingCart,
  Star,
  Truck,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { UserRole } from '@raingutters/shared';
import { useApp, type NavSection } from '../context/AppContext.js';
import { ConflictDrawer } from './ConflictDrawer.js';

interface NavEntry {
  id: NavSection;
  label: string;
  icon: React.ReactNode;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavEntry[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={16} /> },
  { id: 'pos', label: 'POS / Nueva Venta', icon: <ShoppingCart size={16} /> },
  { id: 'orders', label: 'Facturas (Orders)', icon: <FileText size={16} /> },
  { id: 'estimates', label: 'Estimados', icon: <FileSpreadsheet size={16} /> },
  { id: 'preferred', label: 'Clientes Preferred', icon: <Star size={16} /> },
  { id: 'inventory', label: 'Inventario & Kardex', icon: <Boxes size={16} /> },
  { id: 'deliveries', label: 'Entregas (4 Franjas)', icon: <Truck size={16} /> },
  { id: 'dumpsters', label: 'Dumpsters', icon: <Truck size={16} /> },
  { id: 'appointments', label: 'Citas & Localizador', icon: <Calendar size={16} /> },
  { id: 'catalog', label: 'Catálogo & Atributos', icon: <Package size={16} />, adminOnly: true },
  { id: 'users', label: 'Usuarios & Config', icon: <Users size={16} />, adminOnly: true },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const {
    session,
    isDemoMode,
    currentRole,
    activeNav,
    setActiveNav,
    activeBranchId,
    setActiveBranchId,
    isOnline,
    setOfflineSimulation,
    syncing,
    outboxCounts,
    deferredJobs,
    data,
    bannerMessage,
    setBannerMessage,
    setConflictDrawerOpen,
    triggerSyncNow,
    logout,
  } = useApp();

  const isAdmin =
    currentRole === UserRole.ADMIN || currentRole === UserRole.SUPER_ADMIN;
  const pendingDeferred = deferredJobs.filter((j) => j.status === 'PENDING').length;

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <strong>RainGutters Admin</strong>
          <span>
            {session
              ? `${session.user.firstName} (${session.user.role})`
              : isDemoMode
                ? `Modo Local Demo (${currentRole})`
                : 'Offline'}
          </span>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section-label">Operación Diaria</div>
          {NAV_ITEMS.filter((i) => !i.adminOnly).map((item) => (
            <button
              key={item.id}
              className={`nav-item ${activeNav === item.id ? 'active' : ''}`}
              onClick={() => setActiveNav(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}

          {isAdmin && (
            <>
              <div className="nav-section-label">Administración</div>
              {NAV_ITEMS.filter((i) => i.adminOnly).map((item) => (
                <button
                  key={item.id}
                  className={`nav-item ${activeNav === item.id ? 'active' : ''}`}
                  onClick={() => setActiveNav(item.id)}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </>
          )}
        </nav>

        <div style={{ padding: 12, borderTop: '1px solid #1e293b' }}>
          <button
            className="nav-item"
            style={{ width: '100%' }}
            onClick={() => void logout()}
          >
            <LogOut size={16} />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <label style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>
              Sucursal:
            </label>
            <select
              value={activeBranchId}
              onChange={(e) => setActiveBranchId(e.target.value)}
            >
              {data.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>

            <span className={`badge ${isOnline ? 'badge-green' : 'badge-amber'}`}>
              {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
              {isOnline ? 'En línea' : 'Sin conexión (Local SQLite)'}
            </span>

            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 12,
                color: '#475569',
              }}
            >
              <input
                type="checkbox"
                checked={!isOnline}
                onChange={(e) => setOfflineSimulation(e.target.checked)}
              />
              Simular Offline
            </label>
          </div>

          <div className="topbar-right">
            {outboxCounts.pending > 0 && (
              <span className="badge badge-blue">
                {outboxCounts.pending} pendiente(s) en cola
              </span>
            )}
            {pendingDeferred > 0 && (
              <span className="badge badge-gray">
                {pendingDeferred} tarea(s) online diferida(s)
              </span>
            )}
            {outboxCounts.conflict > 0 && (
              <button
                className="btn btn-sm"
                style={{ borderColor: '#f59e0b', color: '#92400e', background: '#fef3c7' }}
                onClick={() => setConflictDrawerOpen(true)}
              >
                <AlertTriangle size={14} />
                {outboxCounts.conflict} Conflicto(s)
              </button>
            )}
            <button
              className="btn btn-primary btn-sm"
              disabled={syncing || !isOnline}
              onClick={() => void triggerSyncNow()}
            >
              <RefreshCw size={14} />
              {syncing ? 'Sincronizando...' : 'Sincronizar ahora'}
            </button>
          </div>
        </header>

        <main className="page-content">
          {bannerMessage && (
            <div
              className="alert alert-info"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
            >
              <span>{bannerMessage}</span>
              <button
                className="btn btn-sm"
                onClick={() => setBannerMessage(null)}
              >
                OK
              </button>
            </div>
          )}
          {children}
        </main>
      </div>

      <ConflictDrawer />
    </div>
  );
};
