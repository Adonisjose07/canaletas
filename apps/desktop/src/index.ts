import { SyncOperation, generateUuidV7 } from '@raingutters/shared';

export interface DesktopSyncScaffoldInfo {
  appName: string;
  deviceIdExample: string;
  supportedSyncOperations: readonly string[];
}

export function getDesktopSyncScaffoldInfo(): DesktopSyncScaffoldInfo {
  return {
    appName: 'RainGutters Admin Desktop',
    deviceIdExample: generateUuidV7(),
    supportedSyncOperations: Object.values(SyncOperation),
  };
}
