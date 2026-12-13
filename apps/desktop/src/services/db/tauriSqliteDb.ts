import Database from '@tauri-apps/plugin-sql';
import baseSchemaRaw from '../../../../../packages/database/sqlite/schema.sql?raw';
import type { LocalDb } from './types.js';

const EXTRA_LOCAL_DDL = `
CREATE TABLE IF NOT EXISTS deferred_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  job_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_deferred_jobs_status ON deferred_jobs(status, created_at);
`;

function splitStatements(sql: string): string[] {
  return sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/^PRAGMA\s+journal_mode/i.test(s));
}

export class TauriSqliteDb implements LocalDb {
  private db: Database | null = null;
  private readonly url: string;
  private writeQueue: Promise<unknown> = Promise.resolve();
  private insideTx = false;

  constructor(url: string = 'sqlite:raingutters.db') {
    this.url = url;
  }

  private enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    if (this.insideTx) {
      return task();
    }
    const next = this.writeQueue.then(task, task);
    this.writeQueue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  async init(): Promise<void> {
    if (this.db) return;
    const conn = await Database.load(this.url);
    await conn.execute('PRAGMA busy_timeout = 15000');
    await conn.execute('PRAGMA journal_mode = WAL');
    await conn.execute('PRAGMA synchronous = NORMAL');
    await conn.execute('PRAGMA foreign_keys = ON');
    for (const stmt of splitStatements(baseSchemaRaw)) {
      await conn.execute(stmt);
    }
    for (const stmt of splitStatements(EXTRA_LOCAL_DDL)) {
      await conn.execute(stmt);
    }
    this.db = conn;
  }

  private getConn(): Database {
    if (!this.db) {
      throw new Error('TauriSqliteDb not initialized');
    }
    return this.db;
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    return this.getConn().select<T[]>(sql, params);
  }

  async execute(
    sql: string,
    params: unknown[] = [],
  ): Promise<{ changes: number }> {
    return this.enqueueWrite(async () => {
      const res = await this.getConn().execute(sql, params);
      return { changes: res.rowsAffected };
    });
  }

  async transaction<T>(fn: (db: LocalDb) => Promise<T>): Promise<T> {
    // Do NOT issue BEGIN IMMEDIATE across @tauri-apps/plugin-sql's sqlx::SqlitePool:
    // pooled connections are non-sticky per execute() call and cross-connection
    // transactions trigger "(code: 5) database is locked". Serialize via async mutex instead.
    if (this.insideTx) {
      return fn(this);
    }
    return this.enqueueWrite(async () => {
      this.insideTx = true;
      try {
        return await fn(this);
      } finally {
        this.insideTx = false;
      }
    });
  }
}
