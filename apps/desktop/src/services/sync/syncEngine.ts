import type { SyncPullResponse } from '@raingutters/shared';
import type { AuthClient, AuthSession, FetchLike } from '../auth/authClient.js';
import type { DesktopRepository, RemoteSyncChange } from '../db/repository.js';
import type { SyncEntityTable } from '../db/types.js';

export interface SyncPushOperationResult {
  operationId: string;
  entityType: string;
  entityId: string;
  status:
    | 'APPLIED'
    | 'ALREADY_APPLIED'
    | 'CONFLICT'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'INVALID';
  serverVersion?: number;
  serverRecord?: Record<string, unknown>;
  assignedDocumentNumber?: string;
  message?: string;
}

export interface SyncRunSummary {
  pushedCount: number;
  appliedCount: number;
  conflictCount: number;
  failedCount: number;
  pulledCount: number;
  deferredProcessedCount: number;
  lastSeq: number;
  errors: string[];
}

export class SyncEngine {
  private readonly repo: DesktopRepository;
  private readonly authClient: AuthClient;
  private readonly fetchFn: FetchLike;
  private session: AuthSession | null = null;
  private onSessionUpdated?: (session: AuthSession) => void;

  constructor(params: {
    repo: DesktopRepository;
    authClient: AuthClient;
    fetchFn?: FetchLike;
    session?: AuthSession | null;
    onSessionUpdated?: (session: AuthSession) => void;
  }) {
    this.repo = params.repo;
    this.authClient = params.authClient;
    this.fetchFn = params.fetchFn ?? ((u, init) => globalThis.fetch(u, init));
    this.session = params.session ?? null;
    this.onSessionUpdated = params.onSessionUpdated;
  }

  setSession(session: AuthSession | null): void {
    this.session = session;
  }

  getSession(): AuthSession | null {
    return this.session;
  }

  private async ensureValidSession(): Promise<AuthSession> {
    if (!this.session) {
      throw new Error('No active Cloud API session');
    }
    if (Date.now() >= this.session.expiresAtMs - 30_000) {
      const refreshed = await this.authClient.refresh(this.session);
      this.session = refreshed;
      this.onSessionUpdated?.(refreshed);
    }
    return this.session;
  }

  async pushPending(): Promise<{
    pushedCount: number;
    appliedCount: number;
    conflictCount: number;
    failedCount: number;
  }> {
    const session = await this.ensureValidSession();
    const syncState = await this.repo.getSyncState();
    const deviceId = session.deviceId || syncState.deviceId;
    if (syncState.deviceId !== deviceId) {
      await this.repo.updateSyncState({ deviceId });
    }

    let pushedCount = 0;
    let appliedCount = 0;
    let conflictCount = 0;
    let failedCount = 0;

    while (true) {
      const batch = await this.repo.listPendingOutbox(200);
      if (batch.length === 0) break;

      const operations = batch.map((row) => ({
        operationId: row.operationId,
        entityType: row.entityType,
        entityId: row.entityId,
        operation: row.operation,
        ...(row.expectedVersion !== null
          ? { expectedVersion: row.expectedVersion }
          : {}),
        payload: JSON.parse(row.payloadJson) as Record<string, unknown>,
        createdAt: row.createdAt,
      }));

      const res = await this.fetchFn(`${session.apiUrl}/api/v1/sync/push`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.accessToken}`,
        },
        body: JSON.stringify({ deviceId, operations }),
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Sync push HTTP ${res.status}: ${text}`);
      }

      const data = (await res.json()) as {
        results: SyncPushOperationResult[];
        serverSeq: number;
      };

      pushedCount += batch.length;

      for (const r of data.results) {
        if (r.status === 'APPLIED' || r.status === 'ALREADY_APPLIED') {
          appliedCount++;
          if (r.entityType === 'orders' && r.assignedDocumentNumber) {
            await this.repo.applyOrderServerAssignment(
              r.entityId,
              r.assignedDocumentNumber,
              r.serverVersion ?? 1,
            );
          }
          await this.repo.markOutboxSynced(r.operationId);
        } else if (r.status === 'CONFLICT') {
          conflictCount++;
          await this.repo.markOutboxConflict(r.operationId, {
            serverVersion: r.serverVersion ?? 0,
            serverRecord: r.serverRecord ?? {},
          });
        } else {
          failedCount++;
          await this.repo.markOutboxFailed(
            r.operationId,
            r.message ?? r.status,
          );
        }
      }

      await this.repo.updateSyncState({
        lastPushAt: new Date().toISOString(),
      });

