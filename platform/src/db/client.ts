import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/lib/env";
import * as schema from "./schema";

const g = globalThis as unknown as { __pool?: Pool };
export const pool = (g.__pool ??= new Pool({ connectionString: env.databaseUrl, max: 10 }));
export const db = drizzle(pool, { schema });
export type DB = typeof db;
export { schema };
