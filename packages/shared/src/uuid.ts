import { sha256 } from '@noble/hashes/sha256';

const textEncoder = new TextEncoder();

/**
 * Generates a deterministic RFC 4122 UUID derived from SHA-256 over
 * `raingutters-legacy:<table>:<legacy_id>`.
 * Sets version bits to 5 and variant bits to RFC 4122 so re-running ETL
 * produces identical primary keys across PostgreSQL, SQLite, and Browser.
 */
export function legacyUuid(
  namespaceTable: string,
  legacyId: number | string,
): string {
  const input = `raingutters-legacy:${namespaceTable}:${String(legacyId)}`;
  const digest = sha256(textEncoder.encode(input));
  const bytes = new Uint8Array(digest.subarray(0, 16));

  // Version 5 (0101xxxx)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  // Variant RFC 4122 (10xxxxxx)
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  return formatUuidBytes(bytes);
}

/**
 * Generates a time-ordered UUID v7 per RFC 9562 for records created locally
 * or on the Cloud API after migration (isomorphic: works in Node and Browser).
 */
export function generateUuidV7(nowMs: number = Date.now()): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  const ts = BigInt(nowMs);

  bytes[0] = Number((ts >> 40n) & 0xffn);
  bytes[1] = Number((ts >> 32n) & 0xffn);
  bytes[2] = Number((ts >> 24n) & 0xffn);
  bytes[3] = Number((ts >> 16n) & 0xffn);
  bytes[4] = Number((ts >> 8n) & 0xffn);
  bytes[5] = Number(ts & 0xffn);

  // Version 7 (0111xxxx)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  // Variant RFC 4122 (10xxxxxx)
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  return formatUuidBytes(bytes);
}

function formatUuidBytes(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] ?? 0;
    hex += b.toString(16).padStart(2, '0');
  }
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}
