import crypto from 'node:crypto';
import { localDate, localHHMM, dayKey } from './tz.js';

const toMin = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };

export function isOpen(cfg, now = new Date()) {
  const ranges = cfg.handoff.hours[dayKey(localDate(now, cfg.timezone))] || [];
  const m = toMin(localHHMM(now, cfg.timezone));
  return ranges.some(([a, b]) => m >= toMin(a) && m < toMin(b));
}

export function humanAvailability(cfg, now = new Date()) {
  const open = isOpen(cfg, now);
  return open
    ? { human_available: true, message: 'Hay atención humana. Avisa que lo transferirás y usa la herramienta transfer_to_number.' }
    : { human_available: false, message: 'Fuera de horario de atención humana. Toma un mensaje con take_message y avisa que le devolverán la llamada en horario laboral.' };
}

export function takeMessage(store, input, now = new Date()) {
  const id = 'msg_' + crypto.createHash('sha256').update(`${input.conversation_id}|${input.reason}|${input.message}`).digest('hex').slice(0, 12);
  if (!store.data.messages.some((m) => m.id === id)) {
    store.data.messages.push({ id, ...input, created_at: now.toISOString(), status: 'pending_callback' });
    store.save();
  }
  return { status: 'saved', message_id: id };
}
