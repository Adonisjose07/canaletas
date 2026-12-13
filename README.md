# RainGutters Admin Platform (Desktop + Cloud API)

Monorepo TypeScript para la reescritura segura, offline-first y sincronizable del sistema administrativo de **RainGutters**:

- **`apps/desktop`**: Aplicación de escritorio Windows (Tauri v2 + React + SQLite local offline-first). *(Scaffold listo para Fase 3)*
- **`apps/api`**: Cloud API segura (Node.js + TypeScript + Fastify + Prisma ORM + PostgreSQL 16). *(Scaffold listo para Fase 2)*
- **`packages/shared`**: Enums, generación de UUIDs (`UUIDv7` y UUID determinístico legacy), esquemas Zod y motor puro de cálculos de negocio.
- **`packages/database`**: Esquema refactorizado en PostgreSQL (`prisma/schema.prisma`) + espejo SQLite local (`sqlite/schema.sql`).
- **`packages/migrator`**: Migrador ETL idempotente desde el respaldo MySQL/MariaDB legacy hacia SQLite o PostgreSQL, con conciliación de conteos y totales al centavo.

---

## Requisitos Previos

- **Node.js** `>= 22.0.0` (recomendado **Node 24 LTS** para `node:sqlite` nativo sin flags)
- **npm** `>= 10.0.0`
- **Docker** (opcional, para levantar PostgreSQL 16 local con `docker-compose.yml`)

---

## Inicio Rápido

```bash
# 1. Instalar dependencias del monorepo
npm install

# 2. Validar y generar el cliente Prisma
npm run db:validate
npm run db:generate

# 3. Verificación de tipos y tests unitarios
npm run typecheck
npm test
```

---

## Migración ETL desde Dump Legacy MySQL/MariaDB

> [!CAUTION]
> **Seguridad:** Nunca subas archivos `.sql`, `.sqlite` ni reportes con datos sensibles al repositorio Git. El archivo `.gitignore` bloquea `*.sql`, `*.sqlite`, `*.db`, `.env` y `.local/`.

### 1. Prueba y verificación completa en SQLite local

```bash
npm --workspace=@raingutters/migrator run migrate -- \
  --dump "C:\ruta\a\tu\respaldo.sql" \
  --mode=sqlite \
  --out ".local/raingutters-migrated.sqlite" \
  --report ".local/reconciliation-report.json"
```

### 2. Migración hacia PostgreSQL 16 (Desarrollo Local con Docker)

```bash
# Levantar PostgreSQL + Cloud API en desarrollo (Windows hot-reload)
docker compose -f docker-compose.dev.yml up -d raingutters-db

# Aplicar esquema Prisma y ejecutar migración idempotente desde el host
npm --workspace=@raingutters/database exec prisma db push
npm --workspace=@raingutters/migrator run migrate -- \
  --dump "C:\ruta\a\tu\respaldo.sql" \
  --mode=postgres \
  --report ".local/reconciliation-postgres.json"
```

---

## Infraestructura Docker y Despliegue en Dokploy

### Desarrollo Local (`docker-compose.dev.yml`)

Incluye `raingutters-db` (`postgres:16-alpine`) y `raingutters-api` (`apps/api/Dockerfile` target `dev`) con `ports` abiertos (`5432`, `3000`), bind mount `./:/app`, volumen nombrado para `node_modules`, polling habilitado para Windows (`CHOKIDAR_USEPOLLING=true`, `WATCHPACK_POLLING=true`) y `restart: unless-stopped`:

```bash
docker compose -f docker-compose.dev.yml up --build
```

Endpoints disponibles localmente:
- `GET http://localhost:3000/health`
- `GET http://localhost:3000/health/ready`
- `GET http://localhost:3000/api/v1/info`

### Producción en Dokploy (`docker-compose.yml`)

Diseñado siguiendo aislamiento estricto de Dokploy:
1. En Dokploy crea un proyecto de tipo **Docker Compose** apuntando a `docker-compose.yml`.
2. Configura las variables de entorno en Dokploy tomando como guía `.env.example` (cambiando `POSTGRES_PASSWORD`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` y llaves reales de Stripe/Resend/Google Maps).
3. El compose conecta `raingutters-api` y `raingutters-db` exclusivamente a la red externa `dokploy-network` usando únicamente `expose` (sin `ports` expuestos en el host) y política `restart: always`.
4. Configura el dominio en **Domains** de Dokploy apuntando al servicio `raingutters-api` en el puerto interno `3000` (el reverse proxy Traefik gestiona HTTPS/TLS).
5. Cambia el valor de `BUILD_VERSION` cuando necesites forzar una reconstrucción limpia sin caché de Docker.
6. Tras el primer despliegue en Dokploy, ejecuta en el shell del contenedor/servidor la creación del esquema (`npx prisma db push --schema=packages/database/prisma/schema.prisma`).

---

## Documentación de Base de Datos

Consulta el diseño detallado y mapeo Legacy -> Nuevo en [packages/database/docs/DATABASE_REFACTOR.md](./packages/database/docs/DATABASE_REFACTOR.md).
