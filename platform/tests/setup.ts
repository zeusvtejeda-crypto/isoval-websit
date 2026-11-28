import { existsSync, readFileSync } from "node:fs";
// Next.js no lee .env.local cuando NODE_ENV=test, así que lo cargamos a mano (sin sobrescribir lo ya definido).
if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1]! in process.env)) process.env[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
  }
}
process.env.APP_ENV = "test";
if (!/_test\b/.test(process.env.TEST_DATABASE_URL ?? "")) {
  throw new Error("TEST_DATABASE_URL debe apuntar a una BD *_test");
}
