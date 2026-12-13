import { TaxCalcType } from './enums.js';

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface TaxCalculationInput {
  subtotal: number;
  taxType: TaxCalcType;
  taxValue: number;
}

export function calculateTaxAmount(input: TaxCalculationInput): number {
  if (input.taxType === TaxCalcType.FIXED) {
    return roundMoney(Math.max(0, input.taxValue));
  }
  return roundMoney(Math.max(0, (input.subtotal * input.taxValue) / 100));
}

export interface OrderTotalsInput {
  subtotal: number;
  taxType?: TaxCalcType;
  taxValue?: number;
  deliveryFee?: number;
  paymentFeePercent?: number;
  explicitPaymentFee?: number;
}

export interface OrderTotalsResult {
  subtotal: number;
  taxAmount: number;
  deliveryFee: number;
  paymentFee: number;
  grandTotal: number;
}

export function calculateOrderTotals(input: OrderTotalsInput): OrderTotalsResult {
  const subtotal = roundMoney(input.subtotal);
  const taxAmount =
    input.taxType && input.taxValue !== undefined
      ? calculateTaxAmount({
          subtotal,
          taxType: input.taxType,
          taxValue: input.taxValue,
        })
      : 0;
  const deliveryFee = roundMoney(input.deliveryFee ?? 0);
  const baseWithTaxAndDelivery = roundMoney(subtotal + taxAmount + deliveryFee);

  const paymentFee =
    input.explicitPaymentFee !== undefined
      ? roundMoney(input.explicitPaymentFee)
      : input.paymentFeePercent !== undefined && input.paymentFeePercent > 0
        ? roundMoney((baseWithTaxAndDelivery * input.paymentFeePercent) / 100)
        : 0;

  const grandTotal = roundMoney(baseWithTaxAndDelivery + paymentFee);
  return {
    subtotal,
    taxAmount,
    deliveryFee,
    paymentFee,
    grandTotal,
  };
}

export interface DumpsterTotalsInput {
  trailerServicePrice: number;
  totalTons: number;
  baseTonsIncluded?: number | null;
  extraTonRate: number;
  hasFeeIncluded?: boolean;
  feePercent?: number;
}

export interface DumpsterTotalsResult {
  extraTons: number;
  baseSubtotal: number;
  feeAmount: number;
  totalAmount: number;
}

export function calculateDumpsterTotals(
  input: DumpsterTotalsInput,
): DumpsterTotalsResult {
  const baseTons = input.baseTonsIncluded ?? 0;
  const extraTons = roundMoney(Math.max(0, input.totalTons - baseTons));
  const baseSubtotal = roundMoney(
    input.trailerServicePrice + extraTons * input.extraTonRate,
  );
  const feePercent = input.feePercent ?? 3;
  const feeAmount = input.hasFeeIncluded
    ? roundMoney((baseSubtotal * feePercent) / 100)
    : 0;
  const totalAmount = roundMoney(baseSubtotal + feeAmount);

  return {
    extraTons,
    baseSubtotal,
    feeAmount,
    totalAmount,
  };
}
