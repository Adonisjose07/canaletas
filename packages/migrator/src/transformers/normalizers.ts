import {
  AppointmentStatus,
  DeliveryStatus,
  EstimateStatus,
  OrderPaymentStatus,
  TaxCalcType,
  UserRole,
  roundMoney,
} from '@raingutters/shared';
import type { SqlCellValue } from '../parser/mysqlDumpParser.js';

const MONTHS: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

export type MaybeSqlCell = SqlCellValue | undefined;

export function asString(val: MaybeSqlCell): string | null {
  if (val === null || val === undefined) return null;
  return String(val);
}

export function asTrimmedString(val: MaybeSqlCell): string | null {
  const s = asString(val);
  if (s === null) return null;
  const trimmed = s.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function asInt(val: MaybeSqlCell): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return Math.trunc(val);
  const parsed = Number.parseInt(String(val).trim(), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

export function asNumber(val: MaybeSqlCell): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = String(val).replace(/[$,\s]/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function parseMoney(val: MaybeSqlCell): number | null {
  const num = asNumber(val);
  return num === null ? null : roundMoney(num);
}

export function asBoolean(val: MaybeSqlCell, fallback = false): boolean {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'number') return val !== 0;
  const s = String(val).trim().toLowerCase();
  if (s === '1' || s === 'true') return true;
  if (s === '0' || s === 'false') return false;
  return fallback;
}

export function mysqlTimestampToIso(
  val: MaybeSqlCell,
  fallbackIso?: string,
): string {
  const s = asTrimmedString(val);
  if (!s) return fallbackIso ?? new Date(0).toISOString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return `${s}T00:00:00.000Z`;
  }
  const match = /^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})$/.exec(s);
  if (match) {
    return `${match[1]}T${match[2]}.000Z`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  return fallbackIso ?? new Date(0).toISOString();
}

export function mysqlTimestampToNullableIso(val: MaybeSqlCell): string | null {
  const s = asTrimmedString(val);
  if (!s) return null;
  return mysqlTimestampToIso(s);
}

export function parseDeliveryDate(raw: MaybeSqlCell): {
  isoDate: string;
  usedFallback: boolean;
} {
  const s = asTrimmedString(raw);
  if (!s) {
    return { isoDate: '1970-01-01', usedFallback: true };
  }

  // Standard ISO date
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (isoMatch) {
    return { isoDate: s, usedFallback: false };
  }

  // Legacy format: '2026 Dec,13' or '2025 Apr, 2'
  const legacyMatch = /^(\d{4})\s+([A-Za-z]{3})\s*,\s*(\d{1,2})$/.exec(s);
  if (legacyMatch && legacyMatch[1] && legacyMatch[2] && legacyMatch[3]) {
    const monthNum = MONTHS[legacyMatch[2].toLowerCase()];
    if (monthNum) {
      const day = legacyMatch[3].padStart(2, '0');
      return { isoDate: `${legacyMatch[1]}-${monthNum}-${day}`, usedFallback: false };
    }
  }

  return { isoDate: '1970-01-01', usedFallback: true };
}

export function parseDeliveryStatus(raw: MaybeSqlCell): {
  status: DeliveryStatus;
  recognized: boolean;
} {
  const s = asTrimmedString(raw)?.toLowerCase() ?? '';
  switch (s) {
    case 'confirmed':
      return { status: DeliveryStatus.CONFIRMED, recognized: true };
    case 'finished':
      return { status: DeliveryStatus.FINISHED, recognized: true };
    case 'pending':
      return { status: DeliveryStatus.PENDING, recognized: true };
    case 'online-confirmed':
      return { status: DeliveryStatus.ONLINE_CONFIRMED, recognized: true };
    case '':
    case 'choose a status':
    case 'elige un estado':
      return { status: DeliveryStatus.UNSPECIFIED, recognized: true };
    default:
      return { status: DeliveryStatus.UNSPECIFIED, recognized: false };
  }
}

export function parseAppointmentStatus(raw: MaybeSqlCell): {
  status: AppointmentStatus;
  recognized: boolean;
} {
  const s = asTrimmedString(raw)?.toLowerCase() ?? '';
  switch (s) {
    case 'pending':
      return { status: AppointmentStatus.PENDING, recognized: true };
    case 'confirmed':
      return { status: AppointmentStatus.CONFIRMED, recognized: true };
    case 'done':
      return { status: AppointmentStatus.DONE, recognized: true };
    case 'cancelled':
      return { status: AppointmentStatus.CANCELLED, recognized: true };
    default:
      return { status: AppointmentStatus.PENDING, recognized: false };
  }
}

