// Mide la latencia del BACKEND (no de voz) en modo simulado, con latencia de agenda inyectada.
import http from 'node:http';
import { buildApp } from '../src/server.js';
import { Store } from '../src/store.js';
import { SimCalendar } from '../src/calendar-sim.js';
import { SimWhatsApp } from '../src/whatsapp.js';
const T = 'x'.repeat(32);
const lag = +process.argv[2] || 0, N = 30;
const app = buildApp({ MODE: 'sim', TOOLS_AUTH_TOKEN: T }, { calendar: new SimCalendar({ latencyMs: lag }), whatsapp: new SimWhatsApp(), store: new Store(null), log: () => {} });
const srv = http.createServer(app.handler); await new Promise((r) => srv.listen(0, r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (t, b) => { const s = performance.now(); const r = await fetch(`${base}/tools/${t}`, { method: 'POST', headers: { authorization: 'Bearer ' + T, 'content-type': 'application/json' }, body: JSON.stringify(b) }); const j = await r.json(); return [performance.now() - s, j]; };
const pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1);
const A = [], B = [], W = [], E2E = [];
for (let i = 0; i < N; i++) {
  const t0 = performance.now();
  const [a, av] = await call('check_availability', { service_id: 'consulta_inicial' });
  const slot = av.slots[0];
  const [b, bk] = await call('book_appointment', { conversation_id: 'c' + i, service_id: 'consulta_inicial', start: av.slots[i % av.slots.length].start, name: 'Prueba', contact_phone: '+5231100000' + String(i).padStart(2, '0'), whatsapp_opt_in: true, caller_confirmed: true });
  let w = 0; if (bk.status === 'confirmed') [w] = await call('send_whatsapp_confirmation', { booking_id: bk.booking_id });
  A.push(a); B.push(b); W.push(w); E2E.push(performance.now() - t0);
}
console.log(`latencia agenda simulada=${lag}ms, N=${N} (ms)  p50 / p95`);
for (const [n, x] of [['check_availability', A], ['book_appointment', B], ['send_whatsapp', W], ['flujo 3 herramientas', E2E]]) console.log(n.padEnd(22), pct(x, .5), '/', pct(x, .95));
srv.close();
