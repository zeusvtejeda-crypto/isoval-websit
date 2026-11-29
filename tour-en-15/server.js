'use strict';
// Tour en 15 · servidor sin dependencias (solo Node + ffmpeg/ffprobe del sistema).
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const MUSIC = path.join(__dirname, 'assets', 'music.m4a');
const WORK = path.join(os.tmpdir(), 'tour-en-15');
fs.mkdirSync(WORK, { recursive: true });

const W = 1080, H = 1920, FPS = 30, TOTAL = 15, XF = 0.4;
const SCENES = [4, 4, 3, 4];            // segundos por escena (suman 15)
const MAX_PHOTO = 25 * 1024 * 1024, MAX_OVERLAY = 6 * 1024 * 1024;
const MAX_JOBS = 60, MAX_PARALLEL = 2, JOB_TTL = 60 * 60 * 1000;

const jobs = new Map();
const queue = [];
let running = 0;

// ---------- utilidades ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.mp4': 'video/mp4', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const send = (res, code, obj) => { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(b); };
const clamp01 = (v, d = 0.5) => (Number.isFinite(+v) ? Math.min(1, Math.max(0, +v)) : d);

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(Object.assign(new Error('Archivo demasiado grande'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
function sniff(buf) {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}
function run(cmd, args, { onLine } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; if (onLine) d.toString().split('\n').forEach((l) => l && onLine(l)); });
    p.stderr.on('data', (d) => { err += d; if (err.length > 20000) err = err.slice(-20000); });
    p.on('error', (e) => reject(new Error(`No se pudo ejecutar ${cmd}: ${e.message}`)));
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(Object.assign(new Error(`${cmd} terminó con código ${code}`), { stderr: err }))));
  });
}
async function probeSize(file) {
  const out = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', file]);
  const m = out.trim().match(/^(\d+)x(\d+)/);
  if (!m) throw new Error('Imagen ilegible');
  return { w: +m[1], h: +m[2] };
}

// ---------- render ----------
// Zoom/desplazamiento por escena: [zoom inicial, zoom final, px0, px1, py0, py1]
const MOTION = [
  [1.0, 1.14, 0.30, 0.70, 0.5, 0.5],   // acercamiento suave con deriva a la derecha
  [1.10, 1.10, 0.0, 1.0, 0.5, 0.5],    // paneo horizontal
  [1.16, 1.0, 0.70, 0.30, 0.65, 0.4],  // alejamiento
  [1.0, 1.12, 0.5, 0.5, 0.75, 0.25],   // acercamiento con inclinación hacia arriba
];

function canvasFilter(photo, { w, h }) {
  const S = 2;                                    // lienzo al doble de resolución para zoom sin saltos
  const CW = W * S, CH = H * S;
  if (photo.mode === 'fit') {
    return `[0:v]split[a][b];` +
      `[a]scale=${W / 5}:${H / 5}:force_original_aspect_ratio=increase,crop=${W / 5}:${H / 5},gblur=sigma=9,eq=brightness=-0.10:saturation=1.05,scale=${CW}:${CH}:flags=bicubic[bg];` +
      `[b]scale=${CW}:${CH}:force_original_aspect_ratio=decrease:flags=lanczos[fg];` +
      `[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1`;
  }
  return `[0:v]crop=w='min(iw,ih*9/16)':h='min(ih,iw*16/9)':x='(iw-ow)*${photo.fx}':y='(ih-oh)*${photo.fy}',` +
    `scale=${CW}:${CH}:flags=lanczos,setsar=1`;
}
function zoompanFilter(i, frames) {
  const [z0, z1, x0, x1, y0, y1] = MOTION[i];
  const p = `(on/${frames})`;
  const e = `(${p}*${p}*(3-2*${p}))`;
  return `zoompan=z='${z0}+(${z1}-${z0})*${e}':x='(iw-iw/zoom)*(${x0}+(${x1}-${x0})*${e})':y='(ih-ih/zoom)*(${y0}+(${y1}-${y0})*${e})':d=${frames}:s=${W}x${H}:fps=${FPS}`;
}

