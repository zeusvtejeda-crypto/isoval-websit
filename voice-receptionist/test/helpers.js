import http from 'node:http';
import { buildApp } from '../src/server.js';
import { Store } from '../src/store.js';
import { SimCalendar } from '../src/calendar-sim.js';
import { SimWhatsApp } from '../src/whatsapp.js';

export const TOKEN = 't'.repeat(32);
export async function start(over = {}) {
  const calendar = over.calendar || new SimCalendar();
  const whatsapp = over.whatsapp || new SimWhatsApp();
  const app = buildApp({ MODE: 'sim', TOOLS_AUTH_TOKEN: TOKEN, WHATSAPP_APP_SECRET: 'sec', WHATSAPP_VERIFY_TOKEN: 'vt' },
    { calendar, whatsapp, store: new Store(null), log: () => {}, verifyDelayMs: 1 });
  const server = http.createServer(app.handler);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (tool, body, headers = { authorization: 'Bearer ' + TOKEN }) => {
    const r = await fetch(`${base}/tools/${tool}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  return { app, calendar, whatsapp, call, base, close: () => server.close() };
}
export const bookBody = (slot, extra = {}) => ({
  conversation_id: 'conv_1', service_id: 'consulta_inicial', start: slot.start, name: 'Ana Prueba',
  contact_phone: '+523110000001', whatsapp_opt_in: true, caller_confirmed: true, ...extra,
});
