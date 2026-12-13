import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { UserRole } from '@raingutters/shared';
import { AuthClient, type AuthSession } from '../services/auth/authClient.js';
import { BrowserDemoRepository } from '../services/db/browserStoreDb.js';
import { SqliteRepository, type DesktopRepository } from '../services/db/repository.js';
import { TauriSqliteDb } from '../services/db/tauriSqliteDb.js';
import type {
  AppSettingEntity,
  AppointmentEntity,
  AttributeEntity,
  AttributeValueEntity,
  BranchEntity,
  CategoryEntity,
  ConflictDetail,
  DeferredJobRow,
  DeliveryEntity,
  DumpsterServiceEntity,
  OrderEntity,
  OrderItemEntity,
  ProductAttributeValueEntity,
  ProductEntity,
  ProductMediaEntity,
  StockItemEntity,
  StockMovementEntity,
  SyncOutboxRow,
  SyncStateRow,
  UserEntity,
  WorkerLocationEntity,
} from '../services/db/types.js';
import { SyncEngine, type SyncRunSummary } from '../services/sync/syncEngine.js';

export type NavSection =
  | 'dashboard'
  | 'pos'
  | 'orders'
  | 'estimates'
  | 'preferred'
  | 'catalog'
  | 'inventory'
  | 'deliveries'
  | 'dumpsters'
  | 'appointments'
  | 'users';

export interface DesktopDataSnapshot {
  users: UserEntity[];
  workerLocations: WorkerLocationEntity[];
  branches: BranchEntity[];
  appSettings: AppSettingEntity | null;
  categories: CategoryEntity[];
  products: ProductEntity[];
  attributes: AttributeEntity[];
  attributeValues: AttributeValueEntity[];
  productAttributeValues: ProductAttributeValueEntity[];
  productMedia: ProductMediaEntity[];
  stockItems: StockItemEntity[];
  stockMovements: StockMovementEntity[];
  orders: OrderEntity[];
  orderItems: OrderItemEntity[];
  deliveries: DeliveryEntity[];
  dumpsterServices: DumpsterServiceEntity[];
  appointments: AppointmentEntity[];
}

export interface AppContextValue {
  ready: boolean;
  repo: DesktopRepository;
  syncEngine: SyncEngine;
  session: AuthSession | null;
  isDemoMode: boolean;
  currentRole: UserRole | string;
  currentUserId: string | null;
  activeNav: NavSection;
  setActiveNav: (nav: NavSection) => void;
  activeBranchId: string;
  setActiveBranchId: (id: string) => void;
  isOnline: boolean;
  setOfflineSimulation: (offline: boolean) => void;
  syncing: boolean;
  lastSyncSummary: SyncRunSummary | null;
  syncState: SyncStateRow | null;
  outboxCounts: { pending: number; conflict: number; failed: number };
  outboxRows: SyncOutboxRow[];
  conflicts: ConflictDetail[];
  deferredJobs: DeferredJobRow[];
  data: DesktopDataSnapshot;
  bannerMessage: string | null;
  setBannerMessage: (msg: string | null) => void;
  conflictDrawerOpen: boolean;
  setConflictDrawerOpen: (open: boolean) => void;
  refreshLocalData: () => Promise<void>;
  loginOnline: (params: {
    apiUrl: string;
    identifier: string;
    password: string;
    deviceName: string;
  }) => Promise<void>;
  enterOfflineDemo: (role?: UserRole) => Promise<void>;
  logout: () => Promise<void>;
  triggerSyncNow: () => Promise<SyncRunSummary | null>;
  resolveConflict: (
    operationId: string,
    strategy: 'KEEP_SERVER' | 'RETRY_WITH_SERVER_VERSION',
  ) => Promise<void>;
}

const EMPTY_DATA: DesktopDataSnapshot = {
  users: [],
  workerLocations: [],
  branches: [],
  appSettings: null,
  categories: [],
  products: [],
  attributes: [],
  attributeValues: [],
  productAttributeValues: [],
  productMedia: [],
  stockItems: [],
  stockMovements: [],
  orders: [],
  orderItems: [],
  deliveries: [],
  dumpsterServices: [],
  appointments: [],
};

const SESSION_STORAGE_KEY = 'raingutters_desktop_session_v1';

