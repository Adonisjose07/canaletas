import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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

export function splitSqlStatements(sql: string): string[] {
  const withoutComments = sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

  return withoutComments
    .split(';')
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0 && !/^PRAGMA\s+journal_mode/i.test(stmt));
}

export class NodeSqliteDb implements LocalDb {
  private readonly db: DatabaseSync;
  private readonly schemaPath: string;
  private initialized = false;
  private inTx = false;

  constructor(dbPath: string = ':memory:', schemaPath?: string) {
    this.db = new DatabaseSync(dbPath);
    if (schemaPath) {
      this.schemaPath = schemaPath;
    } else {
      const here = path.dirname(fileURLToPath(import.meta.url));
      this.schemaPath = path.resolve(
        here,
        '../../../../../packages/database/sqlite/schema.sql',
      );
    }
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    this.db.exec('PRAGMA foreign_keys = ON;');
    const baseSchema = readFileSync(this.schemaPath, 'utf8');
    this.db.exec(baseSchema);
    this.db.exec(EXTRA_LOCAL_DDL);
    this.initialized = true;
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...(params as SQLInputValue[])) as T[];
    return rows;
  }

  async execute(
    sql: string,
    params: unknown[] = [],
  ): Promise<{ changes: number }> {
    const stmt = this.db.prepare(sql);
    const res = stmt.run(...(params as SQLInputValue[]));
    return { changes: Number(res.changes ?? 0) };
  }

  async transaction<T>(fn: (db: LocalDb) => Promise<T>): Promise<T> {
    if (this.inTx) {
      return fn(this);
    }
    this.inTx = true;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(this);
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    } finally {
      this.inTx = false;
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}
