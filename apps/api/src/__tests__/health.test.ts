import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../app.js';

test('GET /health returns 200 ok payload', async () => {
  const app = buildApp();
  try {
    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      status: string;
      service: string;
      version: string;
      uptimeSeconds: number;
      timestamp: string;
    };
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'raingutters-cloud-api');
    assert.equal(body.version, '0.1.0');
    assert.equal(typeof body.uptimeSeconds, 'number');
    assert.ok(Date.parse(body.timestamp) > 0);
  } finally {
    await app.close();
  }
});

test('GET /api/v1/info returns bootstrap metadata', async () => {
  const app = buildApp();
  try {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/info',
    });

    assert.equal(response.statusCode, 200);
    const body = response.json() as {
      service: string;
      supportedRoles: string[];
      syncSchemaReady: boolean;
      nodeEnv: string;
    };
    assert.equal(body.service, 'raingutters-cloud-api');
    assert.equal(body.syncSchemaReady, true);
    assert.deepEqual(body.supportedRoles, [
      'SUPER_ADMIN',
      'ADMIN',
      'SALES',
      'CUSTOMER',
    ]);
  } finally {
    await app.close();
  }
});
