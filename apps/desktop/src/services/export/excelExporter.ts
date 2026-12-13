import * as ExcelJSNs from 'exceljs';
import type {
  AttributeEntity,
  AttributeValueEntity,
  BranchEntity,
  OrderEntity,
  OrderItemEntity,
  ProductEntity,
  StockItemEntity,
} from '../db/types.js';

const ExcelJS =
  (ExcelJSNs as unknown as { default?: typeof ExcelJSNs }).default ?? ExcelJSNs;

export interface ExcelOrderLineInput {
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  productName: string;
  isGutterFeet: boolean;
  isDecimal: boolean;
  attributeNames: string[];
  isOversize: boolean;
}

export interface GenerateOrderExcelParams {
  templateBuffer: ArrayBuffer | Uint8Array;
  order: Pick<
    OrderEntity,
    | 'documentNumber'
    | 'documentType'
    | 'createdAt'
    | 'billingFirstName'
    | 'billingLastName'
    | 'billingAddress'
    | 'billingAddress2'
    | 'billingPostcode'
    | 'billingPhone'
    | 'subtotal'
    | 'taxAmount'
    | 'deliveryFee'
    | 'paymentFee'
    | 'grandTotal'
  >;
  lines: ExcelOrderLineInput[];
}

function formatUsDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${mm}-${dd}-${yyyy}`;
}

export async function generateOrderExcelBuffer(
  params: GenerateOrderExcelParams,
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  const rawBytes =
    params.templateBuffer instanceof Uint8Array
      ? params.templateBuffer
      : new Uint8Array(params.templateBuffer);
  // Load via ArrayBuffer slice compatible with both browser & Node typings
  const arrayBuf = rawBytes.buffer.slice(
    rawBytes.byteOffset,
    rawBytes.byteOffset + rawBytes.byteLength,
  ) as ArrayBuffer;
  await workbook.xlsx.load(arrayBuf);

  const sheet = workbook.worksheets[0];
  if (!sheet) {
    throw new Error('Excel template contains no worksheets');
  }

  const { order, lines } = params;
  const fullName = `${order.billingFirstName} ${order.billingLastName}`.trim();
  const fullAddress = [order.billingAddress, order.billingAddress2 ?? '']
    .join(' ')
    .trim();

  // Exact cell coordinates preserved from legacy OrdersController::print
  sheet.getCell('E2').value = order.documentNumber;
  sheet.getCell('E6').value = formatUsDate(order.createdAt);
  sheet.getCell('C8').value = fullName;
  sheet.getCell('E8').value = order.billingPhone;
  sheet.getCell('C10').value = fullAddress;
  sheet.getCell('E10').value = order.billingPostcode;

  let totalGutterFeet = 0;
  let computedSubtotal = 0;
  let rowIndex = 13;

  for (const line of lines) {
    if (line.isGutterFeet) {
      totalGutterFeet += line.quantity;
    }

    const col = line.isGutterFeet ? 'A' : line.isOversize ? 'D' : 'B';
    const qtyValue =
      line.isGutterFeet || line.isDecimal
        ? Number(line.quantity)
        : Math.trunc(Number(line.quantity));

    const attrText =
      line.attributeNames.length > 0 ? `${line.attributeNames.join(',')},` : '';
    const desc = `${line.productName} ${attrText}`.trim();

    sheet.getCell(`${col}${rowIndex}`).value = qtyValue;
    if (line.isGutterFeet) {
      sheet.getCell(`A${rowIndex}`).value = Number(line.quantity);
    }
    sheet.getCell(`C${rowIndex}`).value = desc;
    sheet.getCell(`E${rowIndex}`).value = `$${Number(line.lineTotal).toFixed(2)}`;

    computedSubtotal += Number(line.lineTotal);
    rowIndex++;
  }

  const finalSubtotal =
    lines.length > 0 ? computedSubtotal : Number(order.subtotal ?? 0);
  const tax = Number(order.taxAmount ?? 0);
  const delivery = Number(order.deliveryFee ?? 0);
  const fee = Number(order.paymentFee ?? 0);
  const grandTotal = Number(
    order.grandTotal ?? finalSubtotal + tax + delivery + fee,
  );

  sheet.getCell('A37').value = totalGutterFeet;
  sheet.getCell('E38').value = `$${finalSubtotal.toFixed(2)}`;
  sheet.getCell('E39').value = `$${tax.toFixed(2)}`;
  sheet.getCell('E40').value = `$${delivery.toFixed(2)}`;
  sheet.getCell('E41').value = `$${fee.toFixed(2)}`;
  sheet.getCell('E42').value = `$${grandTotal.toFixed(2)}`;

  for (const ws of workbook.worksheets) {
    ws.pageSetup = {
      ...ws.pageSetup,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
    };
  }

  const out = await workbook.xlsx.writeBuffer();
  return out instanceof Uint8Array ? out : new Uint8Array(out as ArrayBuffer);
}

export async function loadTemplateBytes(
  documentType: string,
): Promise<Uint8Array> {
  const fileName =
    documentType === 'ESTIMATE'
      ? 'template-estimates.xlsx'
      : 'template-invoice.xlsx';
  const res = await fetch(`/templates/${fileName}`);
  if (!res.ok) {
    throw new Error(`Unable to load template /templates/${fileName}`);
  }
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

export interface InventoryExcelExportParams {
  branches: BranchEntity[];
  products: ProductEntity[];
  stockItems: StockItemEntity[];
  attributes: AttributeEntity[];
  attributeValues: AttributeValueEntity[];
}

export async function generateInventoryStockExcelBuffer(
  params: InventoryExcelExportParams,
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  const branchMap = new Map(params.branches.map((b) => [b.id, b]));
  const productMap = new Map(params.products.map((p) => [p.id, p]));
  const attrMap = new Map(params.attributes.map((a) => [a.id, a]));
  const attrValMap = new Map(params.attributeValues.map((v) => [v.id, v]));

  const stockSheet = workbook.addWorksheet('Stock Sheet');
  stockSheet.columns = [
    { header: 'StockItemId', key: 'stockItemId', width: 38 },
    { header: 'BranchCode', key: 'branchCode', width: 14 },
    { header: 'BranchName', key: 'branchName', width: 22 },
    { header: 'ProductSKU', key: 'sku', width: 16 },
    { header: 'ProductName', key: 'productName', width: 32 },
    { header: 'VariantKey', key: 'variantKey', width: 22 },
    { header: 'VariantsReadable', key: 'variants', width: 28 },
    { header: 'QtyOnHand', key: 'qtyOnHand', width: 14 },
    { header: 'QtyOnRoad', key: 'qtyOnRoad', width: 14 },
  ];

  for (const item of params.stockItems) {
    const branch = branchMap.get(item.branchId);
    const product = productMap.get(item.productId);
    const variantNames = item.attributeValueIds
      .map((id) => attrValMap.get(id)?.name ?? id)
      .join(', ');

    stockSheet.addRow({
      stockItemId: item.id,
      branchCode: branch?.code ?? '',
      branchName: branch?.name ?? '',
      sku: product?.sku ?? '',
      productName: product?.name ?? item.productId,
      variantKey: item.variantKey,
      variants: variantNames || 'Base',
      qtyOnHand: Number(item.qtyOnHand),
      qtyOnRoad: Number(item.qtyOnRoad),
    });
  }

  const optionsSheet = workbook.addWorksheet('Attribute Options');
  optionsSheet.columns = [
    { header: 'AttributeCode', key: 'attrCode', width: 18 },
    { header: 'AttributeName', key: 'attrName', width: 22 },
    { header: 'ValueId', key: 'valueId', width: 38 },
    { header: 'ValueName', key: 'valueName', width: 24 },
    { header: 'DefaultPriceDelta', key: 'priceDelta', width: 18 },
    { header: 'ExtraTag', key: 'extraTag', width: 16 },
  ];

  for (const val of params.attributeValues) {
    const attr = attrMap.get(val.attributeId);
    optionsSheet.addRow({
      attrCode: attr?.code ?? '',
      attrName: attr?.name ?? '',
      valueId: val.id,
      valueName: val.name,
      priceDelta: val.defaultPriceDelta ?? 0,
      extraTag: val.extraTag ?? '',
    });
  }

  const out = await workbook.xlsx.writeBuffer();
  return out instanceof Uint8Array ? out : new Uint8Array(out as ArrayBuffer);
}

export interface ParsedStockImportDelta {
  stockItemId: string;
  branchId: string;
  productId: string;
  currentQty: number;
  importedQty: number;
  deltaQty: number;
}

export async function parseInventoryStockExcelBuffer(
  buffer: ArrayBuffer | Uint8Array,
  existingStockItems: StockItemEntity[],
): Promise<ParsedStockImportDelta[]> {
  const workbook = new ExcelJS.Workbook();
  const rawBytes =
    buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const arrayBuf = rawBytes.buffer.slice(
    rawBytes.byteOffset,
    rawBytes.byteOffset + rawBytes.byteLength,
  ) as ArrayBuffer;
  await workbook.xlsx.load(arrayBuf);

  const sheet =
    workbook.getWorksheet('Stock Sheet') ?? workbook.worksheets[0];
  if (!sheet) {
    throw new Error('No worksheet found in uploaded Excel file');
  }

  const byId = new Map(existingStockItems.map((s) => [s.id, s]));
  const deltas: ParsedStockImportDelta[] = [];

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return; // header
    const stockItemId = String(row.getCell(1).value ?? '').trim();
    const qtyRaw = row.getCell(8).value;
    const importedQty =
      typeof qtyRaw === 'number'
        ? qtyRaw
        : Number(String(qtyRaw ?? '').trim());

    if (!stockItemId || Number.isNaN(importedQty)) return;
    const existing = byId.get(stockItemId);
    if (!existing) return;

    const deltaQty = Number((importedQty - existing.qtyOnHand).toFixed(3));
    if (deltaQty !== 0) {
      deltas.push({
        stockItemId: existing.id,
        branchId: existing.branchId,
        productId: existing.productId,
        currentQty: existing.qtyOnHand,
        importedQty,
        deltaQty,
      });
    }
  });

  return deltas;
}

export function buildExcelLinesFromOrderItems(
  items: OrderItemEntity[],
  products: ProductEntity[],
  attributeValues: AttributeValueEntity[],
): ExcelOrderLineInput[] {
  const prodMap = new Map(products.map((p) => [p.id, p]));
  const attrValMap = new Map(attributeValues.map((a) => [a.id, a]));

  return items.map((item) => {
    const product = item.productId ? prodMap.get(item.productId) : undefined;
    const snap = item.productSnapshot ?? {};
    const productName =
      typeof snap.name === 'string'
        ? snap.name
        : (product?.name ?? 'Item');
    const isGutterFeet =
      typeof snap.isGutterFeet === 'boolean'
        ? snap.isGutterFeet
        : (product?.isGutterFeet ?? false);
    const isDecimal =
      typeof snap.isDecimal === 'boolean'
        ? snap.isDecimal
        : (product?.isDecimal ?? false);

    const attrs = item.attributeValueIds
      .map((id) => attrValMap.get(id))
      .filter((v): v is AttributeValueEntity => Boolean(v));
    const snapAttrs = Array.isArray(snap.attributes)
      ? snap.attributes.map(String)
      : [];
    const attributeNames =
      attrs.length > 0 ? attrs.map((a) => a.name) : snapAttrs;
    const isOversize =
      snap.isOversize === true ||
      attrs.some((a) => a.extraTag === 'oversize');

    return {
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice ?? 0),
      lineTotal: Number(item.lineTotal ?? 0),
      productName,
      isGutterFeet,
      isDecimal,
      attributeNames,
      isOversize,
    };
  });
}

export async function saveBytesAsFile(
  bytes: Uint8Array,
  defaultFilename: string,
): Promise<void> {
  const isTauri =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as Record<string, unknown>).__TAURI_INTERNALS__);

  if (isTauri) {
    try {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const { writeFile } = await import('@tauri-apps/plugin-fs');
      const targetPath = await save({
        defaultPath: defaultFilename,
        filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
      });
      if (targetPath) {
        await writeFile(targetPath, bytes);
        return;
      }
      return;
    } catch {
      // Fallback to browser download if dialog cancelled or unavailable
    }
  }

  const bufCopy = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const blob = new Blob([bufCopy], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = defaultFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
