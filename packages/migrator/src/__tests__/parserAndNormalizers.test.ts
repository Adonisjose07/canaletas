import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AppointmentStatus,
  DeliveryStatus,
  TaxCalcType,
  UserRole,
} from '@raingutters/shared';
import { parseMysqlDump } from '../parser/mysqlDumpParser.js';
import {
  mysqlTimestampToIso,
  normalizeStorageKey,
  parseAppointmentStatus,
  parseAttributeValueIds,
  parseDeliveryDate,
  parseDeliveryStatus,
  parseLonLat,
  parseMoney,
  parseTaxType,
} from '../transformers/normalizers.js';
import { detectSpamUser } from '../transformers/spamDetector.js';

test('parseMysqlDump handles escaped quotes, empty strings, NULL, multiline strings, and commas inside strings', () => {
  const sampleSql = `
    -- Comment line
    CREATE TABLE \`appointments\` (id int);
    INSERT INTO \`appointments\` (\`id\`, \`user_email\`, \`notes\`, \`status\`) VALUES
    (1, '', NULL, 'pending'),
    (2, 'test@example.com', '6420 S. Bell Ave, Chicago\\r\\nWhite 5\\'\\', 3x4', 'Pending');
  `;

  const parsed = parseMysqlDump(sampleSql);
  const rows = parsed.tables.get('appointments');
  assert.ok(rows);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.id, 1);
  assert.equal(rows[0]!.user_email, '');
  assert.equal(rows[0]!.notes, null);
  assert.equal(rows[1]!.notes, "6420 S. Bell Ave, Chicago\r\nWhite 5'', 3x4");
  assert.equal(rows[1]!.status, 'Pending');
});

test('normalizers parse legacy dates, statuses, tax formats, money, coordinates, and storage keys', () => {
  assert.deepEqual(parseDeliveryDate('2026 Dec,13'), {
    isoDate: '2026-12-13',
    usedFallback: false,
  });
  assert.deepEqual(parseDeliveryDate('2025 Apr,5'), {
    isoDate: '2025-04-05',
    usedFallback: false,
  });

  assert.equal(parseDeliveryStatus('Confirmed').status, DeliveryStatus.CONFIRMED);
  assert.equal(
    parseDeliveryStatus('online-confirmed').status,
    DeliveryStatus.ONLINE_CONFIRMED,
  );
  assert.equal(
    parseDeliveryStatus('Elige un estado').status,
    DeliveryStatus.UNSPECIFIED,
  );
  assert.equal(
    parseDeliveryStatus('Choose a status').status,
    DeliveryStatus.UNSPECIFIED,
  );

  assert.equal(parseAppointmentStatus('pending').status, AppointmentStatus.PENDING);
  assert.equal(parseAppointmentStatus('Pending').status, AppointmentStatus.PENDING);
  assert.equal(parseAppointmentStatus('done').status, AppointmentStatus.DONE);

  assert.deepEqual(parseTaxType('Percentage (10.25%)'), {
    taxCalcType: TaxCalcType.PERCENTAGE,
    taxRate: 10.25,
  });
  assert.deepEqual(parseTaxType('Percentage %10.25'), {
    taxCalcType: TaxCalcType.PERCENTAGE,
    taxRate: 10.25,
  });

  assert.equal(parseMoney('$1,069.70'), 1069.7);
  assert.equal(parseMoney(null), null);

  assert.deepEqual(parseLonLat('41.779079, -87.675751'), {
    lat: 41.779079,
    lng: -87.675751,
  });

  assert.equal(
    normalizeStorageKey(
      'https://raingutterschicago.com/storage/gallery/32/photo.jpg',
    ),
    'gallery/32/photo.jpg',
  );
  assert.equal(
    normalizeStorageKey('public/banners/banner.jpg'),
    'banners/banner.jpg',
  );

  assert.deepEqual(parseAttributeValueIds('93,85'), [93, 85]);
  assert.deepEqual(parseAttributeValueIds(''), []);
  assert.deepEqual(parseAttributeValueIds(null), []);

  assert.equal(
    mysqlTimestampToIso('2026-12-10 02:18:30'),
    '2026-12-10T02:18:30.000Z',
  );
});

test('detectSpamUser quarantines only zero-history customer spam accounts', () => {
  const bot = detectSpamUser({
    role: UserRole.CUSTOMER,
    firstName: 'Bot',
    lastName: 'User',
    username: 'Note roler wopl r123 raingutterschicago.com VA',
    phone: '#radmon123456',
    orderCount: 0,
    deliveryCount: 0,
  });
  assert.equal(bot.isSuspectedSpam, true);

  const realCustomerWithOrders = detectSpamUser({
    role: UserRole.CUSTOMER,
    firstName: 'Legit',
    lastName: 'Buyer',
    username: 'raingutterschicago.com',
    phone: '#radmon123456',
    orderCount: 1,
    deliveryCount: 0,
  });
  assert.equal(realCustomerWithOrders.isSuspectedSpam, false);

  const staff = detectSpamUser({
    role: UserRole.ADMIN,
    firstName: 'Admin',
    lastName: 'Staff',
    username: 'admin@raingutterschicago.com',
    phone: null,
    orderCount: 0,
    deliveryCount: 0,
  });
  assert.equal(staff.isSuspectedSpam, false);
});
