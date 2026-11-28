export class ValidationError extends Error { constructor(msg) { super(msg); this.status = 400; } }

export function normalizePhone(raw, defaultCc = '52') {
  if (typeof raw !== 'string') return null;
  let d = raw.replace(/[\s().-]/g, '');
  if (/^\+[1-9]\d{9,14}$/.test(d)) return d;
  d = d.replace(/^\+/, '');
  if (/^\d{10}$/.test(d)) return `+${defaultCc}${d}`;
  if (/^\d{11,15}$/.test(d) && !d.startsWith('0')) return `+${d}`;
  return null;
}
export const maskPhone = (p) => (p ? p.slice(0, 3) + '•••' + p.slice(-2) : '');

const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
const isIso = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/.test(s) && !isNaN(Date.parse(s));
const str = (v, name, { min = 1, max = 200 } = {}) => {
  if (typeof v !== 'string' || v.trim().length < min || v.length > max) throw new ValidationError(`${name} inválido`);
  return v.trim().replace(/[\u0000-\u001f]/g, ' ');
};

export function checkAvailabilityInput(b, cfg) {
  const service_id = str(b.service_id, 'service_id', { max: 40 });
  if (!cfg.services.some((s) => s.id === service_id)) throw new ValidationError('service_id desconocido');
  const part = b.part_of_day ?? 'any';
  if (!['morning', 'afternoon', 'any'].includes(part)) throw new ValidationError('part_of_day inválido');
  if (b.from_date != null && !isDate(b.from_date)) throw new ValidationError('from_date inválido');
  const excluded = b.excluded_starts ?? [];
  if (!Array.isArray(excluded) || excluded.length > 20 || !excluded.every(isIso)) throw new ValidationError('excluded_starts inválido');
  return { service_id, part_of_day: part, from_date: b.from_date ?? null, excluded_starts: excluded };
}

export function bookInput(b, cfg) {
  const service_id = str(b.service_id, 'service_id', { max: 40 });
  if (!cfg.services.some((s) => s.id === service_id)) throw new ValidationError('service_id desconocido');
  if (!isIso(b.start)) throw new ValidationError('start inválido');
  if (b.caller_confirmed !== true) throw new ValidationError('falta confirmación explícita de la persona');
  const phone = normalizePhone(b.contact_phone);
  if (!phone) throw new ValidationError('contact_phone inválido');
  let wa = null;
  if (b.whatsapp_opt_in === true) {
    wa = normalizePhone(b.whatsapp_phone ?? b.contact_phone);
    if (!wa) throw new ValidationError('whatsapp_phone inválido');
  }
  return {
    conversation_id: str(b.conversation_id, 'conversation_id', { max: 100 }),
    service_id, start: new Date(b.start), name: str(b.name, 'name', { min: 2, max: 80 }),
    contact_phone: phone, whatsapp_to: wa,
  };
}

export function messageInput(b) {
  const reason = ['out_of_hours', 'unanswered_question', 'callback_request', 'other'].includes(b.reason) ? b.reason : 'other';
  const phone = normalizePhone(b.contact_phone);
  if (!phone) throw new ValidationError('contact_phone inválido');
  return {
    conversation_id: str(b.conversation_id, 'conversation_id', { max: 100 }),
    name: b.name ? str(b.name, 'name', { max: 80 }) : null,
    contact_phone: phone, reason, message: str(b.message, 'message', { max: 600 }),
  };
}
