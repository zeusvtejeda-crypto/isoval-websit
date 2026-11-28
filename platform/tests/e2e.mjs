// E2E móvil + accesibilidad. Uso: BASE_URL=http://localhost:3000 E2E_EMAIL=... E2E_PASSWORD=... node tests/e2e.mjs
// Crea un cliente de prueba por la UI y recorre su app en varios tamaños. Usar SOLO contra desarrollo/staging.
import { chromium } from "playwright";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const axeSrc = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const fails = []; const check = (ok, msg) => { console.log(ok ? "✓" : "✗", msg); if (!ok) fails.push(msg); };
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const axe = async (page, name) => {
  await page.evaluate(axeSrc);
  const r = await page.evaluate(() => axe.run(document, { runOnly: ["wcag2a", "wcag2aa"], rules: { "color-contrast": { enabled: false } } }));
  check(r.violations.length === 0, `axe ${name}: ${r.violations.map((v) => v.id).join(",") || "sin infracciones"}`);
};
const t = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
await t.goto(`${BASE}/login`); await t.fill("#email", process.env.E2E_EMAIL ?? "entrenador@demo.local"); await t.fill("#password", process.env.E2E_PASSWORD ?? "demo-password-123"); await t.click("button.btn");
await t.waitForURL("**/dashboard"); check(true, "login entrenador"); await axe(t, "dashboard");
await t.goto(`${BASE}/clients/new`); await t.fill("#name", `E2E ${Date.now()}`); await t.click("main form button.btn");
await t.waitForSelector("code"); const link = (await t.textContent("code")).trim(); check(/\/c\/[\w-]{20,}$/.test(link), "enlace privado generado");
for (const [w, h] of [[320, 667], [390, 844], [844, 390]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 800, hasTouch: true }); const p = await ctx.newPage();
  await p.goto(link); await p.waitForSelector(".hero");
  check(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `sin scroll horizontal a ${w}×${h}`);
  if (w === 390) { await axe(p, "cliente/inicio"); for (const s of ["history", "progress", "messages"]) { await p.goto(`${link}/${s}`); await axe(p, `cliente/${s}`); } }
  await ctx.close();
}
await browser.close(); process.exit(fails.length ? 1 : 0);
