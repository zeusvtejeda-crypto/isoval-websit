# AGENTS.md — instrucciones para Codex y otros agentes

Mismas convenciones que CLAUDE.md (léelo primero). División:
- **Claude Code**: arquitectura, esquema BD, UX/visual, integración, auditoría de seguridad.
- **Codex**: implementar módulos listados en PROJECT_STATUS.md › Próximas tareas, escribir pruebas, corregir bugs, revisar código.

## Reglas
1. Rama propia `codex/<tema>`; no editar archivos de un módulo reservado por otro agente (ver PROJECT_STATUS.md).
2. Cambios al esquema: coordinarlos con Claude; generar migración con drizzle-kit, nunca editar migraciones aplicadas.
3. Antes de entregar: `npm run typecheck && npm test && npm run build` en verde.
4. Lógica en `src/server/services`, con test de permisos/aislamiento por gimnasio.
5. Nunca commitear secretos, datos reales de clientes ni dumps. No registrar PII en logs.
6. Ejercicios nuevos: `docs/EXERCISE_LIBRARY.md`; deben pasar `validateAnimation` y entrar como `draft`.
7. Una función está terminada solo si: UI funciona, lógica, persistencia, permisos, errores controlados y pruebas pasan.
