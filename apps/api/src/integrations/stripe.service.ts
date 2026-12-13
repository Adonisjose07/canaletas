import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@raingutters/database';
import {
  DumpsterPaymentStatus,
  SyncOperation,
  generateUuidV7,
} from '@raingutters/shared';
import { getEnvConfig } from '../config/env.js';
import { recordChangelog } from '../modules/sync/sync.service.js';

export interface CreateDumpsterCheckoutInput {
  dumpsterId: string;
  address: string;
  amountCents: number;
  customerEmail?: string | null;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSessionResult {
  sessionId: string;
  url: string;
  mode: 'live' | 'dry_run';
}

export interface StripeService {
  createDumpsterCheckoutSession: (
    input: CreateDumpsterCheckoutInput,
  ) => Promise<CheckoutSessionResult>;
}

export function createStripeService(secretOverride?: string): StripeService {
  const cfg = getEnvConfig();
  const secretKey = secretOverride ?? cfg.stripeSecretKey;

  return {
    async createDumpsterCheckoutSession(
      input: CreateDumpsterCheckoutInput,
    ): Promise<CheckoutSessionResult> {
      if (!secretKey) {
        const sessionId = `cs_dry_run_${input.dumpsterId.slice(0, 8)}`;
        return {
          sessionId,
          url: `https://checkout.stripe.com/c/pay/${sessionId}`,
          mode: 'dry_run',
        };
      }

      const params = new URLSearchParams();
      params.set('mode', 'payment');
      params.set('success_url', input.successUrl);
      params.set('cancel_url', input.cancelUrl);
      params.set('line_items[0][price_data][currency]', 'usd');
      params.set('line_items[0][price_data][unit_amount]', String(input.amountCents));
      params.set(
        'line_items[0][price_data][product_data][name]',
        `Dumpster Service - ${input.address}`,
      );
      params.set('line_items[0][quantity]', '1');
      params.set('metadata[dumpsterId]', input.dumpsterId);
      if (input.customerEmail) {
        params.set('customer_email', input.customerEmail);
      }

      const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });

      if (!response.ok) {
        const errBody = await response.text();
        throw new Error(
          `Stripe API failed (${response.status}): ${errBody.slice(0, 200)}`,
        );
      }

      const json = (await response.json()) as { id: string; url: string };
      return {
        sessionId: json.id,
        url: json.url,
        mode: 'live',
      };
    },
  };
}

export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string,
  toleranceSeconds = 300,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!signatureHeader || !secret) return false;

  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of signatureHeader.split(',')) {
    const [key, value] = part.split('=');
    if (!key || !value) continue;
    if (key.trim() === 't') {
      const parsed = Number.parseInt(value.trim(), 10);
      if (Number.isFinite(parsed)) timestamp = parsed;
    } else if (key.trim() === 'v1') {
      signatures.push(value.trim());
    }
  }

  if (timestamp === null || signatures.length === 0) {
    return false;
  }

  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    return false;
  }

  const signedPayload = `${timestamp}.${rawBody}`;
  const expectedHex = createHmac('sha256', secret)
    .update(signedPayload, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  for (const sig of signatures) {
    if (!/^[0-9a-f]+$/i.test(sig)) continue;
    const sigBuf = Buffer.from(sig, 'hex');
    if (
      sigBuf.length === expectedBuf.length &&
      timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return true;
    }
  }

  return false;
}

export function registerStripeWebhookRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
): void {
  const cfg = getEnvConfig();

  app.post(
    '/api/v1/webhooks/stripe',
    {
      config: { rawBody: true },
    },
    async (request, reply) => {
      const webhookSecret = cfg.stripeWebhookSecret;
      if (!webhookSecret) {
        return reply.status(503).send({
          error: 'STRIPE_WEBHOOK_UNCONFIGURED',
          message: 'STRIPE_WEBHOOK_SECRET is not configured on the server',
        });
      }

      const rawBody =
        typeof request.body === 'string'
          ? request.body
          : JSON.stringify(request.body ?? {});
      const sigHeader = request.headers['stripe-signature'];
      const headerValue = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;

      if (!verifyStripeWebhookSignature(rawBody, headerValue, webhookSecret)) {
        return reply.status(400).send({
          error: 'INVALID_STRIPE_SIGNATURE',
          message: 'Stripe webhook signature verification failed',
        });
      }

      const event = (
        typeof request.body === 'string'
          ? JSON.parse(request.body)
          : request.body
      ) as {
        type?: string;
        data?: {
          object?: {
            id?: string;
            metadata?: { dumpsterId?: string };
          };
        };
      };

      if (event.type === 'checkout.session.completed') {
        const dumpsterId = event.data?.object?.metadata?.dumpsterId;
        if (dumpsterId) {
          const existing = await prisma.dumpsterService.findUnique({
            where: { id: dumpsterId },
          });

          if (existing && existing.deletedAt === null) {
            await prisma.$transaction(async (tx) => {
              const updated = await tx.dumpsterService.update({
                where: { id: dumpsterId },
                data: {
                  paymentStatus: DumpsterPaymentStatus.PAID,
                  version: existing.version + 1,
                },
              });
              await recordChangelog(tx, {
                entityType: 'dumpster_services',
                entityId: updated.id,
                operation: SyncOperation.UPSERT,
                payload: updated as unknown as Record<string, unknown>,
                originDeviceId: null,
              });
              await tx.auditLog.create({
                data: {
                  id: generateUuidV7(),
                  action: 'STRIPE_DUMPSTER_PAID',
                  entityType: 'dumpster_services',
                  entityId: updated.id,
                },
              });
            });
          }
        }
      }

      return reply.status(200).send({ received: true });
    },
  );
}
