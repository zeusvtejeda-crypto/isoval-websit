import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { start, bookBody, TOKEN } from './helpers.js';
import { isOpen } from '../src/handoff.js';
import { loadConfig } from '../src/server.js';
import { zonedToUtc } from '../src/tz.js';

const avail = async (t, extra = {}) =>
  (await t.call('check_availability', { service_id: 'consulta_inicial', ...extra })).body;

test('auth: sin token => 401; token incorrecto => 401', async () => {
  const t = await start();
  assert.equal((await t.call('check_availability', {}, {})).status, 401);
  assert.equal((await t.call('check_availability', {}, { authorization: 'Bearer x' })).status, 401);
  t.close();
});

test('validación: rechaza datos inválidos', async () => {
  const t = await start();
  assert.equal((await t.call('check_availability', { service_id: 'nope' })).status, 400);
  const a = await avail(t);
  assert.equal((await t.call('book_appointment', bookBody(a.slots[0], { contact_phone: '123' }))).status, 400);
  assert.equal((await t.call('book_appointment', bookBody(a.slots[0], { caller_confirmed: false }))).status, 400);
  t.close();
});

test('reserva exitosa: ofrece hasta 2 horarios, confirma y envía WhatsApp una sola vez', async () => {
  const t = await start();
  const a = await avail(t);
  assert.ok(a.slots.length >= 1 && a.slots.length <= 2);
  const r = await t.call('book_appointment', bookBody(a.slots[0]));
  assert.equal(r.body.status, 'confirmed');
  const id = r.body.booking_id;
  const w1 = await t.call('send_whatsapp_confirmation', { booking_id: id });
  const w2 = await t.call('send_whatsapp_confirmation', { booking_id: id });
  assert.equal(w1.body.status, 'accepted');
  assert.equal(w2.body.status, 'already_handled');
  assert.equal(t.whatsapp.sent.length, 1);
  assert.deepEqual(t.whatsapp.sent[0].params.slice(0, 2), ['ISOVAL Arquitectura y Construcción', 'consulta inicial sin costo']);
  t.close();
});

test('estado de entrega: aceptado != entregado (webhook firmado)', async () => {
  const t = await start();
  const a = await avail(t);
  const r = await t.call('book_appointment', bookBody(a.slots[0]));
  await t.call('send_whatsapp_confirmation', { booking_id: r.body.booking_id });
  const mid = t.whatsapp.sent[0].id;
  const rec = Object.values(t.app.store.data.bookings)[0];
  assert.equal(rec.notification.state, 'accepted');
  const raw = JSON.stringify({ entry: [{ changes: [{ value: { statuses: [{ id: mid, status: 'delivered' }] } }] }] });
  const bad = await fetch(t.base + '/webhooks/whatsapp', { method: 'POST', body: raw, headers: { 'x-hub-signature-256': 'sha256=00' } });
  assert.equal(bad.status, 401);
  const sig = 'sha256=' + crypto.createHmac('sha256', 'sec').update(raw).digest('hex');
  const ok = await fetch(t.base + '/webhooks/whatsapp', { method: 'POST', body: raw, headers: { 'x-hub-signature-256': sig } });
  assert.equal(ok.status, 200);
  assert.equal(rec.notification.state, 'delivered');
  t.close();
});

test('sin disponibilidad: agenda llena => lista vacía; horario ocupado => alternativas', async () => {
  const t = await start();
  const a = await avail(t);
  const slot = a.slots[0];
  const s = new Date(slot.start_utc);
  t.calendar.seed(s, new Date(s.getTime() + 3600000));
  const r = await t.call('book_appointment', bookBody(slot));
  assert.equal(r.body.status, 'slot_unavailable');
  assert.ok(r.body.alternatives.length >= 1);
  assert.ok(!r.body.alternatives.some((x) => x.start_utc === slot.start_utc));
  // agenda totalmente bloqueada
  t.calendar.seed(new Date(Date.now() - 864e5), new Date(Date.now() + 40 * 864e5));
  assert.equal((await avail(t)).none, true);
  t.close();
});

test('concurrencia: dos llamadas distintas, mismo horario => una confirmada, otra no', async () => {
  const t = await start({ calendar: undefined });
  t.calendar.latencyMs = 15;
  const a = await avail(t);
  const [x, y] = await Promise.all([
    t.call('book_appointment', bookBody(a.slots[0], { conversation_id: 'A' })),
    t.call('book_appointment', bookBody(a.slots[0], { conversation_id: 'B', name: 'Beto Prueba' })),
  ]);
  const st = [x.body.status, y.body.status].sort();
  assert.deepEqual(st, ['confirmed', 'slot_unavailable']);
  assert.equal([...t.calendar.events.values()].length, 1);
  t.close();
});