export function parseOrderPaymentStatus(raw: MaybeSqlCell): OrderPaymentStatus {
  const s = asTrimmedString(raw)?.toLowerCase() ?? '';
  switch (s) {
    case 'paid':
      return OrderPaymentStatus.PAID;
    case 'partial':
      return OrderPaymentStatus.PARTIAL;
    case 'cancelled':
    case 'canceled':
      return OrderPaymentStatus.CANCELLED;
    case 'refunded':
      return OrderPaymentStatus.REFUNDED;
    case 'unpaid':
    default:
      return OrderPaymentStatus.UNPAID;
  }
}

export function parseEstimateStatus(
  raw: MaybeSqlCell,
): EstimateStatus | null {
  const s = asTrimmedString(raw)?.toLowerCase() ?? '';
  if (!s) return null;
  switch (s) {
    case 'draft':
      return EstimateStatus.DRAFT;
    case 'sent':
      return EstimateStatus.SENT;
    case 'approved':
      return EstimateStatus.APPROVED;
    case 'rejected':
      return EstimateStatus.REJECTED;
    case 'converted':
      return EstimateStatus.CONVERTED;
    default:
      return EstimateStatus.DRAFT;
  }
}

export function parseTaxType(raw: MaybeSqlCell): {
  taxCalcType: TaxCalcType | null;
  taxRate: number | null;
} {
  const s = asTrimmedString(raw);
  if (!s) return { taxCalcType: null, taxRate: null };

  const lower = s.toLowerCase();
  const numMatch = /(\d+(?:\.\d+)?)/.exec(s);
  const taxRate = numMatch?.[1] ? Number(numMatch[1]) : null;

  if (lower.includes('percent') || lower.includes('%')) {
    return { taxCalcType: TaxCalcType.PERCENTAGE, taxRate };
  }
  if (lower.includes('fixed') || lower.includes('$')) {
    return { taxCalcType: TaxCalcType.FIXED, taxRate };
  }
  return { taxCalcType: null, taxRate };
}

export function parseLonLat(raw: MaybeSqlCell): {
  lat: number | null;
  lng: number | null;
} {
  const s = asTrimmedString(raw);
  if (!s) return { lat: null, lng: null };
  const parts = s.split(',').map((p) => Number(p.trim()));
  if (
    parts.length === 2 &&
    parts[0] !== undefined &&
    parts[1] !== undefined &&
    Number.isFinite(parts[0]) &&
    Number.isFinite(parts[1])
  ) {
    return { lat: parts[0], lng: parts[1] };
  }
  return { lat: null, lng: null };
}

export function parseUnixEpochSeconds(raw: MaybeSqlCell): string | null {
  const s = asTrimmedString(raw);
  if (!s || !/^\d{9,13}$/.test(s)) return null;
  const num = Number(s);
  const ms = s.length <= 10 ? num * 1000 : num;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function normalizeStorageKey(
  uri: MaybeSqlCell,
  url?: MaybeSqlCell,
): string | null {
  const raw = asTrimmedString(uri) ?? asTrimmedString(url);
  if (!raw) return null;
  return raw
    .replace(/^https?:\/\/[^/]+\//i, '')
    .replace(/^\/+/, '')
    .replace(/^storage\//i, '')
    .replace(/^public\//i, '');
}

export function parseAttributeValueIds(raw: MaybeSqlCell): number[] {
  const s = asTrimmedString(raw);
  if (!s) return [];
  const cleaned = s.replace(/^\[|\]$/g, '');
  const ids: number[] = [];
  for (const part of cleaned.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const n = Number.parseInt(trimmed, 10);
    if (Number.isFinite(n) && n > 0) {
      ids.push(n);
    }
  }
  return ids;
}

export function mapLegacyRole(rawType: MaybeSqlCell): UserRole {
  const t = asTrimmedString(rawType)?.toLowerCase() ?? 'user';
  switch (t) {
    case 'super':
    case 'super_admin':
      return UserRole.SUPER_ADMIN;
    case 'admin':
      return UserRole.ADMIN;
    case 'sales':
      return UserRole.SALES;
    case 'user':
    default:
      return UserRole.CUSTOMER;
  }
}

export function parseScheduledDatetime(raw: MaybeSqlCell): string | null {
  const s = asTrimmedString(raw);
  if (!s) return null;
  // Example: '2024 Jul,01-8:00AM'
  const m =
    /^(\d{4})\s+([A-Za-z]{3})\s*,\s*(\d{1,2})-(\d{1,2}):(\d{2})(AM|PM)$/i.exec(
      s,
    );
  if (!m || !m[1] || !m[2] || !m[3] || !m[4] || !m[5] || !m[6]) return null;
  const month = MONTHS[m[2].toLowerCase()];
  if (!month) return null;

  const day = m[3].padStart(2, '0');
  let hour = Number.parseInt(m[4], 10);
  const min = m[5];
  const meridiem = m[6].toUpperCase();
  if (meridiem === 'PM' && hour < 12) hour += 12;
  if (meridiem === 'AM' && hour === 12) hour = 0;

  return `${m[1]}-${month}-${day}T${String(hour).padStart(2, '0')}:${min}:00.000Z`;
}
