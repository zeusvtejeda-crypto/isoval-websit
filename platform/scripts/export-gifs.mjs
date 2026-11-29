// Exporta cada animación 3D a un GIF en bucle (public/gif/<slug>.gif). Requiere el servidor en desarrollo/local.
// Uso: PW_CHROMIUM=/ruta/chromium BASE_URL=http://localhost:3000 node scripts/export-gifs.mjs [slug ...]
import { chromium } from "playwright";
import gifenc from "gifenc";
const { GIFEncoder, quantize, applyPalette } = gifenc;
import { PNG } from "pngjs";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const slugs = process.argv.slice(2).length ? process.argv.slice(2) : JSON.parse(readFileSync("scripts/.slugs.json", "utf8"));
const W = 420, H = 320, N = 36;
mkdirSync("public/gif", { recursive: true });
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
for (const slug of slugs) {
  await p.goto(`${BASE}/render/${slug}?view=oblique`); await p.waitForFunction(() => typeof window.__setT === "function");
  const meta = JSON.parse(readFileSync(`scripts/.dur.json`, "utf8"))[slug] ?? 4000;
  const gif = GIFEncoder();
  for (let i = 0; i < N; i++) {
    await p.evaluate((u) => window.__setT(u), i / N);
    const png = PNG.sync.read(await p.screenshot({ type: "png" }));
    const rgba = new Uint8Array(png.data.buffer, png.data.byteOffset, png.data.length);
    const pal = quantize(rgba, 128); gif.writeFrame(applyPalette(rgba, pal), W, H, { palette: pal, delay: Math.round(meta / N) });
  }
  gif.finish(); writeFileSync(`public/gif/${slug}.gif`, gif.bytes()); console.log("✓", slug, Math.round(gif.bytes().length / 1024) + " KB");
}
await b.close();
