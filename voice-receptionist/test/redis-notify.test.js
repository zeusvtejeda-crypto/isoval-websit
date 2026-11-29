import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { RedisStore } from '../src/store.js';
import { SimCalendar } from '../src/calendar-sim.js';
import { SimWhatsApp } from '../src/whatsapp.js';
import { buildApp } from '../src/server.js';
import { TOKEN, start, bookBody } from './helpers.js';

// Upstash REST falso: GET/SET(NX,EX,PX)/EVAL (liberación comparada)
async function fakeUpstash() {
  const kv = new Map();
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c));
    req.on('end', () => {
      const [cmd, k, v, ...o] = JSON.parse(b);
      let result = null;
      if (cmd === 'GET') result = kv.get(k) ?? null;
      else if (cmd === 'SET') { if (o.includes('NX') && kv.has(k)) result = null; else { kv.set(k, v); result = 'OK'; } }
      else if (cmd === 'EVAL') { const [key, tok] = [o[0], o[1]]; if (kv.get(key) === tok) { kv.delete(key); result = 1; } else result = 0; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ result }));
    });
  });
  await new Promise((r) => srv.listen(0, r));
  return { url: `http://127.0.0.1:${srv.address().port}`, kv, close: () => srv.close() };
}

test('Redis: dos INSTANCIAS (serverless) con la misma agenda no doble-reservan el horario', async () => {
  const up = await fakeUpstash();
  const calendar = new SimCalendar({ latencyMs: 20 });
  const mk = () => {
    const app = buildApp({ MODE: 'sim', TOOLS_AUTH_TOKEN: TOKEN }, { calendar, whatsapp: new SimWhatsApp(), store: new RedisStore({ url: up.url, token: 't' }), log: () => {}, verifyDelayMs: 1 });
    const srv = http.createServer(app.handler);
    return new Promise((r) => srv.listen(0, () => r({ srv, base: `http://127.0.0.1:${srv.address().port}` })));
  };
  const [A, B] = await Promise.all([mk(), mk()]);
  const post = async (i, tool, body) => (await fetch(`${i.base}/tools/${tool}`, { method: 'POST', headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  const slot = (await post(A, 'check_availability', { service_id: 'diagnostico' })).slots[0];
  const [x, y] = await Promise.all([post(A, 'book_appointment', bookBody(slot, { conversation_id: 'A' })), post(B, 'book_appointment', bookBody(slot, { conversation_id: 'B' }))]);
  assert.deepEqual([x.status, y.status].sort(), ['confirmed', 'slot_unavailable']);
  assert.equal(calendar.events.size, 1);
  // reintento desde la OTRA instancia: replay, sin duplicar
  const winner = x.status === 'confirmed' ? ['A', x] : ['B', y];
  const again = await post(winner[0] === 'A' ? B : A, 'book_appointment', bookBody(slot, { conversation_id: winner[0] }));
  assert.equal(again.replayed, true); assert.equal(calendar.events.size, 1);
  // WhatsApp: un solo envío aunque lleguen dos solicitudes a distintas instancias
  const [w1, w2] = await Promise.all([post(A, 'send_whatsapp_confirmation', { booking_id: winner[1].booking_id }), post(B, 'send_whatsapp_confirmation', { booking_id: winner[1].booking_id })]);
  assert.deepEqual([w1.status, w2.status].sort(), ['accepted', 'already_handled']);
  A.srv.close(); B.srv.close(); up.close();
});

test('aviso al dueño por WhatsApp al tomar mensaje (una vez; fallo no rompe)', async () => {
  const t = await start();
  t.app = t.app; // el helper no define OWNER_NOTIFY_PHONE: lo construimos aparte
  t.close();
  const wa = new SimWhatsApp();
  const app = buildApp({ MODE: 'sim', TOOLS_AUTH_TOKEN: TOKEN, OWNER_NOTIFY_PHONE: '+523114957286' }, { calendar: new SimCalendar(), whatsapp: wa, log: () => {} });
  const srv = http.createServer(app.handler); await new Promise((r) => srv.listen(0, r));
  const call = async (b) => (await fetch(`http://127.0.0.1:${srv.address().port}/tools/take_message`, { method: 'POST', headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: JSON.stringify(b) })).json();
  const body = { conversation_id: 'z1', reason: 'out_of_hours', contact_phone: '3110000003', name: 'Luis', message: 'Quiere logística para su tienda' };
  const a = await call(body), b = await call(body);
  assert.equal(a.owner_notified, true); assert.equal(b.owner_notified, false);
  assert.equal(wa.sent.length, 1); assert.equal(wa.sent[0].to, '+523114957286'); assert.equal(wa.sent[0].template, 'aviso_mensaje');
  wa.mode = 'fail';
  const c = await call({ ...body, conversation_id: 'z2' });
  assert.equal(c.status, 'saved'); assert.equal(c.owner_notified, false);
  srv.close();
});

test('live exige Redis', () => {
  assert.throws(() => buildApp({ MODE: 'live', ENABLE_REAL_CALENDAR: 'true', ENABLE_REAL_WHATSAPP: 'true', TOOLS_AUTH_TOKEN: 'x'.repeat(32) }, { calendar: {}, whatsapp: {} }), /Redis|UPSTASH/);
});
