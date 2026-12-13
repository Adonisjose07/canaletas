import { createHmac } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createResendService } from '../integrations/resend.service.js';
import {
  createStripeService,
  verifyStripeWebhookSignature,
} from '../integrations/stripe.service.js';

test('verifyStripeWebhookSignature validates valid HMAC-SHA256 signature and rejects tampered payloads or expired timestamps', () => {
  const secret = 'whsec_test_secret_12345';
  const payload = JSON.stringify({
    id: 'evt_test_1',
    type: 'checkout.session.completed',
    data: { object: { metadata: { dumpsterId: 'abc' } } },
  });
  const ts = 1790000000;
  const sig = createHmac('sha256', secret)
    .update(`${ts}.${payload}`, 'utf8')
    .digest('hex');

  const validHeader = `t=${ts},v1=${sig}`;

  assert.equal(
    verifyStripeWebhookSignature(payload, validHeader, secret, 300, ts + 10),
    true,
  );

  // Tampered payload fails
  assert.equal(
    verifyStripeWebhookSignature(
      `${payload} `,
      validHeader,
      secret,
      300,
      ts + 10,
    ),
    false,
  );

  // Expired timestamp fails
  assert.equal(
    verifyStripeWebhookSignature(payload, validHeader, secret, 300, ts + 500),
    false,
  );
});

test('Resend and Stripe adapters run safely in dry-run mode when API keys are omitted', async () => {
  const resend = createResendService('');
  const emailRes = await resend.sendEmail({
    to: 'customer@example.com',
    subject: 'Estimate #100',
    html: '<p>Attached estimate</p>',
  });
  assert.equal(emailRes.mode, 'dry_run');
  assert.ok(emailRes.id.startsWith('dry-run-'));

  const stripe = createStripeService('');
  const session = await stripe.createDumpsterCheckoutSession({
    dumpsterId: '12345678-0000-0000-0000-000000000000',
    address: '2047 W 63rd St',
    amountCents: 39000,
    successUrl: 'https://example.com/ok',
    cancelUrl: 'https://example.com/cancel',
  });
  assert.equal(session.mode, 'dry_run');
  assert.ok(session.url.includes('cs_dry_run_'));
});
