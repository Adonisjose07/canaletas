import { getPrismaClient } from '@raingutters/database';
import { seedInitialSyncChangelog } from '../modules/sync/sync.service.js';

async function main(): Promise<void> {
  const prisma = getPrismaClient();
  try {
    const result = await seedInitialSyncChangelog(prisma);
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Failed to seed initial sync_changelog:', err);
  process.exit(1);
});
