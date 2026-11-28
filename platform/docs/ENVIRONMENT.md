# Diagnóstico del entorno (28-nov-2026) y riesgos
**Entorno real inspeccionado**: contenedor Linux efímero (4 CPU, 16 GB, Node 22, PostgreSQL 16 local, sin Docker daemon). No hay servidores de producción accesibles desde aquí.
**Proyectos existentes**: repo `isoval-websit` = sitio estático de isoval.com.mx (GitHub Pages; `_headers` prepara Cloudflare Pages). No se modificó ningún archivo existente; la plataforma vive en `platform/`.
**Conexiones**: GitHub (este repo), Vercel API (proxy autenticado; **no se usó**, sin autorización de despliegue).
**Dominio/DNS**: no tocados. Se recomienda un subdominio nuevo (p. ej. app.isoval.com.mx) previa autorización.
**Dónde alojar (recomendación, pendiente de aprobación)**: app Next.js en Vercel o VPS/Node + Postgres administrado (Neon/Supabase/RDS) con backups diarios. Alternativa: mover `platform/` a su propio repo (como se hizo con VILLEDA Finanzas) para no publicarlo en GitHub Pages.
**Riesgos**: (1) `platform/` dentro del repo de Pages se serviría como archivos estáticos si se mergea a la rama publicada → mover a repo propio o excluir; (2) sin backups hasta definir BD de producción; (3) credenciales IA/correo/push pendientes; (4) animaciones sin revisión de entrenador; (5) rate limiting de login solo por cuenta (falta por IP en producción: usar WAF/edge).
**Entornos**: dev `forma_dev`, pruebas `forma_test` (tests se niegan a correr si no termina en `_test`), producción separada con `APP_ENV=production`; migraciones en prod exigen `CONFIRM_PROD_MIGRATION=yes` + respaldo previo (`pg_dump -Fc`).
**Variables**: ver `.env.example`.
