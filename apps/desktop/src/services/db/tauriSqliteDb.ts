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

  constructor(url: string = 'sqlite:raingutters.db') {
    this.url = url;
  }

  async init(): Promise<void> {
    if (this.db) return;
    const conn = await Database.load(this.url);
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
    const res = await this.getConn().execute(sql, params);
    return { changes: res.rowsAffected };
  }

  async transaction<T>(fn: (db: LocalDb) => Promise<T>): Promise<T> {
    const conn = this.getConn();
    await conn.execute('BEGIN IMMEDIATE');
    try {
      const result = await fn(this);
      await conn.execute('COMMIT');
      return result;
    } catch (err) {
      await conn.execute('ROLLBACK');
      throw err;
    }
  }
}
