import { PrismaClient } from '@prisma/client';

export { PrismaClient } from '@prisma/client';
export * from '@prisma/client';

let sharedClient: PrismaClient | undefined;

export function getPrismaClient(): PrismaClient {
  if (!sharedClient) {
    sharedClient = new PrismaClient();
  }
  return sharedClient;
}
