# PROJECT_STATUS — Forma
Actualizado: 2026-11-28 · Rama `claude/premium-training-platform-h9coea` · Pruebas: 41 pasan · DESPLEGADO en Vercel (forma-platform) + Neon · `next build` OK.

## Terminado (UI + lógica + datos + permisos + pruebas)
- Esquema multi-tenant PostgreSQL, migración inicial, aislamiento por gimnasio (probado).
- Auth entrenador (scrypt, sesiones hash, bloqueo tras 5 fallos); enlace privado de cliente (hash, rotación).
- Clientes/expediente/medidas/horarios; plantillas de rutina, asignación con clonado congelado y vigencia en semanas, notas.
- App del cliente: rutina, series (peso/reps), temporizador de descanso, ejercicio/entrenamiento completado, historial, gráficas 1RM/peso, asistencia, mensajes, semanas restantes.
- Eventos + notificaciones in-app, panel en vivo (polling 10 s), motor de reglas idempotente (inasistencia con horario, inactividad, por vencer/vencida, semana completa).
- Asistencias con corrección manual; reportes de cumplimiento.
- IA: arquitectura + generador local por reglas; confirmación obligatoria. Biblioteca 3D: 8 ejercicios validados biomecánicamente (automático).
- Sistema visual (claro/oscuro, vidrio, móvil). Verificado con Playwright (sin errores de consola).
## En desarrollo / pendiente
- Revisión técnica de las 8 animaciones por un entrenador (todas `draft`).
- Más ejercicios (meta ≥40) y modelo frontal para movimientos laterales.
- Correo y Web Push (credenciales + implementación). Proveedor IA real (clave).
- Gestión multi-entrenador/gimnasio en UI (esquema listo), roles finos, alta de usuarios.
- Pruebas E2E automatizadas (Playwright) en CI; rate limiting por IP; backups; auditoría de dependencias.
- Reportes exportables (PDF/CSV); calendario de asistencia visual.
## Errores conocidos
- Cumplimiento esperado usa aproximación lineal por semana. Animaciones: pies fijos (sin desplazamiento); sin colisión barra–rodilla en peso muerto (revisar).
## Decisiones técnicas
Next.js full-stack + Postgres/Drizzle; servicios como única capa de lógica; enlaces privados en vez de cuentas para clientes; animación paramétrica (ligera, revisable) en vez de assets pesados; polling en vez de websockets; TS 5.9 (TS 7 incompatible).
## Próximas tareas
1) Revisión de entrenador y ampliar biblioteca. 2) Decidir hosting/repo propio (docs/ENVIRONMENT.md) y autorizar despliegue. 3) Credenciales correo/push/IA. 4) E2E + CI. 5) Admin de usuarios/gimnasios.
## Dependencias externas pendientes
Hosting/BD de producción · dominio/subdominio · proveedor correo · claves VAPID · API key IA · entrenador revisor.

## Producción (28-nov-2026)
Vercel `forma-platform` (rama claude/premium-training-platform-h9coea), BD Neon, propietario creado, protección SSO desactivada. Cron diario en Vercel Hobby (`vercel.json`); para alertas cada 10 min usar cron externo con `POST /api/jobs/tick` + JOBS_TOKEN o plan Pro/VPS. Cambio de contraseña en Ajustes.

## Integración de Atlas Studio (Codex)
Adoptado: proveedor OpenAI, foto de portada, descanso persistente, E2E móvil + axe (`npm run test:e2e`, 10 comprobaciones OK en Chromium). Pendiente: E2E en WebKit/Firefox. No adoptado: enlace que exige login (se mantiene enlace privado por decisión del propietario).

## Marcas y GIFs (29-nov-2026)
Marcas personales por ejercicio (mejor peso, 1RM estimado, aviso de nueva marca al cliente y al entrenador). 13 animaciones 3D propias con GIF exportable (pipeline en docs/EXERCISE_LIBRARY.md). Pendiente: animaciones para el resto de ejercicios de máquina, dibujo de cable/asiento en el visor, revisión por entrenador.
