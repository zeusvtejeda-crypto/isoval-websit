# CLAUDE.md — Forma (plataforma de entrenamiento personal)

Rol de Claude Code: arquitectura, coordinación, experiencia visual, integración y auditoría. Codex: módulos, pruebas, bugs y revisión (ver AGENTS.md).

## Stack
Next.js 15 (App Router) + TypeScript 5.9 (NO usar TS 7: rompe Next) · PostgreSQL 16 + Drizzle ORM · zod · Three.js · Vitest.

## Comandos
- `npm run dev` / `build` / `start` · `npm run typecheck` · `npm test` (usa BD `*_test`)
- `npm run db:migrate` (solo migraciones hacia adelante) · `npm run db:seed [-- --demo]` (demo solo dev)
- `npx drizzle-kit generate --name <x>` tras cambiar `src/db/schema.ts`; `npx tsx scripts/check-library.ts` valida animaciones.

## Convenciones
- Capas: `src/server/services/*` = TODA la lógica y permisos (reciben `Ctx{gymId,userId,role}`); rutas/acciones/páginas son delgadas.
- Multi-tenant: toda consulta de negocio filtra por `gym_id`. Prueba de aislamiento obligatoria para servicios nuevos.
- Cliente = enlace privado `/c/<token>` (solo hash en BD). Entrenador = cookie de sesión httpOnly.
- Eventos → `emit()` con `dedupeKey` (idempotente). Sin PII en payloads/logs/notificaciones (solo nombre de pila).
- Inasistencia SOLO con horario programado + tolerancia; correcciones manuales del entrenador siempre ganan.
- IA: solo propone; nunca asigna. Slugs validados contra la biblioteca.
- Secretos solo en variables de entorno (`.env.example`); `.env*` ignorados.
- Migraciones destructivas, DNS, dominios, facturación o producción: pedir autorización explícita.
- Español en UI y docs; código en inglés/español técnico consistente con lo existente.

## Ramas
`claude/*` (Claude), `codex/*` (Codex). Nada a main sin revisión cruzada. Un módulo = un dueño a la vez (anotar en PROJECT_STATUS.md).