function createRepository(): DesktopRepository {
  const isTauri =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as Record<string, unknown>).__TAURI_INTERNALS__);
  if (isTauri) {
    return new SqliteRepository(new TauriSqliteDb('sqlite:raingutters.db'));
  }
  return new BrowserDemoRepository();
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const repo = useMemo(() => createRepository(), []);
  const authClient = useMemo(() => new AuthClient(), []);
  const [session, setSession] = useState<AuthSession | null>(() => {
    try {
      const raw = window.localStorage?.getItem(SESSION_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as AuthSession) : null;
    } catch {
      return null;
    }
  });
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoRole, setDemoRole] = useState<UserRole>(UserRole.ADMIN);

  const syncEngine = useMemo(
    () =>
      new SyncEngine({
        repo,
        authClient,
        session,
        onSessionUpdated: (updated) => {
          setSession(updated);
          window.localStorage?.setItem(
            SESSION_STORAGE_KEY,
            JSON.stringify(updated),
          );
        },
      }),
    [repo, authClient],
  );

  useEffect(() => {
    syncEngine.setSession(session);
  }, [syncEngine, session]);

  const [ready, setReady] = useState(false);
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [activeBranchId, setActiveBranchId] = useState<string>('');
  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [offlineSimulation, setOfflineSimulation] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncSummary, setLastSyncSummary] = useState<SyncRunSummary | null>(
    null,
  );
  const [syncState, setSyncState] = useState<SyncStateRow | null>(null);
  const [outboxCounts, setOutboxCounts] = useState({
    pending: 0,
    conflict: 0,
    failed: 0,
  });
  const [outboxRows, setOutboxRows] = useState<SyncOutboxRow[]>([]);
  const [conflicts, setConflicts] = useState<ConflictDetail[]>([]);
  const [deferredJobs, setDeferredJobs] = useState<DeferredJobRow[]>([]);
  const [data, setData] = useState<DesktopDataSnapshot>(EMPTY_DATA);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [conflictDrawerOpen, setConflictDrawerOpen] = useState(false);

  const isOnline = browserOnline && !offlineSimulation;

  const refreshLocalData = useCallback(async () => {
    const [
      users,
      workerLocations,
      branches,
      settingsList,
      categories,
      products,
      attributes,
      attributeValues,
      productAttributeValues,
      productMedia,
      stockItems,
      stockMovements,
      orders,
      orderItems,
      deliveries,
      dumpsterServices,
      appointments,
      stateRow,
      counts,
      allOutbox,
      conflictList,
      deferred,
    ] = await Promise.all([
      repo.listEntities<UserEntity>('users'),
      repo.listEntities<WorkerLocationEntity>('worker_locations'),
      repo.listEntities<BranchEntity>('branches'),
      repo.listEntities<AppSettingEntity>('app_settings'),
      repo.listEntities<CategoryEntity>('categories'),
      repo.listEntities<ProductEntity>('products'),
      repo.listEntities<AttributeEntity>('attributes'),
      repo.listEntities<AttributeValueEntity>('attribute_values'),
      repo.listEntities<ProductAttributeValueEntity>('product_attribute_values'),
      repo.listEntities<ProductMediaEntity>('product_media'),
      repo.listEntities<StockItemEntity>('stock_items'),
      repo.listEntities<StockMovementEntity>('stock_movements'),
      repo.listEntities<OrderEntity>('orders'),
      repo.listEntities<OrderItemEntity>('order_items'),
      repo.listEntities<DeliveryEntity>('deliveries'),
      repo.listEntities<DumpsterServiceEntity>('dumpster_services'),
      repo.listEntities<AppointmentEntity>('appointments'),
      repo.getSyncState(),
      repo.getOutboxCounts(),
      repo.listOutboxByStatus(),
      repo.listConflicts(),
      repo.listDeferredJobs(),
    ]);

    const appSettings = settingsList[0] ?? null;
    setData({
      users,
      workerLocations,
      branches,
      appSettings,
      categories: [...categories].sort((a, b) => a.sortOrder - b.sortOrder),
      products: [...products].sort(
        (a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999),
      ),
      attributes,
      attributeValues: [...attributeValues].sort(
        (a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999),
      ),
      productAttributeValues,
      productMedia,
      stockItems,
      stockMovements,
      orders,
      orderItems,
      deliveries,
      dumpsterServices,
      appointments,
    });
    setSyncState(stateRow);
    setOutboxCounts(counts);
    setOutboxRows(allOutbox);
    setConflicts(conflictList);
    setDeferredJobs(deferred);

    setActiveBranchId((prev) => {
      if (prev && branches.some((b) => b.id === prev)) return prev;
      if (appSettings?.defaultBranchId) return appSettings.defaultBranchId;
      return branches[0]?.id ?? '';
    });
  }, [repo]);

  useEffect(() => {
    void (async () => {
      await repo.init(session?.deviceId);
      await refreshLocalData();
      setReady(true);
    })();
  }, [repo, refreshLocalData, session?.deviceId]);

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const triggerSyncNow = useCallback(async () => {
    if (!isOnline) {
      setBannerMessage('Sin conexión: los cambios quedan guardados en SQLite local (sync_outbox).');
      return null;
    }
    if (!session) {
      setBannerMessage('Modo local demo activo (conéctate con tu Cloud API URL para sincronizar).');
      return null;
    }
    setSyncing(true);
    try {
      const summary = await syncEngine.syncNow();
      setLastSyncSummary(summary);
      await refreshLocalData();
      if (summary.conflictCount > 0) {
        setConflictDrawerOpen(true);
        setBannerMessage(`Sincronización completada con ${summary.conflictCount} conflicto(s) pendiente(s).`);
      } else {
        setBannerMessage(
          `Sincronizado: ${summary.appliedCount} enviados, ${summary.pulledCount} recibidos (seq #${summary.lastSeq}).`,
        );
      }
      return summary;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setBannerMessage(`Error al sincronizar: ${msg}`);
      return null;
    } finally {
      setSyncing(false);
    }
  }, [isOnline, session, syncEngine, refreshLocalData]);

  const loginOnline = useCallback(
    async (params: {
      apiUrl: string;
      identifier: string;
      password: string;
      deviceName: string;
    }) => {
      const nextSession = await authClient.login(params.apiUrl, {
        identifier: params.identifier,
        password: params.password,
        deviceName: params.deviceName,
        platform: 'windows',
        appVersion: '0.1.0',
      });
      await repo.updateSyncState({ deviceId: nextSession.deviceId });
      setSession(nextSession);
      setIsDemoMode(false);
      syncEngine.setSession(nextSession);
      window.localStorage?.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify(nextSession),
      );
      setSyncing(true);
      try {
        const summary = await syncEngine.syncNow();
        setLastSyncSummary(summary);
      } finally {
        setSyncing(false);
        await refreshLocalData();
      }
    },
    [authClient, repo, syncEngine, refreshLocalData],
  );

  const enterOfflineDemo = useCallback(
    async (role: UserRole = UserRole.ADMIN) => {
      setDemoRole(role);
      setIsDemoMode(true);
      setSession(null);
      await refreshLocalData();
    },
    [refreshLocalData],
  );

  const logout = useCallback(async () => {
    if (session) {
      await authClient.logout(session);
    }
    window.localStorage?.removeItem(SESSION_STORAGE_KEY);
    setSession(null);
    setIsDemoMode(false);
    syncEngine.setSession(null);
  }, [authClient, session, syncEngine]);

  const resolveConflict = useCallback(
    async (
      operationId: string,
      strategy: 'KEEP_SERVER' | 'RETRY_WITH_SERVER_VERSION',
    ) => {
      setSyncing(true);
      try {
        await syncEngine.resolveConflict(operationId, strategy);
        await refreshLocalData();
      } finally {
        setSyncing(false);
      }
    },
    [syncEngine, refreshLocalData],
  );

  const currentRole = session?.user.role ?? demoRole;
  const currentUserId = session?.user.id ?? data.users[0]?.id ?? null;

  const value: AppContextValue = {
    ready,
    repo,
    syncEngine,
    session,
    isDemoMode,
    currentRole,
    currentUserId,
    activeNav,
    setActiveNav,
    activeBranchId,
    setActiveBranchId,
    isOnline,
    setOfflineSimulation,
    syncing,
    lastSyncSummary,
    syncState,
    outboxCounts,
    outboxRows,
    conflicts,
    deferredJobs,
    data,
    bannerMessage,
    setBannerMessage,
    conflictDrawerOpen,
    setConflictDrawerOpen,
    refreshLocalData,
    loginOnline,
    enterOfflineDemo,
    logout,
    triggerSyncNow,
    resolveConflict,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
