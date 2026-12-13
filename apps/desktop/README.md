# RainGutters Admin Desktop (`apps/desktop`)

Scaffold preparado para **Fase 3 (Tauri v2 + React 19 + TypeScript + SQLite Offline-First)**.

- Consume directamente `@raingutters/shared` para cálculos de facturas/estimados/dumpster, UUID v7 y validación Zod idéntica a la Cloud API.
- Utiliza el esquema SQLite local definido en [../../packages/database/sqlite/schema.sql](../../packages/database/sqlite/schema.sql) (incluyendo `sync_state`, `sync_outbox` y `media_cache`).
- Configurado para compilación gratuita de instaladores Windows (`.exe` NSIS y `.msi`) en GitHub Actions mediante [.github/workflows/release-desktop.yml](../../.github/workflows/release-desktop.yml).
