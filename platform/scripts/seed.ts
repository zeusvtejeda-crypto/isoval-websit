import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());
// import dinámico: el pool de BD se crea al importar y necesita las variables ya cargadas
const { seedExercises, seedDemo } = await import("../src/server/seed");
const { pool } = await import("../src/db/client");

console.log("Ejercicios:", await seedExercises());
if (process.argv.includes("--demo")) {
  if (process.env.APP_ENV === "production") { console.error("--demo no se permite en producción"); process.exit(1); }
  console.log(await seedDemo());
}
await pool.end();
