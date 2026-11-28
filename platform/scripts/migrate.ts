import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { env } from "../src/lib/env";

// Solo aplica migraciones hacia adelante (aditivas). En producción exige confirmación explícita
// y recuerda respaldar antes: pg_dump "$DATABASE_URL" -Fc -f backups/pre-migrate.dump
if (env.isProd && process.env.CONFIRM_PROD_MIGRATION !== "yes") {
  console.error("Producción: respalda la BD y ejecuta con CONFIRM_PROD_MIGRATION=yes");
  process.exit(1);
}
const pool = new Pool({ connectionString: env.databaseUrl });
await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
await pool.end();
console.log("Migraciones aplicadas");
