import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { legacyUuid } from '@raingutters/shared';
import {
  generateInventoryStockExcelBuffer,
  generateOrderExcelBuffer,
  parseInventoryStockExcelBuffer,
} from '../services/export/excelExporter.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const templatesDir = path.resolve(here, '../../public/templates');

test('generateOrderExcelBuffer fills exact legacy cell coordinates from template-invoice.xlsx', async () => {
  const tplBytes = readFileSync(path.join(templatesDir, 'template-invoice.xlsx'));

  const outBytes = await generateOrderExcelBuffer({
    templateBuffer: tplBytes,
    order: {
      documentNumber: 'INV-TEST-0582',
      documentType: 'INVOICE',
      createdAt: '2026-12-13T12:00:00.000Z',
      billingFirstName: 'Synthetic',
      billingLastName: 'Contractor',
      billingAddress: '100 Example Ave',
      billingAddress2: 'Suite B',
      billingPostcode: '60629',
      billingPhone: '555-0100',
      subtotal: 413.75,
      taxAmount: 42.41,
      deliveryFee: 60,
      paymentFee: 15.48,
      grandTotal: 531.64,
    },
    lines: [
      {
        quantity: 42.5,
        unitPrice: 5.5,
        lineTotal: 233.75,
        productName: 'Seamless Gutter',
        isGutterFeet: true,
        isDecimal: true,
        attributeNames: ['White 30', '5 inch'],
        isOversize: false,
      },
      {
        quantity: 10,
        unitPrice: 12,
        lineTotal: 120,
        productName: 'Downspout 10ft',
        isGutterFeet: false,
        isDecimal: false,
        attributeNames: ['White 30'],
        isOversize: false,
      },
      {
        quantity: 3,
        unitPrice: 20,
        lineTotal: 60,
        productName: 'Commercial Box Miter',
        isGutterFeet: false,
        isDecimal: false,
        attributeNames: ['6 inch'],
        isOversize: true,
      },
    ],
  });

  const wb = new ExcelJS.Workbook();
  const ab = outBytes.buffer.slice(
    outBytes.byteOffset,
    outBytes.byteOffset + outBytes.byteLength,
  ) as ArrayBuffer;
  await wb.xlsx.load(ab);

  const ws = wb.worksheets[0]!;
  assert.equal(ws.getCell('E2').value, 'INV-TEST-0582');
  assert.equal(ws.getCell('E6').value, '12-13-2026');
  assert.equal(ws.getCell('C8').value, 'Synthetic Contractor');
  assert.equal(ws.getCell('E8').value, '555-0100');
  assert.equal(ws.getCell('C10').value, '100 Example Ave Suite B');
  assert.equal(ws.getCell('E10').value, '60629');

  // Row 13: isGutterFeet -> Col A
  assert.equal(ws.getCell('A13').value, 42.5);
  assert.ok(String(ws.getCell('C13').value).includes('Seamless Gutter'));
  assert.equal(ws.getCell('E13').value, '$233.75');

  // Row 14: normal -> Col B
  assert.equal(ws.getCell('B14').value, 10);
  assert.equal(ws.getCell('E14').value, '$120.00');

  // Row 15: oversize -> Col D
  assert.equal(ws.getCell('D15').value, 3);
  assert.equal(ws.getCell('E15').value, '$60.00');

  // Totals
  assert.equal(ws.getCell('A37').value, 42.5);
  assert.equal(ws.getCell('E38').value, '$413.75');
  assert.equal(ws.getCell('E39').value, '$42.41');
  assert.equal(ws.getCell('E40').value, '$60.00');
  assert.equal(ws.getCell('E41').value, '$15.48');
  assert.equal(ws.getCell('E42').value, '$531.64');
  assert.equal(ws.pageSetup.fitToPage, true);
});

