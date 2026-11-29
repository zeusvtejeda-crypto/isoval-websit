// E2E: node test/e2e.js  (requiere servidor en BASE, playwright y ffprobe)
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE || 'http://localhost:3111';
const out = path.join(__dirname, 'out');
const assert = (c, m) => { if (!c) { console.error('FALLÓ:', m); process.exit(1); } console.log('ok  ', m); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { console.error('pageerror', e); process.exit(1); });
  await p.goto(BASE);
  await p.screenshot({ path: out + '/s1-empty.png' });
  await p.click('#next'); // paso 2 sin fotos
  assert(await p.isDisabled('#next'), '«Generar video» deshabilitado sin fotos');
  await p.click('#back');
  const files = ['sala', 'dorm', 'cocina', 'bano'].map((n) => `${out}/${n}.jpg`);
  for (let i = 0; i < 4; i++) {
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click(`.slot[data-i="${i}"] .btn[data-act=pick]`)]);
    await fc.setFiles(files[i]);
    await p.waitForSelector(`.slot[data-i="${i}"].filled`);
  }
  // reordenar: bajar Sala
  await p.click('.slot[data-i="0"] [data-act=down]');
  assert((await p.textContent('.slot[data-i="1"] .room')) === 'Sala', 'reordenar escenas');
  await p.click('.slot[data-i="1"] [data-act=up]');
  await p.screenshot({ path: out + '/s1-full.png' });
  await p.click('#next');
  assert((await p.textContent('#next')).includes('Generar video') && !(await p.isDisabled('#next')), '«Generar video» habilitado con 4 fotos');
  await p.fill('#title', 'Casa Lomas del Sol');
  await p.click('#sceneTabs button[data-i="2"]');
  await p.click('#modeSeg [data-mode=fit]');
  await p.click('#sceneTabs button[data-i="0"]');
  await p.check('#safeToggle');
  await p.screenshot({ path: out + '/s2.png' });
  await p.uncheck('#safeToggle');
  // fallo simulado en el primer intento de render
  let failed = false;
  await p.route('**/api/jobs/*/render', (r) => { if (!failed) { failed = true; r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"Fallo simulado del servidor."}' }); } else r.continue(); });
  await p.click('#next');
  await p.waitForSelector('#errBox:not([hidden])');
  assert(await p.getAttribute('#download', 'aria-disabled') === 'true', 'Descargar deshabilitado tras error');
  await p.screenshot({ path: out + '/s3-error.png' });
  await p.click('#retry');
  await p.waitForSelector('#download[aria-disabled=false]', { timeout: 180000 });
  await p.waitForSelector('#video[data-ready="1"]');
  await p.screenshot({ path: out + '/s3-done.png' });
  const info = await p.evaluate(() => { const v = document.querySelector('#video'); return { d: v.duration, w: v.videoWidth, h: v.videoHeight }; });
  console.log('video en navegador:', info);
  assert(Math.abs(info.d - 15) < 0.2 && info.w === 1080 && info.h === 1920, 'el navegador reproduce 1080×1920 de 15 s');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#download')]);
  const file = out + '/descarga.mp4'; await dl.saveAs(file);
  console.log('descarga:', dl.suggestedFilename());
  const pr = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,profile,width,height,pix_fmt,r_frame_rate,nb_frames,duration:format=duration', '-of', 'json', file]).toString());
  console.log(JSON.stringify(pr));
  const v = pr.streams.find((s) => s.width);
  assert(v.codec_name === 'h264' && v.width === 1080 && v.height === 1920 && v.pix_fmt === 'yuv420p', 'H.264 yuv420p 1080×1920');
  assert(Math.abs(+pr.format.duration - 15) < 0.1, 'duración del archivo ≈ 15 s (' + pr.format.duration + ')');
  assert(pr.streams.some((s) => s.codec_name === 'aac'), 'pista de audio AAC');
  await b.close();
  console.log('TODO OK');
})();