async function render(job) {
  const d = job.dir;
  const set = (patch) => Object.assign(job, patch);
  const { photos, music } = job.settings;
  // Etapa 1: lienzos 2160x3840 con el encuadre elegido
  for (let i = 0; i < 4; i++) {
    const src = path.join(d, `photo${i}.${job.ext[i]}`);
    const size = await probeSize(src);
    await run('ffmpeg', ['-y', '-v', 'error', '-i', src, '-filter_complex', canvasFilter(photos[i], size), '-frames:v', '1', '-q:v', '2', path.join(d, `canvas${i}.jpg`)]);
    set({ progress: 0.02 + 0.06 * (i + 1) / 4 });
  }
  // Etapa 2: animación, transiciones, textos y audio en una sola pasada
  const frames = SCENES.map((s, i) => Math.round((s + (i < 3 ? XF : 0)) * FPS));
  const args = ['-y', '-v', 'error', '-nostats', '-progress', 'pipe:1'];
  for (let i = 0; i < 4; i++) args.push('-i', path.join(d, `canvas${i}.jpg`));
  args.push('-loop', '1', '-framerate', String(FPS), '-t', String(TOTAL), '-i', path.join(d, 'title.png'));
  args.push('-loop', '1', '-framerate', String(FPS), '-t', String(TOTAL), '-i', path.join(d, 'cta.png'));
  if (music) args.push('-i', MUSIC); else args.push('-f', 'lavfi', '-t', String(TOTAL), '-i', 'anullsrc=r=44100:cl=stereo');
  const f = [];
  for (let i = 0; i < 4; i++) f.push(`[${i}:v]${zoompanFilter(i, frames[i])},format=yuv420p,setsar=1[v${i}]`);
  let acc = SCENES[0];
  f.push(`[v0][v1]xfade=transition=fade:duration=${XF}:offset=${acc}[x1]`);
  acc += SCENES[1];
  f.push(`[x1][v2]xfade=transition=fade:duration=${XF}:offset=${acc}[x2]`);
  acc += SCENES[2];
  f.push(`[x2][v3]xfade=transition=fade:duration=${XF}:offset=${acc}[x3]`);
  f.push(`[4:v]format=rgba,fade=t=in:st=0.3:d=0.6:alpha=1,fade=t=out:st=3.2:d=0.5:alpha=1[ti]`);
  f.push(`[5:v]format=rgba,fade=t=in:st=11.5:d=0.6:alpha=1[cta]`);
  f.push(`[x3][ti]overlay=0:0:format=auto[o1]`);
  f.push(`[o1][cta]overlay=0:0:format=auto,format=yuv420p,setsar=1[vout]`);
  f.push(`[6:a]aresample=44100,apad=whole_dur=${TOTAL},atrim=0:${TOTAL},asetpts=N/SR/TB[aout]`);
  const outFile = path.join(d, 'tour.mp4');
  args.push('-filter_complex', f.join(';'), '-map', '[vout]', '-map', '[aout]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-profile:v', 'high', '-level', '4.2', '-pix_fmt', 'yuv420p',
    '-r', String(FPS), '-g', '60', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-ac', '2', '-t', String(TOTAL), '-movflags', '+faststart', outFile);
  await run('ffmpeg', args, {
    onLine: (l) => {
      const m = l.match(/^out_time_(?:us|ms)=(\d+)/);
      if (m) set({ progress: Math.min(0.99, 0.08 + 0.91 * (Number(m[1]) / 1e6 / TOTAL)) });
    },
  });
  const st = fs.statSync(outFile);
  set({ status: 'done', progress: 1, size: st.size });
}

function pump() {
  while (running < MAX_PARALLEL && queue.length) {
    const job = queue.shift();
    running++;
    job.status = 'rendering';
    render(job).catch((e) => {
      console.error(`[job ${job.id}]`, e.message, e.stderr ? '\n' + e.stderr.split('\n').slice(-8).join('\n') : '');
      job.status = 'error';
      job.error = 'No pudimos generar el video. Tus fotos y ajustes siguen guardados: intenta de nuevo.';
    }).finally(() => { running--; pump(); });
  }
}

// ---------- API ----------
async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean); // api, jobs, id, ...
  if (req.method === 'POST' && parts.length === 2 && parts[1] === 'jobs') {
    if (jobs.size >= MAX_JOBS) return send(res, 503, { error: 'Servidor ocupado. Intenta en unos minutos.' });
    const id = crypto.randomBytes(9).toString('hex');
    const dir = path.join(WORK, id); fs.mkdirSync(dir, { recursive: true });
    jobs.set(id, { id, dir, status: 'created', progress: 0, ext: [], created: Date.now(), have: new Set() });
    return send(res, 201, { id });
  }
  const job = jobs.get(parts[2]);
  if (parts[1] !== 'jobs' || !job) return send(res, 404, { error: 'Trabajo no encontrado' });

  if (req.method === 'POST' && parts[3] === 'photos' && /^[0-3]$/.test(parts[4] || '')) {
    if (job.status !== 'created') return send(res, 409, { error: 'El trabajo ya inició' });
    const i = +parts[4];
    const body = await readBody(req, MAX_PHOTO);
    const kind = sniff(body);
    if (!kind) return send(res, 415, { error: `La foto ${i + 1} no es JPG, PNG o WebP.` });
    const file = path.join(job.dir, `photo${i}.${kind}`);
    fs.writeFileSync(file, body);
    try { const s = await probeSize(file); if (s.w < 200 || s.h < 200) return send(res, 422, { error: `La foto ${i + 1} es demasiado pequeña.` }); }
    catch { return send(res, 422, { error: `No pudimos leer la foto ${i + 1}. Prueba con otra imagen.` }); }
    job.ext[i] = kind; job.have.add('p' + i);
    return send(res, 200, { ok: true });
  }
  if (req.method === 'POST' && parts[3] === 'overlays' && /^(title|cta)$/.test(parts[4] || '')) {
    const body = await readBody(req, MAX_OVERLAY);
    if (sniff(body) !== 'png') return send(res, 415, { error: 'Overlay inválido' });
    fs.writeFileSync(path.join(job.dir, `${parts[4]}.png`), body); job.have.add(parts[4]);
    return send(res, 200, { ok: true });
  }
  if (req.method === 'POST' && parts[3] === 'render') {
    if (job.status !== 'created') return send(res, 409, { error: 'El trabajo ya inició' });
    let s; try { s = JSON.parse((await readBody(req, 50000)).toString() || '{}'); } catch { return send(res, 400, { error: 'Ajustes inválidos' }); }
    const missing = [0, 1, 2, 3].filter((i) => !job.have.has('p' + i));
    if (missing.length || !job.have.has('title') || !job.have.has('cta')) return send(res, 400, { error: 'Faltan fotos o textos por subir.' });
    const arr = Array.isArray(s.photos) ? s.photos : [];
    job.settings = {
      music: s.music === true,
      name: String(s.name || 'tour').slice(0, 80),
      photos: [0, 1, 2, 3].map((i) => ({ mode: arr[i] && arr[i].mode === 'fit' ? 'fit' : 'fill', fx: clamp01(arr[i] && arr[i].fx), fy: clamp01(arr[i] && arr[i].fy) })),
    };
    job.status = 'queued'; queue.push(job); pump();
    return send(res, 202, { ok: true });
  }
  if (req.method === 'GET' && !parts[3]) {
    return send(res, 200, { status: job.status, progress: job.progress || 0, error: job.error || null, queued: queue.indexOf(job) + 1 });
  }
  if ((req.method === 'GET' || req.method === 'HEAD') && parts[3] === 'video') {
    const file = path.join(job.dir, 'tour.mp4');
    if (job.status !== 'done' || !fs.existsSync(file)) return send(res, 404, { error: 'El video aún no está listo' });
    const size = fs.statSync(file).size;
    const slug = (job.settings.name || 'tour').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'tour';
    const headers = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
    if (url.searchParams.has('download')) headers['Content-Disposition'] = `attachment; filename="tour-en-15-${slug}.mp4"`;
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    let start = 0, end = size - 1, code = 200;
    if (m) {
      if (m[1] === '' && m[2] !== '') { start = Math.max(0, size - +m[2]); } else { start = m[1] ? +m[1] : 0; if (m[2]) end = Math.min(+m[2], size - 1); }
      if (start > end || start >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
      code = 206; headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    }
    headers['Content-Length'] = end - start + 1;
    res.writeHead(code, headers);
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  return send(res, 404, { error: 'No encontrado' });
}

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('No encontrado'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/healthz') return send(res, 200, { ok: true });
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    return serveStatic(req, res, url);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, e.code === 413 ? 413 : 500, { error: e.code === 413 ? 'La foto pesa demasiado (máx. 25 MB).' : 'Error interno del servidor.' });
    else res.end();
  }
});

setInterval(() => {
  const now = Date.now();
  for (const [id, j] of jobs) if (now - j.created > JOB_TTL && j.status !== 'rendering') { fs.rm(j.dir, { recursive: true, force: true }, () => {}); jobs.delete(id); }
}, 5 * 60 * 1000).unref();

if (require.main === module) {
  run('ffmpeg', ['-version']).then(() => server.listen(PORT, () => console.log(`Tour en 15 → http://localhost:${PORT}`)))
    .catch(() => { console.error('ffmpeg no está instalado o no está en el PATH.'); process.exit(1); });
}
module.exports = { server };
