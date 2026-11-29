import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Store, RedisStore } from './store.js';
import { createAgent as defaultCreateAgent } from './elevenlabs-agent.js';
import { SimCalendar } from './calendar-sim.js';
import { GoogleCalendar } from './calendar-google.js';
import { SimWhatsApp, CloudWhatsApp, verifySignature } from './whatsapp.js';
import { BookingService } from './bookings.js';
import { humanAvailability, takeMessage } from './handoff.js';
import * as V from './validate.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const loadConfig = () => JSON.parse(fs.readFileSync(path.join(here, '../config/business.json'), 'utf8'));

function authOk(req, token) {
  const h = req.headers.authorization || '';
  const a = crypto.createHash('sha256').update(h).digest();
  const b = crypto.createHash('sha256').update('Bearer ' + token).digest();
  return !!token && crypto.timingSafeEqual(a, b);
}

function readBody(req, limit = 16 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(Object.assign(new Error('payload'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export function buildApp(env = process.env, overrides = {}) {
  const cfg = overrides.cfg || loadConfig();
  const live = env.MODE === 'live';
  if (live && (env.ENABLE_REAL_CALENDAR !== 'true' || env.ENABLE_REAL_WHATSAPP !== 'true'))
    throw new Error('MODE=live requiere ENABLE_REAL_CALENDAR=true y ENABLE_REAL_WHATSAPP=true (puesta en marcha autorizada)');
  const token = env.TOOLS_AUTH_TOKEN;
  if (!token || token.length < 24) throw new Error('TOOLS_AUTH_TOKEN (>=24 chars) es obligatorio');
  const calendar = overrides.calendar || (live ? new GoogleCalendar(env) : new SimCalendar());
  const whatsapp = overrides.whatsapp || (live ? new CloudWhatsApp(env) : new SimWhatsApp());
  const redisUrl = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const redisToken = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  const store = overrides.store || (redisUrl
    ? new RedisStore({ url: redisUrl, token: redisToken })
    : live ? (() => { throw new Error('MODE=live requiere UPSTASH_REDIS_REST_URL/TOKEN (estado y candado distribuido)'); })()
    : new Store(env.DATA_DIR || null));
  const log = overrides.log || ((evt, d = {}) => console.log(JSON.stringify({ t: new Date().toISOString(), evt, ...d })));
  const svc = new BookingService({ cfg, calendar, whatsapp, store, log, verifyDelayMs: overrides.verifyDelayMs ?? 150 });

  const hits = new Map(); // límite simple: 120 req/min por IP
  const limited = (ip) => { const m = Math.floor(Date.now() / 60000); const k = ip + m; const c = (hits.get(k) || 0) + 1; hits.set(k, c); if (hits.size > 5000) hits.clear(); return c > 120; };

  const tools = {
    check_availability: async (b) => svc.checkAvailability(V.checkAvailabilityInput(b, cfg)),
    book_appointment: async (b) => svc.book(V.bookInput(b, cfg)),
    send_whatsapp_confirmation: async (b) => {
      if (typeof b.booking_id !== 'string' || !/^bk_[0-9a-f]{12}$/.test(b.booking_id)) throw new V.ValidationError('booking_id inválido');
      return svc.sendConfirmation(b.booking_id);
    },
    check_human_availability: async () => humanAvailability(cfg),
    take_message: async (b) => takeMessage({ store, whatsapp, ownerPhone: env.OWNER_NOTIFY_PHONE || null, log }, V.messageInput(b)),
    get_faq: async () => ({ faq: cfg.faq }),
  };

  const send = (res, code, obj, type = 'application/json') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(typeof obj === 'string' ? obj : JSON.stringify(obj)); };

  const handler = async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (url.pathname === '/health') return send(res, 200, { ok: true, mode: live ? 'live' : 'sim' });
      // Webhook de WhatsApp: autenticación propia (firma HMAC), no el token de herramientas
      if (url.pathname === '/webhooks/whatsapp') {
        if (req.method === 'GET') {
          const ok = url.searchParams.get('hub.mode') === 'subscribe' && env.WHATSAPP_VERIFY_TOKEN && url.searchParams.get('hub.verify_token') === env.WHATSAPP_VERIFY_TOKEN;
          return ok ? send(res, 200, url.searchParams.get('hub.challenge') || '', 'text/plain') : send(res, 403, { error: 'forbidden' });
        }
        const raw = await readBody(req, 256 * 1024);
        if (!verifySignature(raw, req.headers['x-hub-signature-256'], env.WHATSAPP_APP_SECRET)) return send(res, 401, { error: 'bad_signature' });
        const body = JSON.parse(raw.toString('utf8') || '{}');
        for (const e of body.entry || []) for (const c of e.changes || []) for (const s of c.value?.statuses || []) await svc.applyStatus(s.id, s.status);
        return send(res, 200, { ok: true });
      }
      // Alta única del agente en ElevenLabs con las claves del propio servidor. Tras el primer éxito queda cerrada.
      if (url.pathname === '/setup/elevenlabs') {
        if (req.method !== 'POST') return send(res, 405, { error: 'method' });
        if (limited(req.socket.remoteAddress || '?')) return send(res, 429, { error: 'rate_limited' });
        const prev = await store.setupGet('elevenlabs');
        if (prev?.state === 'done') return send(res, 200, { already: true, agent_id: prev.agent_id });
        if (!(await store.setupClaim('elevenlabs'))) return send(res, 409, { error: 'in_progress' });
        try {
          const out = await (overrides.createAgent || defaultCreateAgent)({ ...env, PUBLIC_BASE_URL: env.PUBLIC_BASE_URL || `https://${req.headers.host}` });
          await store.setupPut('elevenlabs', { state: 'done', agent_id: out.agent_id, at: new Date().toISOString() });
          return send(res, 201, { created: true, agent_id: out.agent_id });
        } catch (e) {
          await store.setupPut('elevenlabs', null);
          return send(res, 502, { error: 'elevenlabs', detail: e.message });
        }
      }
      const m = url.pathname.match(/^\/tools\/([a-z_]+)$/);
      if (!m || !tools[m[1]]) return send(res, 404, { error: 'not_found' });
      if (limited(req.socket.remoteAddress || '?')) return send(res, 429, { error: 'rate_limited' });
      if (!authOk(req, token)) return send(res, 401, { error: 'unauthorized' });
      if (req.method !== 'POST') return send(res, 405, { error: 'method' });
      if (!(req.headers['content-type'] || '').startsWith('application/json')) return send(res, 415, { error: 'content_type' });
      const raw = await readBody(req);
      let body; try { body = JSON.parse(raw.toString('utf8') || '{}'); } catch { throw new V.ValidationError('JSON inválido'); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new V.ValidationError('cuerpo inválido');
      const out = await tools[m[1]](body);
      return send(res, 200, out);
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) log('server_error', { msg: e.message });
      return send(res, status, { error: status === 500 ? 'internal' : e.message });
    }
  };
  return { handler, svc, calendar, whatsapp, store, cfg };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = buildApp();
  http.createServer(app.handler).listen(+process.env.PORT || 8787, () =>
    console.log(`voice-receptionist escuchando en :${process.env.PORT || 8787} (${process.env.MODE === 'live' ? 'LIVE' : 'SIM'})`));
}
