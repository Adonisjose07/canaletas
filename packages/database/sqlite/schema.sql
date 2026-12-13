-- ============================================================================
-- RainGutters Admin Desktop - Espejo SQLite Offline-First
-- 17 Tablas sincronizables + 3 Tablas locales de sincronizacion y cache
-- ============================================================================

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

-- 1. Identidad y ubicaciones
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_user_id INTEGER UNIQUE,
  legacy_credential_id INTEGER UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL DEFAULT '',
  email TEXT,
  phone TEXT,
  username TEXT UNIQUE,
  password_hash TEXT,
  password_algo TEXT NOT NULL DEFAULT 'NONE',
  role TEXT NOT NULL DEFAULT 'CUSTOMER',
  account_status TEXT NOT NULL DEFAULT 'ACTIVE',
  is_preferred INTEGER NOT NULL DEFAULT 0,
  is_suspected_spam INTEGER NOT NULL DEFAULT 0,
  spam_reason TEXT,
  email_verified_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role_status ON users(role, account_status);
CREATE INDEX IF NOT EXISTS idx_users_updated_at ON users(updated_at);
CREATE INDEX IF NOT EXISTS idx_users_deleted_at ON users(deleted_at);

CREATE TABLE IF NOT EXISTS worker_locations (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id INTEGER UNIQUE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  legacy_user_id INTEGER,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  recorded_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_worker_locations_user ON worker_locations(user_id);
CREATE INDEX IF NOT EXISTS idx_worker_locations_updated_at ON worker_locations(updated_at);

-- 2. Sucursales y configuracion
CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id INTEGER UNIQUE,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  phone TEXT,
  address TEXT,
  email TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_branches_updated_at ON branches(updated_at);
CREATE INDEX IF NOT EXISTS idx_branches_deleted_at ON branches(deleted_at);

CREATE TABLE IF NOT EXISTS app_settings (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id INTEGER UNIQUE,
  singleton_key TEXT NOT NULL UNIQUE DEFAULT 'default',
  tax1_type TEXT NOT NULL DEFAULT 'PERCENTAGE',
  tax1_value REAL NOT NULL DEFAULT 0,
  tax2_type TEXT NOT NULL DEFAULT 'PERCENTAGE',
  tax2_value REAL NOT NULL DEFAULT 0,
  payment_fee_percent REAL NOT NULL DEFAULT 0,
  delivery_base_fee REAL NOT NULL DEFAULT 0,
  delivery_extra_fee REAL NOT NULL DEFAULT 0,
  delivery_origin_lat REAL,
  delivery_origin_lng REAL,
  default_branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
  online_payment_enabled INTEGER NOT NULL DEFAULT 0,
  stripe_enabled INTEGER NOT NULL DEFAULT 0,
  paypal_enabled INTEGER NOT NULL DEFAULT 0,
  authorizenet_enabled INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_app_settings_updated_at ON app_settings(updated_at);

-- 3. Catalogo
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id INTEGER UNIQUE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  banner_storage_key TEXT,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_categories_updated_at ON categories(updated_at);
CREATE INDEX IF NOT EXISTS idx_categories_deleted_at ON categories(deleted_at);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id INTEGER UNIQUE,
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  legacy_category_id INTEGER,
  sku TEXT UNIQUE,
  product_type TEXT NOT NULL DEFAULT 'PHYSICAL',
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 1,
  base_price REAL NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER,
  is_decimal INTEGER NOT NULL DEFAULT 0,
  is_gutter_feet INTEGER NOT NULL DEFAULT 0,
  copper_request INTEGER NOT NULL DEFAULT 0,
  metadata TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_active_sort ON products(is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_products_updated_at ON products(updated_at);
CREATE INDEX IF NOT EXISTS idx_products_deleted_at ON products(deleted_at);

CREATE TABLE IF NOT EXISTS attributes (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id INTEGER UNIQUE,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_attributes_updated_at ON attributes(updated_at);

CREATE TABLE IF NOT EXISTS attribute_values (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id INTEGER UNIQUE,
  attribute_id TEXT NOT NULL REFERENCES attributes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  default_price_delta REAL,
  extra_tag TEXT,
  sort_order INTEGER,
  is_active INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_attribute_values_attr ON attribute_values(attribute_id);
CREATE INDEX IF NOT EXISTS idx_attribute_values_updated_at ON attribute_values(updated_at);

CREATE TABLE IF NOT EXISTS product_attribute_values (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id INTEGER UNIQUE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  attribute_value_id TEXT NOT NULL REFERENCES attribute_values(id) ON DELETE CASCADE,
  price_delta REAL NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT,
  UNIQUE(product_id, attribute_value_id)
);

CREATE INDEX IF NOT EXISTS idx_pav_attribute_value ON product_attribute_values(attribute_value_id);
CREATE INDEX IF NOT EXISTS idx_pav_updated_at ON product_attribute_values(updated_at);

CREATE TABLE IF NOT EXISTS product_media (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_source TEXT NOT NULL,
  legacy_id INTEGER,
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  legacy_product_id INTEGER,
  attribute_value_id TEXT REFERENCES attribute_values(id) ON DELETE SET NULL,
  legacy_attribute_value_id INTEGER,
  media_kind TEXT NOT NULL DEFAULT 'GALLERY',
  file_ext TEXT,
  file_name TEXT NOT NULL,
  file_size_bytes INTEGER,
  storage_key TEXT NOT NULL,
  is_featured INTEGER NOT NULL DEFAULT 0,
  is_orphaned_product INTEGER NOT NULL DEFAULT 0,
  is_orphaned_attribute INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT,
  UNIQUE(legacy_source, legacy_id)
);

CREATE INDEX IF NOT EXISTS idx_product_media_product ON product_media(product_id);
CREATE INDEX IF NOT EXISTS idx_product_media_attr_val ON product_media(attribute_value_id);
CREATE INDEX IF NOT EXISTS idx_product_media_updated_at ON product_media(updated_at);

-- 4. Inventario y kardex
CREATE TABLE IF NOT EXISTS stock_items (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_source TEXT,
  legacy_id INTEGER,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_key TEXT NOT NULL DEFAULT 'BASE',
  attribute_value_ids TEXT NOT NULL DEFAULT '[]',
  legacy_attribute_values_raw TEXT,
  is_orphaned_variant INTEGER NOT NULL DEFAULT 0,
  qty_on_hand REAL NOT NULL DEFAULT 0,
  qty_on_road REAL NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT,
  UNIQUE(legacy_source, legacy_id),
  UNIQUE(branch_id, product_id, variant_key)
);

CREATE INDEX IF NOT EXISTS idx_stock_items_product ON stock_items(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_items_updated_at ON stock_items(updated_at);

CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY NOT NULL,
  stock_item_id TEXT NOT NULL REFERENCES stock_items(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  delta_qty REAL NOT NULL,
  balance_after REAL,
  reason TEXT NOT NULL,
  reference_type TEXT,
  reference_id TEXT,
  notes TEXT,
  performed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_item ON stock_movements(stock_item_id, created_at);
CREATE INDEX IF NOT EXISTS idx_stock_movements_branch_product ON stock_movements(branch_id, product_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_updated_at ON stock_movements(updated_at);

-- 5. Ventas, facturas y estimados
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id INTEGER UNIQUE,
  document_number TEXT NOT NULL UNIQUE,
  client_temp_code TEXT UNIQUE,
  document_type TEXT NOT NULL DEFAULT 'INVOICE',
  estimate_status TEXT,
  payment_status TEXT NOT NULL DEFAULT 'UNPAID',
  is_preferred_sale INTEGER NOT NULL DEFAULT 0,
  customer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  legacy_user_id INTEGER,
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
  legacy_inventory_id INTEGER,
  billing_country TEXT NOT NULL DEFAULT 'US',
  billing_first_name TEXT NOT NULL,
  billing_last_name TEXT NOT NULL,
  billing_address TEXT NOT NULL,
  billing_address2 TEXT,
  billing_city TEXT NOT NULL DEFAULT 'N/A',
  billing_state TEXT NOT NULL DEFAULT 'N/A',
  billing_postcode TEXT NOT NULL,
  billing_email TEXT,
  billing_phone TEXT NOT NULL,
  shipping_country TEXT NOT NULL DEFAULT 'US',
  shipping_first_name TEXT NOT NULL,
  shipping_last_name TEXT NOT NULL,
  shipping_address TEXT NOT NULL,
  shipping_address2 TEXT,
  shipping_city TEXT NOT NULL DEFAULT 'N/A',
  shipping_state TEXT NOT NULL DEFAULT 'N/A',
  shipping_postcode TEXT NOT NULL,
  shipping_email TEXT,
  shipping_phone TEXT NOT NULL,
  different_ship INTEGER NOT NULL DEFAULT 0,
  pickup_on_store INTEGER NOT NULL DEFAULT 0,
  checkout_notes TEXT,
  subtotal REAL NOT NULL,
  tax_amount REAL,
  tax_calc_type TEXT,
  tax_rate REAL,
  tax_type_raw TEXT,
  delivery_fee REAL NOT NULL DEFAULT 0,
  payment_fee REAL,
  grand_total REAL,
  payment_method TEXT,
  payment_tx_id TEXT,
  scheduled_datetime_raw TEXT,
  scheduled_date TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_orders_type_created ON orders(document_type, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_branch ON orders(branch_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(payment_status);
CREATE INDEX IF NOT EXISTS idx_orders_updated_at ON orders(updated_at);
CREATE INDEX IF NOT EXISTS idx_orders_deleted_at ON orders(deleted_at);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id INTEGER UNIQUE,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  legacy_product_id INTEGER,
  quantity REAL NOT NULL,
  unit_price REAL,
  line_total REAL,
  attribute_value_ids TEXT NOT NULL DEFAULT '[]',
  product_snapshot TEXT NOT NULL DEFAULT '{}',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product ON order_items(product_id);
CREATE INDEX IF NOT EXISTS idx_order_items_updated_at ON order_items(updated_at);

-- 6. Logistica, dumpsters y citas
CREATE TABLE IF NOT EXISTS deliveries (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_source TEXT NOT NULL,
  legacy_id INTEGER,
  delivery_category TEXT NOT NULL DEFAULT 'STANDARD',
  delivery_date TEXT NOT NULL,
  legacy_date_raw TEXT,
  time_slot TEXT NOT NULL,
  plan_type TEXT NOT NULL DEFAULT 'PLANNED',
  status TEXT NOT NULL DEFAULT 'UNSPECIFIED',
  legacy_status_raw TEXT,
  map_location TEXT,
  map_marker_url TEXT,
  notes TEXT,
  assigned_driver_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  legacy_user_id INTEGER,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  legacy_order_id INTEGER,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT,
  UNIQUE(legacy_source, legacy_id)
);

CREATE INDEX IF NOT EXISTS idx_deliveries_date_slot ON deliveries(delivery_date, time_slot);
CREATE INDEX IF NOT EXISTS idx_deliveries_driver ON deliveries(assigned_driver_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_order ON deliveries(order_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_updated_at ON deliveries(updated_at);
CREATE INDEX IF NOT EXISTS idx_deliveries_deleted_at ON deliveries(deleted_at);

CREATE TABLE IF NOT EXISTS dumpster_services (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id INTEGER UNIQUE,
  service_date TEXT,
  address TEXT NOT NULL,
  account_name TEXT,
  contact_name TEXT,
  phone TEXT,
  email TEXT,
  trailer_service_price REAL NOT NULL DEFAULT 500.0,
  base_tons_included INTEGER,
  extra_ton_rate REAL,
  total_tons REAL,
  extra_tons REAL,
  total_amount REAL,
  has_fee_included INTEGER NOT NULL DEFAULT 0,
  payment_url TEXT,
  payment_status TEXT NOT NULL DEFAULT 'PENDING',
  payment_due_at TEXT,
  legacy_payment_due_raw TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_dumpster_date ON dumpster_services(service_date);
CREATE INDEX IF NOT EXISTS idx_dumpster_status ON dumpster_services(payment_status);
CREATE INDEX IF NOT EXISTS idx_dumpster_updated_at ON dumpster_services(updated_at);
CREATE INDEX IF NOT EXISTS idx_dumpster_deleted_at ON dumpster_services(deleted_at);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY NOT NULL,
  legacy_id INTEGER UNIQUE,
  assigned_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  assigned_user_email TEXT,
  subject TEXT,
  message TEXT,
  customer_name TEXT,
  customer_email TEXT,
  start_date TEXT NOT NULL,
  start_hour TEXT,
  end_date TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  legacy_status_raw TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  last_modified_by_device_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_appointments_start ON appointments(start_date);
CREATE INDEX IF NOT EXISTS idx_appointments_user ON appointments(assigned_user_id);
CREATE INDEX IF NOT EXISTS idx_appointments_updated_at ON appointments(updated_at);

-- 7. Tablas locales exclusivas de Desktop (Sync & Cache)
CREATE TABLE IF NOT EXISTS sync_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  device_id TEXT NOT NULL,
  last_seq INTEGER NOT NULL DEFAULT 0,
  last_pull_at TEXT,
  last_push_at TEXT
);

CREATE TABLE IF NOT EXISTS sync_outbox (
  operation_id TEXT PRIMARY KEY NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  expected_version INTEGER,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sync_outbox_status_created ON sync_outbox(status, created_at);

CREATE TABLE IF NOT EXISTS media_cache (
  storage_key TEXT PRIMARY KEY NOT NULL,
  local_path TEXT NOT NULL,
  sha256 TEXT,
  size_bytes INTEGER,
  synced_at TEXT NOT NULL
);
