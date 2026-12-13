import React, { useState } from 'react';
import { UserRole } from '@raingutters/shared';
import { useApp } from '../context/AppContext.js';

export const LoginPage: React.FC = () => {
  const { loginOnline, enterOfflineDemo } = useApp();
  const [apiUrl, setApiUrl] = useState('http://localhost:3000');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [deviceName, setDeviceName] = useState('Caja-Windows-01');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await loginOnline({ apiUrl, identifier, password, deviceName });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-screen">
      <div className="login-card">
        <div style={{ marginBottom: 18 }}>
          <h1 style={{ margin: '0 0 4px', fontSize: 22 }}>RainGutters Admin</h1>
          <div style={{ color: '#475569', fontSize: 13 }}>
            Escritorio Windows Offline-First + Cloud Sync
          </div>
        </div>

        {error && <div className="alert alert-danger">{error}</div>}

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="field" style={{ marginBottom: 12 }}>
            <label>Cloud API URL</label>
            <input
              type="url"
              required
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              placeholder="https://api.tudominio.com"
            />
          </div>

          <div className="field" style={{ marginBottom: 12 }}>
            <label>Usuario o Email</label>
            <input
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="admin o correo"
            />
          </div>

          <div className="field" style={{ marginBottom: 12 }}>
            <label>Contraseña</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <div className="field" style={{ marginBottom: 16 }}>
            <label>Nombre de este equipo (Device ID)</label>
            <input
              type="text"
              required
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', justifyContent: 'center', marginBottom: 10 }}
            disabled={loading}
          >
            {loading ? 'Conectando...' : 'Iniciar sesión y sincronizar'}
          </button>
        </form>

        <div
          style={{
            borderTop: '1px solid #e2e8f0',
            paddingTop: 12,
            marginTop: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ fontSize: 12, color: '#64748b' }}>
            Sin servidor Cloud conectado? Prueba el entorno local offline:
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => void enterOfflineDemo(UserRole.ADMIN)}
            >
              Demo Local (Admin)
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => void enterOfflineDemo(UserRole.SALES)}
            >
              Demo Local (Sales)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
