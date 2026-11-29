// Se ejecuta en el build de Vercel. Seguro por diseño: SOLO migra si la BD está vacía o ya es de Forma.
// Si encuentra tablas ajenas, no toca nada y lo deja escrito en el log.
import pg from "pg";
import { execSync } from "node:child_process";
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!process.env.VERCEL || !url) { console.log("[predeploy] omitido (no es Vercel o sin DATABASE_URL)"); process.exit(0); }
const c = new pg.Client({ connectionString: url }); await c.connect();
const { rows } = await c.query("select table_name from information_schema.tables where table_schema='public'");
await c.end();
const names = rows.map((r) => r.table_name);
const foreign = names.filter((n) => !["gyms","users","sessions","clients","body_measurements","attendance_schedules","attendance","exercises","routines","routine_days","routine_exercises","assignments","workout_sessions","set_logs","exercise_completions","events","notifications","notification_deliveries","messages","ai_proposals","audit_log"].includes(n));
console.log(`[predeploy] tablas existentes en public: ${names.length}; ajenas a Forma: ${foreign.length}${foreign.length ? " -> " + foreign.slice(0, 20).join(", ") : ""}`);
if (foreign.length) { console.log("[predeploy] BD NO VACÍA: no se migra. Usa una BD nueva para Forma."); process.exit(0); }
process.env.APP_ENV = "test"; process.env.TEST_DATABASE_URL = url; // reutiliza los scripts con esta URL
execSync("npx tsx scripts/migrate.ts && npx tsx scripts/seed.ts && npx tsx scripts/bootstrap.ts && npx tsx scripts/import-routines.ts && npx tsx scripts/apply-images.ts", { stdio: "inherit", env: { ...process.env, APP_ENV: "test", TEST_DATABASE_URL: url } });
console.log("[predeploy] migración y ejercicios aplicados");
