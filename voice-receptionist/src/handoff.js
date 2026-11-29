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

const REASON = { out_of_hours: 'fuera de horario', unanswered_question: 'pregunta sin respuesta', callback_request: 'pide llamada', other: 'otro' };

/** Guarda el mensaje (idempotente) y avisa al dueño por WhatsApp (plantilla aprobada; solo si hay destino). */
export async function takeMessage({ store, whatsapp, ownerPhone, log = () => {} }, input, now = new Date()) {
  const id = 'msg_' + crypto.createHash('sha256').update(`${input.conversation_id}|${input.reason}|${input.message}`).digest('hex').slice(0, 12);
  const isNew = await store.addMessage({ id, ...input, created_at: now.toISOString(), status: 'pending_callback' });
  let owner_notified = false;
  if (isNew && ownerPhone) {
    try {
      await whatsapp.sendTemplate({
        to: ownerPhone, template: process.env.WHATSAPP_OWNER_TEMPLATE || 'aviso_mensaje', bookingId: id,
        params: [REASON[input.reason], input.name || 'sin nombre', input.contact_phone, input.message.slice(0, 300)],
      });
      owner_notified = true;
    } catch (e) { log('owner_notify_failed', { code: e.code }); }
  }
  return { status: 'saved', message_id: id, owner_notified };
}
