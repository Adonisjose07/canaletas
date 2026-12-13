import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { getPrismaClient, type PrismaClient } from '@raingutters/database';
import {
  UserRole,
  syncPushPayloadSchema,
  type SyncPushPayload,
} from '@raingutters/shared';
import { ZodError } from 'zod';
import { getEnvConfig } from './config/env.js';
import {
  createResendService,
  type ResendService,
} from './integrations/resend.service.js';
import {
  createStripeService,
  registerStripeWebhookRoutes,
  type StripeService,
} from './integrations/stripe.service.js';
import { registerAuthRoutes } from './modules/auth/auth.routes.js';
import { registerBranchRoutes } from './modules/branches/branches.routes.js';
import { registerCatalogRoutes } from './modules/catalog/catalog.routes.js';
import { registerInventoryRoutes } from './modules/inventory/inventory.routes.js';
import { registerOperationsRoutes } from './modules/operations/operations.routes.js';
import { registerOrderRoutes } from './modules/orders/orders.routes.js';
import { registerSettingsRoutes } from './modules/settings/settings.routes.js';
import { registerSyncRoutes } from './modules/sync/sync.routes.js';

export interface ApiBootstrapInfo {
  service: string;
  version: string;
  supportedRoles: readonly string[];
  syncSchemaReady: boolean;
}

export interface AppDependencies {
  prisma: PrismaClient;
  resend: ResendService;
  stripe: StripeService;
}

export function getApiBootstrapInfo(): ApiBootstrapInfo {
  return {
    service: 'raingutters-cloud-api',
    version: '0.1.0',
    supportedRoles: Object.values(UserRole),
    syncSchemaReady: Boolean(syncPushPayloadSchema),
  };
}

export function validateSyncPush(input: unknown): SyncPushPayload {
  return syncPushPayloadSchema.parse(input);
}

export async function checkDatabaseHealth(
  prismaClient: PrismaClient = getPrismaClient(),
): Promise<boolean> {
  await prismaClient.$queryRaw`SELECT 1`;
  return true;
}

export function buildApp(deps?: Partial<AppDependencies>): FastifyInstance {
  const cfg = getEnvConfig();
  const prisma = deps?.prisma ?? getPrismaClient();
  const resend = deps?.resend ?? createResendService();
  const stripe = deps?.stripe ?? createStripeService();

  // Keep resend attached for future notification endpoints & testing hooks
  void resend;

  const app = Fastify({
    logger: cfg.nodeEnv !== 'test',
  });

  app.register(helmet, {
    contentSecurityPolicy: false,
  });

  const corsOrigin =
    cfg.corsOrigin === '*'
      ? true
      : cfg.corsOrigin.split(',').map((origin) => origin.trim());

  app.register(cors, {
    origin: corsOrigin,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  app.register(rateLimit, {
    global: true,
    max: 120,
    timeWindow: '1 minute',
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ZodError) {
      return reply.status(400).send({
        error: 'VALIDATION_ERROR',
        message: 'Invalid request payload',
        issues: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    const fastifyErr = error as { statusCode?: number; code?: string; message?: string };
    const statusCode =
      fastifyErr.statusCode && fastifyErr.statusCode >= 400
        ? fastifyErr.statusCode
        : 500;

    if (statusCode === 500 && cfg.nodeEnv === 'production') {
      app.log.error(error, 'Unhandled internal server error');
      return reply.status(500).send({
        error: 'INTERNAL_SERVER_ERROR',
        message: 'Unexpected server error',
      });
    }

    return reply.status(statusCode).send({
      error: fastifyErr.code ?? 'REQUEST_ERROR',
      message: fastifyErr.message ?? 'Request failed',
    });
  });

  // Health & Bootstrap
  app.get('/health', async () => {
    return {
      status: 'ok',
      service: 'raingutters-cloud-api',
      version: '0.1.0',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  });

  app.get('/health/ready', async (_request, reply) => {
    try {
      await checkDatabaseHealth(prisma);
      return reply.status(200).send({
        status: 'ready',
        database: 'connected',
      });
    } catch {
      return reply.status(503).send({
        status: 'degraded',
        database: 'disconnected',
      });
    }
  });

  app.get('/api/v1/info', async () => {
    return {
      ...getApiBootstrapInfo(),
      nodeEnv: cfg.nodeEnv,
    };
  });

  // Modules
  registerAuthRoutes(app, prisma);
  registerSyncRoutes(app, prisma);
  registerBranchRoutes(app, prisma);
  registerSettingsRoutes(app, prisma);
  registerCatalogRoutes(app, prisma);
  registerInventoryRoutes(app, prisma);
  registerOrderRoutes(app, prisma);
  registerOperationsRoutes(app, prisma, stripe);

  // Raw-body isolated scope for Stripe webhook HMAC verification
  app.register(async (webhookScope) => {
    webhookScope.addContentTypeParser(
      'application/json',
      { parseAs: 'string' },
      (_req, body, done) => {
        done(null, body);
      },
    );
    registerStripeWebhookRoutes(webhookScope, prisma);
  });

  return app;
}
