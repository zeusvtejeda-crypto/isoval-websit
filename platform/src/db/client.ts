import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/lib/env";
import * as schema from "./schema";

// Conexión perezosa: el build no necesita DATABASE_URL, solo el primer uso en ejecución.
const g = globalThis as unknown as { __pool?: Pool; __db?: NodePgDatabase<typeof schema> };
const getPool = () => (g.__pool ??= new Pool({ connectionString: env.databaseUrl, max: 10 }));
const getDb = () => (g.__db ??= drizzle(getPool(), { schema }));
export const pool = new Proxy({} as Pool, { get: (_, p) => { const t = getPool(); const v = Reflect.get(t, p); return typeof v === "function" ? v.bind(t) : v; } });
export const db = new Proxy({} as NodePgDatabase<typeof schema>, { get: (_, p) => { const t = getDb(); const v = Reflect.get(t, p); return typeof v === "function" ? v.bind(t) : v; } });
export type DB = NodePgDatabase<typeof schema>;
export { schema };
