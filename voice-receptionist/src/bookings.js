import crypto from 'node:crypto';
import { getService, isSlotFree, findSlots, describeSlot } from './availability.js';
import { spokenDate, spokenTime, localDate, localHHMM } from './tz.js';
import { maskPhone } from './validate.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bookingKey = (convId, serviceId, start) =>
  crypto.createHash('sha256').update(`${convId}|${serviceId}|${start.toISOString()}`).digest('hex');

export class BookingService {
  constructor({ cfg, calendar, whatsapp, store, mutex, log = () => {}, verifyDelayMs = 150 }) {
    Object.assign(this, { cfg, calendar, whatsapp, store, mutex, log, verifyDelayMs });
    this.inflight = new Map();
  }

  async checkAvailability(input) {
    const service = getService(this.cfg, input.service_id);
    const slots = await findSlots(this.cfg, this.calendar, {
      service, fromDate: input.from_date, partOfDay: input.part_of_day, excluded: input.excluded_starts,
    });
    return { slots, none: slots.length === 0 };
  }

  /** Reserva idempotente. Solo status "confirmed" autoriza decir «quedó agendado». */
  book(input) {
    const key = bookingKey(input.conversation_id, input.service_id, input.start);
    const existing = this.store.data.bookings[key];
    if (existing?.status === 'confirmed') return Promise.resolve(this.#view(existing, true));
    if (this.inflight.has(key)) return this.inflight.get(key); // reintento simultáneo: misma promesa
    const p = this.#book(key, input).finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  async #book(key, input) {
    const { cfg } = this;
    const service = getService(cfg, input.service_id);
    const dayLock = localDate(input.start, cfg.timezone);
    return this.mutex.run(dayLock, async () => {
      // 1) ¿Un intento previo incierto sí se guardó?
      const prior = this.store.data.bookings[key];
      if (prior?.status === 'uncertain') {
        const found = await this.#safeFind(key);
        if (found) return this.#confirm(key, prior, found);
      }
      // 2) Revalidar contra la agenda justo antes de crear
      let busy;
      try {
        busy = await this.calendar.listBusy(new Date(input.start.getTime() - 864e5), new Date(input.start.getTime() + 864e5));
      } catch (e) {
        this.log('calendar_unavailable', { code: e.code });
        return { status: 'error', retryable: true, message: 'No pude consultar la agenda. No digas que quedó agendado.' };
      }
      const free = isSlotFree(cfg, service, input.start, busy);
      if (!free.ok) return this.#slotTaken(service, input, free.reason);

      const end = new Date(input.start.getTime() + service.duration_min * 60000);
      const rec = {
        booking_id: 'bk_' + key.slice(0, 12), key, status: 'pending', service_id: service.id,
        start_utc: input.start.toISOString(), name: input.name, contact_phone: input.contact_phone,
        whatsapp_to: input.whatsapp_to, created_at: new Date().toISOString(),
        notification: { state: input.whatsapp_to ? 'not_sent' : 'not_requested' },
      };
      const ev = { key, start: input.start, end, timeZone: cfg.timezone,
        summary: `${service.name} — ${input.name}`, description: `Reserva por voz. Tel: ${input.contact_phone}` };

      // 3) Crear; ante timeout/incertidumbre verificar antes de reintentar
      let created = null, attempts = 0;
      while (!created && attempts < 2) {
        attempts++;
        try {
          created = await this.calendar.createEvent(ev);
        } catch (e) {
          this.log('create_failed', { code: e.code, attempt: attempts });
          if (e.code === 'TIMEOUT' || /^HTTP_5/.test(e.code || '')) {
            await sleep(this.verifyDelayMs);
            created = await this.#safeFind(key); // ¿se guardó pese al error?
            if (created) break;
            // sin evidencia de guardado: el reintento usa la misma clave => no duplica
            continue;
          }
          break;
        }
      }
      if (!created) {
        rec.status = 'uncertain';
        this.store.data.bookings[key] = rec; this.store.save();
        return { status: 'uncertain', retryable: true, message: 'No pude confirmar si la reserva se guardó. No digas que quedó agendado; ofrece tomar un mensaje o derivar.' };
      }
      return this.#confirm(key, rec, created);
    });
  }

  async #safeFind(key) {
    for (let i = 0; i < 2; i++) {
      try { return await this.calendar.findByKey(key); } catch { await sleep(this.verifyDelayMs); }
    }
    return null;
  }

