import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TaxCalcType,
  calculateDumpsterTotals,
  calculateOrderTotals,
  generateUuidV7,
  legacyUuid,
} from '../index.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

test('legacyUuid is deterministic per table and legacy id', () => {
  const a = legacyUuid('orders', 582);
  const b = legacyUuid('orders', 582);
  const c = legacyUuid('order_items', 582);

  assert.match(a, UUID_REGEX);
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(a[14], '5');
});

test('generateUuidV7 creates valid RFC 9562 v7 UUIDs', () => {
  const first = generateUuidV7(1700000000000);
  const second = generateUuidV7(1700000001000);

  assert.match(first, UUID_REGEX);
  assert.match(second, UUID_REGEX);
  assert.equal(first[14], '7');
  assert.ok(first < second);
});

test('calculateOrderTotals computes percentage tax and optional card fee', () => {
  const res = calculateOrderTotals({
    subtotal: 219.7,
    taxType: TaxCalcType.PERCENTAGE,
    taxValue: 10.25,
    deliveryFee: 60,
  });

  assert.equal(res.subtotal, 219.7);
  assert.equal(res.taxAmount, 22.52);
  assert.equal(res.deliveryFee, 60);
  assert.equal(res.grandTotal, 302.22);
});

test('calculateDumpsterTotals computes extra tons and 3% fee when enabled', () => {
  const res = calculateDumpsterTotals({
    trailerServicePrice: 300,
    totalTons: 1.5,
    baseTonsIncluded: null,
    extraTonRate: 80,
    hasFeeIncluded: true,
    feePercent: 3,
  });

  assert.equal(res.extraTons, 1.5);
  assert.equal(res.baseSubtotal, 420);
  assert.equal(res.feeAmount, 12.6);
  assert.equal(res.totalAmount, 432.6);
});
