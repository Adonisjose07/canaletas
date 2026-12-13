# RainGutters Platform — Runbook de Cutover y Operación en Producción

Este runbook documenta el procedimiento paso a paso para migrar desde la plataforma heredada (Laravel 9 / PHP / MySQL en cPanel) hacia **RainGutters Admin Desktop (Windows + SQLite)** y **RainGutters Cloud API (Fastify + Prisma + PostgreSQL 16 en Dokploy)**.

---

## 1. Pre-Cutover Checklist (Infraestructura y Secretos)

### 1.1 Cloud API y PostgreSQL 16 en Dokploy
1. Crear o actualizar la aplicación Compose en Dokploy apuntando a `docker-compose.yml`.
2. Verificar que la red externa `dokploy-network` exista en el host Dokploy y enrutar el proxy inverso (Traefik) hacia `raingutters-api:3000` con TLS (HTTPS).
3. Configurar variables de entorno obligatorias en Dokploy (nunca en el repositorio ni en PostgreSQL):
   - `NODE_ENV=production`
   - `POSTGRES_DB=raingutters`, `POSTGRES_USER`, `POSTGRES_PASSWORD` (contraseña fuerte única)
   - `DATABASE_URL=postgresql://<user>:<pass>@raingutters-db:5432/raingutters?schema=public`
   - `JWT_ACCESS_SECRET` y `JWT_REFRESH_SECRET` (mínimo 32 caracteres aleatorios cada uno)
   - `CORS_ORIGIN` (ej. `http://localhost:1420,tauri://localhost`)
   - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (solo live en Cloud API env)
   - `RESEND_API_KEY`, `RESEND_FROM_EMAIL`
4. Ejecutar migraciones Prisma sobre la instancia PostgreSQL limpia:
   ```bash
   npx prisma db push --schema=packages/database/prisma/schema.prisma
   ```
   *(o `prisma migrate deploy` una vez versionadas las migraciones).*

### 1.2 GitHub Actions para Instaladores Windows Firmados (`.exe` / `.msi`)
1. Generar par de llaves de actualización Tauri:
   ```bash
   npx @tauri-apps/cli signer generate -w ~/.tauri/raingutters.key
   ```
2. Copiar la clave pública en `apps/desktop/src-tauri/tauri.conf.json` (`plugins.updater.pubkey`) y actualizar la URL `plugins.updater.endpoints` con el `OWNER/REPO` real de GitHub.
3. Registrar en GitHub Repository Secrets:
   - `TAURI_SIGNING_PRIVATE_KEY`
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`

---

## 2. Ventana de Congelamiento y Respaldo Final Legacy

1. Activar modo mantenimiento en el sitio/panel Laravel anterior para evitar nuevas órdenes o ediciones durante el traslado (~10–15 minutos).
2. Generar respaldo final MySQL/MariaDB desde cPanel o CLI:
   ```bash
   mysqldump --single-transaction --routines --triggers -u <user> -p rainozsx_raingutters > rainozsx_raingutters_final.sql
   ```
3. Conservar copia inmutable del dump en almacenamiento cifrado fuera de producción.

---

## 3. Ejecución ETL de Migración (`--mode=postgres`) y Conciliación Obligatoria

1. Validar primero con `dry-run` y `sqlite` sin escribir en PostgreSQL:
   ```bash
   npm run migrate:dry-run -- --dump /ruta/segura/rainozsx_raingutters_final.sql
   npm run migrate:sqlite -- --dump /ruta/segura/rainozsx_raingutters_final.sql
   ```
2. Ejecutar carga final transaccional hacia PostgreSQL 16 (con `DATABASE_URL` apuntando a producción):
   ```bash
   npm run migrate:postgres -- --dump /ruta/segura/rainozsx_raingutters_final.sql
   ```
3. **Validar `.local/reconciliation-report.json` antes de continuar** (criterio estricto de aceptación):
   - **0 violaciones de claves foráneas**.
   - **17/17 tablas destino con conteo `EXACT`**.
   - **`diffCents = 0`** en las 5 métricas financieras (`orders.subtotal`, `orders.grand_total`, `orders.tax`, `orders.delivery`, `dumpster_services.total_amount`).
   - Usuarios bots/spam marcados como `account_status = 'QUARANTINED'` e `is_suspected_spam = true` sin pérdida de registros históricos.

---

## 4. Smoke Tests Post-Migración de la Cloud API

1. `GET https://api.<tu-dominio>/health` -> `{"status":"ok"}` (`200 OK`).
2. `GET https://api.<tu-dominio>/health/ready` -> `{"status":"ready","database":"connected"}` (`200 OK`).
3. Probar login administrativo (`POST /api/v1/auth/login`) con una cuenta legacy migrada (`$2y$` bcrypt):
   - Verificar `200 OK` con `accessToken`, `refreshToken` y `device.id`.
   - Verificar en tabla `users` que `password_algo` se actualizó transparentemente a `ARGON2ID` y en `audit_logs` se registró `AUTH_LOGIN_AND_REHASH_ARGON2ID`.
   - Confirmar que cuentas `CUSTOMER` o `QUARANTINED` reciben `403 FORBIDDEN` al intentar autenticarse en la API de administración.
4. Configurar el webhook de Stripe en producción apuntando a `https://api.<tu-dominio>/api/v1/webhooks/stripe`.

---

## 5. Compilación y Despliegue de la App Windows (GitHub Actions)

1. Verificar que los workflows de CI pasen en `main`:
   - `npm run db:validate`
   - `npm run typecheck`
   - `npm run build`
   - `npm test`
2. Etiquetar el release y subirlo a GitHub para disparar `.github/workflows/release-desktop.yml` en `windows-latest`:
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
3. Descargar los instaladores generados en GitHub Releases (`RainGutters Admin_x.x.x_x64-setup.exe` / `.msi`) y publicar el release cuando pase QA interno.
4. En cada PC de caja/oficina en Windows:
   - Instalar el `.exe` / `.msi`.
   - Iniciar sesión apuntando a `https://api.<tu-dominio>` con nombre de equipo único (ej. `Caja-Sur63-01`, `Caja-Posen-01`).
   - Confirmar sincronización inicial completa (`sync_state.last_seq > 0`), stock multi-sucursal visible y prueba de impresión/exportación Excel con `template-invoice.xlsx`.

---

## 6. Operación Paralela y Plan de Rollback

- **Operación paralela inicial (24–48 h)**: mantener el sistema PHP anterior en modo **solo lectura** como referencia visual de histórico hasta confirmar un ciclo completo diario de ventas, entregas, dumpsters y sincronización offline/online entre las PCs.
- **Rollback inmediato (si ocurre un bloqueo crítico en las primeras horas)**:
  1. Pausar el uso de las cajas desktop nuevas.
  2. Mantener la Cloud API en solo diagnóstico y restaurar el tráfico al panel Laravel desde el respaldo previo sin alterar `rainozsx_raingutters_final.sql`.
  3. Cualquier venta emitida en el escritorio durante el piloto queda preservada localmente en `%AppData%/com.raingutters.admin/raingutters.db` (`sync_outbox`) y como `.xlsx`/PDF exportado para conciliación.
