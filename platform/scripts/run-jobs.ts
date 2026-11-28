import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());
const { runTick } = await import("../src/server/services/automations");
const { pool } = await import("../src/db/client");
console.log(await runTick());
await pool.end();