test('generateOrderExcelBuffer populates template-estimates.xlsx', async () => {
  const tplBytes = readFileSync(
    path.join(templatesDir, 'template-estimates.xlsx'),
  );
  const outBytes = await generateOrderExcelBuffer({
    templateBuffer: tplBytes,
    order: {
      documentNumber: 'EST-DEMO-0099',
      documentType: 'ESTIMATE',
      createdAt: '2026-12-13T12:00:00.000Z',
      billingFirstName: 'Demo',
      billingLastName: 'Builder',
      billingAddress: '500 Oak Blvd',
      billingAddress2: null,
      billingPostcode: '60469',
      billingPhone: '555-0199',
      subtotal: 100,
      taxAmount: 10.25,
      deliveryFee: 0,
      paymentFee: 0,
      grandTotal: 110.25,
    },
    lines: [
      {
        quantity: 20,
        unitPrice: 5,
        lineTotal: 100,
        productName: 'Standard Gutter',
        isGutterFeet: true,
        isDecimal: true,
        attributeNames: [],
        isOversize: false,
      },
    ],
  });

  const wb = new ExcelJS.Workbook();
  const ab = outBytes.buffer.slice(
    outBytes.byteOffset,
    outBytes.byteOffset + outBytes.byteLength,
  ) as ArrayBuffer;
  await wb.xlsx.load(ab);

  const ws = wb.worksheets[0]!;
  assert.equal(ws.getCell('E2').value, 'EST-DEMO-0099');
  assert.equal(ws.getCell('A13').value, 20);
  assert.equal(ws.getCell('E42').value, '$110.25');
});

test('Stock Excel export & re-import computes accurate EXCEL_IMPORT deltas', async () => {
  const now = '2026-12-13T00:00:00.000Z';
  const branchId = legacyUuid('branches', 1);
  const prodId = legacyUuid('products', 1);
  const stockId = legacyUuid('stock_items', 1);
  const attrId = legacyUuid('attributes', 1);
  const valId = legacyUuid('attribute_values', 1);

  const stockItems = [
    {
      id: stockId,
      branchId,
      productId: prodId,
      variantKey: 'BASE',
      attributeValueIds: [valId],
      isOrphanedVariant: false,
      qtyOnHand: 50,
      qtyOnRoad: 0,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
  ];

  const buffer = await generateInventoryStockExcelBuffer({
    branches: [
      {
        id: branchId,
        code: 'SUR63',
        name: 'Sur 63',
        description: null,
        phone: null,
        address: null,
        email: null,
        isActive: true,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    ],
    products: [
      {
        id: prodId,
        categoryId: null,
        sku: 'GUT-5',
        productType: 'PHYSICAL',
        name: 'Gutter 5"',
        slug: 'gutter-5',
        isActive: true,
        basePrice: 5.5,
        description: '',
        sortOrder: 1,
        isDecimal: true,
        isGutterFeet: true,
        copperRequest: false,
        metadata: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    ],
    stockItems,
    attributes: [
      {
        id: attrId,
        code: 'color',
        name: 'Color',
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    ],
    attributeValues: [
      {
        id: valId,
        attributeId: attrId,
        name: 'White',
        defaultPriceDelta: 0,
        extraTag: null,
        sortOrder: 1,
        isActive: true,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    ],
  });

  // Simulate user editing QtyOnHand from 50 to 75 in Excel
  const wb = new ExcelJS.Workbook();
  const ab = buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  ) as ArrayBuffer;
  await wb.xlsx.load(ab);
  assert.ok(wb.getWorksheet('Stock Sheet'));
  assert.ok(wb.getWorksheet('Attribute Options'));

  const sheet = wb.getWorksheet('Stock Sheet')!;
  sheet.getRow(2).getCell(8).value = 75;
  const editedOut = await wb.xlsx.writeBuffer();
  const editedBytes =
    editedOut instanceof Uint8Array
      ? editedOut
      : new Uint8Array(editedOut as ArrayBuffer);

  const deltas = await parseInventoryStockExcelBuffer(editedBytes, stockItems);
  assert.equal(deltas.length, 1);
  assert.equal(deltas[0]!.stockItemId, stockId);
  assert.equal(deltas[0]!.currentQty, 50);
  assert.equal(deltas[0]!.importedQty, 75);
  assert.equal(deltas[0]!.deltaQty, 25);
});
