import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMysqlDump } from './parser/mysqlDumpParser.js';
import { transformLegacyDump } from './transformers/transformAll.js';
import {
  type DestinationVerification,
  loadIntoSqlite,
} from './loaders/sqliteLoader.js';
import { loadIntoPostgres } from './loaders/postgresLoader.js';
import { buildReconciliationReport } from './reconciliation/reconcile.js';

interface CliArgs {
  dumpPath: string;
  mode: 'dry-run' | 'sqlite' | 'postgres';
  outPath: string;
  reportPath: string;
}

function parseArgs(argv: string[]): CliArgs {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(__dirname, '..', '..', '..');

  let dumpPath = 'c:\\Users\\PC\\Downloads\\rainozsx_raingutters.sql';
  let mode: 'dry-run' | 'sqlite' | 'postgres' = 'dry-run';
  let outPath = path.join(repoRoot, '.local', 'raingutters-migrated.sqlite');
  let reportPath = path.join(repoRoot, '.local', 'reconciliation-report.json');

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg.startsWith('--dump=')) {
      dumpPath = arg.slice('--dump='.length);
    } else if (arg === '--dump' && argv[i + 1]) {
      dumpPath = argv[++i]!;
    } else if (arg.startsWith('--mode=')) {
      const m = arg.slice('--mode='.length);
      if (m === 'dry-run' || m === 'sqlite' || m === 'postgres') mode = m;
    } else if (arg === '--mode' && argv[i + 1]) {
      const m = argv[++i]!;
      if (m === 'dry-run' || m === 'sqlite' || m === 'postgres') mode = m;
    } else if (arg.startsWith('--out=')) {
      outPath = arg.slice('--out='.length);
    } else if (arg === '--out' && argv[i + 1]) {
      outPath = argv[++i]!;
    } else if (arg.startsWith('--report=')) {
      reportPath = arg.slice('--report='.length);
    } else if (arg === '--report' && argv[i + 1]) {
      reportPath = argv[++i]!;
    }
  }

  return { dumpPath, mode, outPath, reportPath };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const schemaSqlPath = path.resolve(
    __dirname,
    '../../database/sqlite/schema.sql',
  );

  if (!fs.existsSync(args.dumpPath)) {
    throw new Error(`Dump SQL file not found: ${args.dumpPath}`);
  }

  console.log(`[1/4] Parsing SQL dump: ${args.dumpPath}`);
  const sqlContent = fs.readFileSync(args.dumpPath, 'utf8');
  const parsed = parseMysqlDump(sqlContent);
  console.log(
    `      Parsed ${parsed.tables.size} non-empty tables (${sqlContent.length} bytes).`,
  );

  console.log('[2/4] Transforming legacy records to refactored model...');
  const dataset = transformLegacyDump(parsed);

  let destVerification: DestinationVerification | null = null;
  if (args.mode === 'sqlite') {
    console.log(`[3/4] Loading into SQLite: ${args.outPath}`);
    destVerification = loadIntoSqlite(dataset, args.outPath, schemaSqlPath);
  } else if (args.mode === 'postgres') {
    console.log('[3/4] Loading idempotently into PostgreSQL via Prisma...');
    destVerification = await loadIntoPostgres(dataset);
  } else {
    console.log('[3/4] Dry-run mode: skipping database writes.');
  }

  console.log('[4/4] Running count & financial reconciliation...');
  const report = buildReconciliationReport(dataset, args.mode, destVerification);

  const absReportPath = path.resolve(args.reportPath);
  fs.mkdirSync(path.dirname(absReportPath), { recursive: true });
  fs.writeFileSync(absReportPath, JSON.stringify(report, null, 2), 'utf8');

  console.log('\n=== TABLE RECONCILIATION ===');
  for (const row of report.tableReconciliation) {
    const destLabel =
      row.destinationCount === null ? '-' : String(row.destinationCount);
    console.log(
      `  [${row.status.padEnd(9)}] ${row.entity.padEnd(25)} src=${String(row.sourceCount).padStart(5)} -> tx=${String(row.transformedCount).padStart(5)} -> dest=${destLabel.padStart(5)}${row.note ? ` (${row.note})` : ''}`,
    );
  }

  console.log('\n=== FINANCIAL RECONCILIATION ===');
  for (const fin of report.financialReconciliation) {
    console.log(
      `  [${fin.status.padEnd(7)}] ${fin.metric.padEnd(32)} src=$${fin.sourceUsd} | dest=${fin.destinationUsd === null ? '-' : `$${fin.destinationUsd}`} | diffCents=${fin.diffCents ?? '-'}`,
    );
  }

  console.log(
    `\nFK Violations: ${report.foreignKeyViolations ?? 'N/A (dry-run)'} | Warnings: ${report.warnings.length} | Passed: ${report.passed}`,
  );
  console.log(`Reconciliation JSON saved to: ${absReportPath}`);

  if (!report.passed) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[migrator] Fatal error:', err);
  process.exit(1);
});
