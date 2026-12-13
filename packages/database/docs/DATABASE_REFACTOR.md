# Diseño de Base de Datos Refactorizada (PostgreSQL + SQLite Offline-First)

Este documento describe la refactorización estructural aplicada a la base de datos legacy de RainGutters (`MySQL / MariaDB`) para soportar operación multi-PC offline-first, trazabilidad financiera, eliminación de schema drift y migración histórica sin pérdidas.

---

## 1. Diagrama Entidad-Relación (Core Operativo)

```mermaid
erDiagram
    branches ||--o{ stock_items : "almacena"
    branches ||--o{ orders : "factura"
    branches ||--o{ app_settings : "sucursal por defecto"

    categories ||--o{ products : "agrupa"
    products ||--o{ product_attribute_values : "configura"
    attribute_values ||--o{ product_attribute_values : "variante"
    attributes ||--o{ attribute_values : "define"
    products ||--o{ product_media : "galeria"
    attribute_values ||--o{ product_media : "imagen variante"

    products ||--o{ stock_items : "existencia"
    stock_items ||--o{ stock_movements : "kardex (+/-)"

    users ||--o{ orders : "cliente / creador"
    users ||--o{ deliveries : "repartidor"
    users ||--o{ appointments : "asignado"
    users ||--o{ worker_locations : "ubicacion"
    users ||--o{ devices : "dispositivos"
    devices ||--o{ refresh_tokens : "sesiones"

    orders ||--o{ order_items : "lineas"
    products ||--o{ order_items : "referencia"
    orders ||--o{ deliveries : "despacho"
```

---

## 2. Decisiones Clave de Refactorización

1. **Identificadores determinísticos `UUID` + trazabilidad `legacy_id`:**
   - Todos los registros históricos reciben un `UUID v5` determinístico (`SHA-256` sobre `raingutters-legacy:<table>:<legacy_id>`), además de conservar `legacy_id` (o `(legacy_source, legacy_id)` en tablas consolidadas).
   - Esto permite ejecutar el ETL de manera **100% idempotente** (`UPSERT`) y mantiene los mismos IDs entre PostgreSQL en la nube y SQLite en escritorio.
   - Los registros creados después de la migración utilizan `UUID v7` ordenable por tiempo.

2. **Fusión y normalización de tablas duplicadas o ambiguas:**
   - `users` + `credentials` -> **`users`**: unifica perfil, credenciales y rol (`SUPER_ADMIN`, `ADMIN`, `SALES`, `CUSTOMER`), eliminando duplicidad y soportando cuentas bot/spam en cuarentena (`is_suspected_spam`, `account_status = 'QUARANTINED'`) sin borrar historial.
   - `attribute_product` -> **`product_attribute_values`**: corrige el nombre confuso de la columna legacy `attribute_id` (que en realidad apuntaba a `attribute_values.id`) renombrándola a `attribute_value_id`.
   - `product_media` + `attribute_image` -> **`product_media`**: unifica galería e imágenes de variantes usando rutas relativas (`storage_key`) en lugar de URLs con dominio hardcodeado.
   - `product_quantities` + `product_quantity` -> **`stock_items` + `stock_movements`**: consolida stock base (`variant_key = 'BASE'`) y stock por atributos, permitiendo saldos negativos (`DECIMAL(12,3)`) y sincronización por **deltas** mediante kardex.
   - `delivers` + `deliversweight` -> **`deliveries`**: unifica entregas normales y entregas por peso/dumpster, normalizando fechas `'YYYY Mon,DD'` a ISO `DATE` y estados multi-idioma a un `enum` único.

3. **Preservación de integridad ante huérfanos históricos reales:**
   - `attribute_values` fue recreada el `2026-06-24` (quedando solo IDs `76..97`), dejando referencias históricas a IDs `1..75` en `attribute_image`, 4 filas de `product_quantity` (`72,73`, `72,74`) y `order_items` antiguos.
   - `delivers` contiene referencias a `order_id < 64` ya eliminados y `attribute_image` referencia `product_id = 1` ya eliminado.
   - En lugar de perder esas filas o desactivar `FOREIGN KEY`, las columnas FK históricas (`product_media.product_id`, `product_media.attribute_value_id`, `deliveries.order_id`, `order_items.product_id`) son `NULLABLE` y conservan su identificador legacy original + snapshot en JSON cuando corresponde.

4. **Eliminación de secretos en base de datos:**
   - **`app_settings`** conserva únicamente reglas operativas (impuestos, tarifas de entrega, flags booleanos de pasarelas).
   - Todas las credenciales de Authorize.Net, Stripe y PayPal se excluyen de la base de datos sincronizable y viven exclusivamente en variables de entorno de la Cloud API.

---

## 3. Mapa Resumido Legacy -> Nuevo

| Tabla(s) Legacy | Tabla(s) Nueva(s) | Cambio Principal |
| :--- | :--- | :--- |
| `users` + `credentials` | `users` | Fusión, `bcrypt` preservado, cuarentena spam opt-in |
| `inventory` | `branches` | `code` único, metadata de sync y soft delete |
| `config` | `app_settings` | Eliminación total de secretos; coordenadas parseadas |
| `product_categories` | `categories` | Ruta relativa en `banner_storage_key` |
| `products` + `product_meta` | `products` | Incorpora `copper_request` (`cooper_request`) y `metadata` JSON |
| `attributes`, `attribute_values`, `attribute_product` | `attributes`, `attribute_values`, `product_attribute_values` | FK corregida a `attribute_value_id` |
| `product_media` + `attribute_image` | `product_media` | FKs nullables para huérfanos + `storage_key` relativa |
| `product_quantities` + `product_quantity` | `stock_items` + `stock_movements` | Kardex + saldos con signo + normalización de variantes |
| `orders` | `orders` | `DECIMAL(12,2)`, `document_number`, `tax_calc_type`/`tax_rate` |
| `order_items` | `order_items` | `attribute_value_ids` JSON + `product_snapshot` |
| `delivers` + `deliversweight` | `deliveries` | Fechas ISO, estados normalizados, `order_id` nullable |
| `dumpster_services` | `dumpster_services` | `payment_due_at` ISO + montos `DECIMAL` |
| `appointments` | `appointments` | Incluye `start_hour` (`hour_start`) y enlace a `users` |
| `localization` | `worker_locations` | Coordenadas `DECIMAL(10,7)` tipadas |
| *(Nuevas Cloud)* | `devices`, `refresh_tokens`, `sync_changelog`, `sync_processed_operations`, `audit_logs` | Auth multidispositivo, sync incremental y auditoría |
| *(Nuevas Desktop)* | `sync_state`, `sync_outbox`, `media_cache` | Cola offline-first y caché de imágenes |
