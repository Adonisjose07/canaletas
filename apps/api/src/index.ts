import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getPrismaClient } from '@raingutters/database';
import { buildApp } from './app.js';

export {
  buildApp,
  checkDatabaseHealth,
  getApiBootstrapInfo,
  validateSyncPush,
  type ApiBootstrapInfo,
} from './app.js';

async function startServer(): Promise<void> {
  const app = buildApp();
  const host = process.env.API_HOST ?? '0.0.0.0';
  const port = Number(process.env.PORT ?? 3000);

  let isShuttingDown = false;
  const shutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    app.log.info(`Received ${signal}, shutting down gracefully...`);
    try {
      await app.close();
      await getPrismaClient().$disconnect();
      process.exit(0);
    } catch (err) {
      app.log.error(err, 'Error during shutdown');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  try {
    await app.listen({ host, port });
    app.log.info(`RainGutters Cloud API listening on http://${host}:${port}`);
  } catch (err) {
    app.log.error(err, 'Failed to start RainGutters Cloud API');
    process.exit(1);
  }
}

const isEntrypoint = process.argv[1]
  ? import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
  : false;

if (isEntrypoint) {
  void startServer();
}