      // Avoid infinite loop if batch size didn't shrink (all failed/conflict)
      if (appliedCount === 0) break;
    }

    return { pushedCount, appliedCount, conflictCount, failedCount };
  }

  async pullChanges(): Promise<{ pulledCount: number; lastSeq: number }> {
    const session = await this.ensureValidSession();
    let syncState = await this.repo.getSyncState();
    let sinceSeq = syncState.lastSeq;
    let pulledCount = 0;

    while (true) {
      const res = await this.fetchFn(
        `${session.apiUrl}/api/v1/sync/pull?since_seq=${sinceSeq}&limit=200`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${session.accessToken}`,
          },
        },
      );

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Sync pull HTTP ${res.status}: ${text}`);
      }

      const data = (await res.json()) as SyncPullResponse;
      const numericLastSeq = Number(data.lastSeq);

      const normalizedChanges: RemoteSyncChange[] = data.changes.map((ch) => ({
        seq: Number(ch.seq),
        entityType: ch.entityType as SyncEntityTable,
        entityId: ch.entityId,
        operation: ch.operation,
        payload: ch.payload,
      }));

      if (normalizedChanges.length > 0) {
        await this.repo.applyRemoteChanges(normalizedChanges);
        pulledCount += normalizedChanges.length;
      }

      sinceSeq = numericLastSeq;
      await this.repo.updateSyncState({
        lastSeq: sinceSeq,
        lastPullAt: new Date().toISOString(),
      });

      if (!data.hasMore) break;
    }

    syncState = await this.repo.getSyncState();
    return { pulledCount, lastSeq: syncState.lastSeq };
  }

  async processDeferredJobs(): Promise<{ processedCount: number; errors: string[] }> {
    const session = await this.ensureValidSession();
    const pending = await this.repo.listDeferredJobs('PENDING');
    let processedCount = 0;
    const errors: string[] = [];

    for (const job of pending) {
      try {
        if (job.jobType === 'CREATE_STRIPE_LINK') {
          const payload = JSON.parse(job.payloadJson) as {
            successUrl?: string;
            cancelUrl?: string;
          };
          const res = await this.fetchFn(
            `${session.apiUrl}/api/v1/dumpsters/${job.targetId}/payment-link`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${session.accessToken}`,
              },
              body: JSON.stringify(payload),
            },
          );
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          await this.repo.markDeferredJobStatus(job.id, 'DONE');
          processedCount++;
        } else if (job.jobType === 'SEND_INVOICE_EMAIL') {
          // Dispatch queued email notification endpoint if configured on API
          const payload = JSON.parse(job.payloadJson) as Record<string, unknown>;
          const res = await this.fetchFn(
            `${session.apiUrl}/api/v1/orders/${job.targetId}/email`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${session.accessToken}`,
              },
              body: JSON.stringify(payload),
            },
          );
          if (res.status === 404) {
            // Endpoint optional on current API build; leave PENDING or mark FAILED safely
            await this.repo.markDeferredJobStatus(
              job.id,
              'FAILED',
              'Email dispatch endpoint not enabled on server',
            );
            errors.push(`Email job ${job.id}: endpoint not enabled`);
          } else if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          } else {
            await this.repo.markDeferredJobStatus(job.id, 'DONE');
            processedCount++;
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        await this.repo.markDeferredJobStatus(job.id, 'FAILED', msg);
        errors.push(`Job ${job.jobType}: ${msg}`);
      }
    }

    return { processedCount, errors };
  }

  async syncNow(): Promise<SyncRunSummary> {
    const pushRes = await this.pushPending();
    const pullRes = await this.pullChanges();
    const deferredRes = await this.processDeferredJobs();

    return {
      pushedCount: pushRes.pushedCount,
      appliedCount: pushRes.appliedCount,
      conflictCount: pushRes.conflictCount,
      failedCount: pushRes.failedCount,
      pulledCount: pullRes.pulledCount,
      deferredProcessedCount: deferredRes.processedCount,
      lastSeq: pullRes.lastSeq,
      errors: deferredRes.errors,
    };
  }

  async resolveConflict(
    operationId: string,
    strategy: 'KEEP_SERVER' | 'RETRY_WITH_SERVER_VERSION',
  ): Promise<SyncRunSummary | null> {
    if (strategy === 'KEEP_SERVER') {
      await this.repo.resolveConflictKeepServer(operationId);
      return null;
    }
    await this.repo.resolveConflictRetryLocal(operationId);
    return this.syncNow();
  }
}
