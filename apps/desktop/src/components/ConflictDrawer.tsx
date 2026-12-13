import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useApp } from '../context/AppContext.js';

export const ConflictDrawer: React.FC = () => {
  const {
    conflictDrawerOpen,
    setConflictDrawerOpen,
    conflicts,
    resolveConflict,
    syncing,
  } = useApp();

  if (!conflictDrawerOpen) return null;

  return (
    <div className="modal-backdrop">
      <div className="modal-panel">
        <div className="page-header">
          <h1 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={20} color="#d97706" />
            Conflictos de Sincronización ({conflicts.length})
          </h1>
          <button
            className="btn btn-sm"
            onClick={() => setConflictDrawerOpen(false)}
          >
            <X size={16} /> Cerrar
          </button>
        </div>

        {conflicts.length === 0 ? (
          <div className="alert alert-info">
            No hay conflictos pendientes. Todos los registros están reconciliados.
          </div>
        ) : (
          conflicts.map((c) => (
            <div key={c.operationId} className="card">
              <div style={{ marginBottom: 8, fontWeight: 600 }}>
                Tabla: <code>{c.entityType}</code> — ID:{' '}
                <code>{c.entityId.slice(0, 8)}</code>
              </div>
              <div style={{ fontSize: 12, color: '#475569', marginBottom: 10 }}>
                Versión esperada local: <strong>v{c.expectedVersion ?? '?'}</strong> |
                Versión actual servidor: <strong>v{c.serverVersion}</strong>
              </div>
              <div className="form-grid" style={{ marginBottom: 12 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>
                    Tu cambio local (Outbox)
                  </label>
                  <pre
                    style={{
                      background: '#f8fafc',
                      padding: 8,
                      borderRadius: 6,
                      fontSize: 11,
                      maxHeight: 160,
                      overflow: 'auto',
                    }}
                  >
                    {JSON.stringify(c.localPayload, null, 2)}
                  </pre>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>
                    Registro en Servidor (Cloud)
                  </label>
                  <pre
                    style={{
                      background: '#f8fafc',
                      padding: 8,
                      borderRadius: 6,
                      fontSize: 11,
                      maxHeight: 160,
                      overflow: 'auto',
                    }}
                  >
                    {JSON.stringify(c.serverRecord, null, 2)}
                  </pre>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  className="btn btn-sm"
                  disabled={syncing}
                  onClick={() => void resolveConflict(c.operationId, 'KEEP_SERVER')}
                >
                  Conservar versión del servidor
                </button>
                <button
                  className="btn btn-primary btn-sm"
                  disabled={syncing}
                  onClick={() =>
                    void resolveConflict(c.operationId, 'RETRY_WITH_SERVER_VERSION')
                  }
                >
                  Reintentar sobrescribiendo con mi cambio
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
