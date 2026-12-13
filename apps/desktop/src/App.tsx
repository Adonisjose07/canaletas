import React from 'react';
import { AppProvider, useApp } from './context/AppContext.js';
import { AppShell } from './components/AppShell.js';
import { AppointmentsAndMapPage } from './pages/AppointmentsAndMapPage.js';
import { CatalogPage } from './pages/CatalogPage.js';
import { DashboardPage } from './pages/DashboardPage.js';
import { DeliveriesPage } from './pages/DeliveriesPage.js';
import { DumpstersPage } from './pages/DumpstersPage.js';
import { EstimatesPage } from './pages/EstimatesPage.js';
import { InventoryPage } from './pages/InventoryPage.js';
import { LoginPage } from './pages/LoginPage.js';
import { OrdersPage } from './pages/OrdersPage.js';
import { PosInvoicePage } from './pages/PosInvoicePage.js';
import { PreferredSalesPage } from './pages/PreferredSalesPage.js';
import { UsersAndSettingsPage } from './pages/UsersAndSettingsPage.js';

const ActiveView: React.FC = () => {
  const { ready, session, isDemoMode, activeNav } = useApp();

  if (!ready) {
    return (
      <div style={{ padding: 40, textAlign: 'center' }}>
        Inicializando base de datos SQLite local...
      </div>
    );
  }

  if (!session && !isDemoMode) {
    return <LoginPage />;
  }

  let page: React.ReactNode;
  switch (activeNav) {
    case 'pos':
      page = <PosInvoicePage />;
      break;
    case 'orders':
      page = <OrdersPage />;
      break;
    case 'estimates':
      page = <EstimatesPage />;
      break;
    case 'preferred':
      page = <PreferredSalesPage />;
      break;
    case 'catalog':
      page = <CatalogPage />;
      break;
    case 'inventory':
      page = <InventoryPage />;
      break;
    case 'deliveries':
      page = <DeliveriesPage />;
      break;
    case 'dumpsters':
      page = <DumpstersPage />;
      break;
    case 'appointments':
      page = <AppointmentsAndMapPage />;
      break;
    case 'users':
      page = <UsersAndSettingsPage />;
      break;
    case 'dashboard':
    default:
      page = <DashboardPage />;
      break;
  }

  return <AppShell>{page}</AppShell>;
};

export const App: React.FC = () => {
  return (
    <AppProvider>
      <ActiveView />
    </AppProvider>
  );
};