test('reintento idéntico (misma conversación/slot) no duplica', async () => {
  const t = await start();
  const a = await avail(t);
  const body = bookBody(a.slots[0]);
  const [x, y] = await Promise.all([t.call('book_appointment', body), t.call('book_appointment', body)]);
  const z = await t.call('book_appointment', body);
  assert.equal(x.body.status, 'confirmed'); assert.equal(y.body.status, 'confirmed'); assert.equal(z.body.replayed, true);
  assert.equal(t.calendar.events.size, 1);
  t.close();
});

test('timeout DESPUÉS de guardar: verifica y confirma sin duplicar', async () => {
  const t = await start();
  const a = await avail(t);
  t.calendar.faults.push('timeout_after_save');
  const r = await t.call('book_appointment', bookBody(a.slots[0]));
  assert.equal(r.body.status, 'confirmed');
  assert.equal(t.calendar.events.size, 1);
  t.close();
});

test('timeout ANTES de guardar: reintenta con la misma clave y confirma una vez', async () => {
  const t = await start();
  const a = await avail(t);
  t.calendar.faults.push('timeout_before_save');
  const r = await t.call('book_appointment', bookBody(a.slots[0]));
  assert.equal(r.body.status, 'confirmed');
  assert.equal(t.calendar.events.size, 1);
  t.close();
});

test('agenda caída: nunca devuelve confirmed (incierto) y luego reconcilia', async () => {
  const t = await start();
  const a = await avail(t);
  t.calendar.faults.push('error', 'error');
  const r = await t.call('book_appointment', bookBody(a.slots[0]));
  assert.equal(r.body.status, 'uncertain');
  assert.equal(t.calendar.events.size, 0);
  const again = await t.call('book_appointment', bookBody(a.slots[0]));
  assert.equal(again.body.status, 'confirmed');
  t.close();
});

test('fallo de WhatsApp: la reserva se conserva y no se reenvía', async () => {
  const t = await start();
  const a = await avail(t);
  const r = await t.call('book_appointment', bookBody(a.slots[0]));
  t.whatsapp.mode = 'fail';
  const w = await t.call('send_whatsapp_confirmation', { booking_id: r.body.booking_id });
  assert.equal(w.body.status, 'failed');
  assert.match(w.body.message, /verbal/);
  t.whatsapp.mode = 'ok';
  assert.equal((await t.call('send_whatsapp_confirmation', { booking_id: r.body.booking_id })).body.status, 'already_handled');
  assert.equal(t.whatsapp.sent.length, 0);
  assert.equal(t.calendar.events.size, 1);
  t.close();
});

test('timeout de WhatsApp => estado desconocido, sin reenvío (evita duplicar)', async () => {
  const t = await start();
  const a = await avail(t);
  const r = await t.call('book_appointment', bookBody(a.slots[0]));
  t.whatsapp.mode = 'timeout';
  assert.equal((await t.call('send_whatsapp_confirmation', { booking_id: r.body.booking_id })).body.whatsapp_state, 'unknown');
  t.close();
});

test('pregunta sin respuesta: se registra mensaje (idempotente) con teléfono', async () => {
  const t = await start();
  const body = { conversation_id: 'c9', reason: 'unanswered_question', contact_phone: '3110000002', message: '¿Hacen proyectos en Guadalajara?' };
  const a = await t.call('take_message', body), b = await t.call('take_message', body);
  assert.equal(a.body.status, 'saved'); assert.equal(a.body.message_id, b.body.message_id);
  assert.equal(t.app.store.data.messages.length, 1);
  assert.equal(t.app.store.data.messages[0].contact_phone, '+523110000002');
  t.close();
});

test('derivación: abierto vs fuera de horario (zona del negocio)', () => {
  const cfg = loadConfig();
  assert.equal(isOpen(cfg, zonedToUtc('2026-12-07', '10:00', cfg.timezone)), true);  // lunes
  assert.equal(isOpen(cfg, zonedToUtc('2026-12-07', '19:00', cfg.timezone)), false); // lunes noche
  assert.equal(isOpen(cfg, zonedToUtc('2026-12-06', '11:00', cfg.timezone)), false); // domingo
});

test('modo live exige interruptores explícitos', async () => {
  const { buildApp } = await import('../src/server.js');
  assert.throws(() => buildApp({ MODE: 'live', TOOLS_AUTH_TOKEN: 'x'.repeat(32) }), /puesta en marcha/);
});