  #confirm(key, rec, ev) {
    rec.status = 'confirmed'; rec.event_id = ev.id;
    this.store.data.bookings[key] = rec; this.store.save();
    this.log('booking_confirmed', { booking_id: rec.booking_id, phone: maskPhone(rec.contact_phone) });
    return this.#view(rec, false);
  }

  async #slotTaken(service, input, reason) {
    let alternatives = [];
    try {
      alternatives = await findSlots(this.cfg, this.calendar, {
        service, fromDate: localDate(input.start, this.cfg.timezone), excluded: [input.start.toISOString()],
      });
    } catch { /* sin alternativas */ }
    return { status: 'slot_unavailable', reason, alternatives, message: 'Ese horario ya no está disponible. Ofrece las alternativas.' };
  }

  #view(rec, replayed) {
    const start = new Date(rec.start_utc), tz = this.cfg.timezone, service = getService(this.cfg, rec.service_id);
    return {
      status: 'confirmed', replayed, booking_id: rec.booking_id, service: service.name,
      spoken: `${spokenDate(start, tz)} a las ${spokenTime(start, tz)}`,
      whatsapp_requested: !!rec.whatsapp_to, whatsapp_state: rec.notification.state,
    };
  }

  /** Una sola confirmación por reserva. Distingue aceptado por proveedor vs entregado. */
  async sendConfirmation(bookingId) {
    const rec = Object.values(this.store.data.bookings).find((b) => b.booking_id === bookingId);
    if (!rec || rec.status !== 'confirmed') return { status: 'not_found' };
    if (!rec.whatsapp_to) return { status: 'not_requested' };
    const n = rec.notification;
    if (n.state !== 'not_sent') return { status: 'already_handled', whatsapp_state: n.state }; // nunca reenviar
    n.state = 'sending'; n.attempted_at = new Date().toISOString(); this.store.save(); // reclamo atómico (sin await previo)
    const start = new Date(rec.start_utc), tz = this.cfg.timezone, service = getService(this.cfg, rec.service_id);
    try {
      const { messageId } = await this.whatsapp.sendTemplate({
        to: rec.whatsapp_to, bookingId: rec.booking_id,
        params: [this.cfg.name, service.name, spokenDate(start, tz), spokenTime(start, tz)],
      });
      n.state = 'accepted'; n.message_id = messageId; // aceptado por el proveedor, aún NO entregado
      this.store.data.byWaId[messageId] = rec.key; this.store.save();
      return { status: 'accepted', whatsapp_state: 'accepted', message: 'Aceptado por WhatsApp; la entrega no está garantizada. Confirma verbalmente igual.' };
    } catch (e) {
      n.state = e.code === 'REJECTED' ? 'failed' : 'unknown'; n.error = e.code || 'ERR'; this.store.save();
      this.log('whatsapp_failed', { booking_id: rec.booking_id, code: e.code });
      return { status: 'failed', whatsapp_state: n.state, message: 'No se pudo enviar el WhatsApp. La reserva sigue vigente: confirma el horario de forma verbal.' };
    }
  }

  /** Estados de entrega del webhook de WhatsApp (sent/delivered/read/failed). */
  applyStatus(messageId, status) {
    const key = this.store.data.byWaId[messageId];
    const rec = key && this.store.data.bookings[key];
    if (!rec) return false;
    const rank = { accepted: 1, sent: 2, delivered: 3, read: 4 };
    if (status === 'failed') rec.notification.state = 'failed';
    else if ((rank[status] || 0) > (rank[rec.notification.state] || 0)) rec.notification.state = status;
    this.store.save();
    return true;
  }
}
