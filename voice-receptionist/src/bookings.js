import crypto from 'node:crypto';
import { getService, isSlotFree, findSlots, describeSlot } from './availability.js';
import { spokenDate, spokenTime, localDate, localHHMM } from './tz.js';
import { maskPhone } from './validate.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bookingKey = (convId, serviceId, start) =>
  crypto.createHash('sha256').update(`${convId}|${serviceId}|${start.toISOString()}`).digest('hex');

export class BookingService {
  constructor({ cfg, calendar, whatsapp, store, log = () => {}, verifyDelayMs = 150 }) {
    Object.assign(this, { cfg, calendar, whatsapp, store, log, verifyDelayMs });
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
  async book(input) {
    const key = bookingKey(input.conversation_id, input.service_id, input.start);
    if (this.inflight.has(key)) return this.inflight.get(key); // reintento simultáneo en esta instancia
    const p = this.#book(key, input).finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  async #book(key, input) {
    const { cfg } = this;
    const service = getService(cfg, input.service_id);
    const dayLock = localDate(input.start, cfg.timezone);
    return this.store.lock('day:' + dayLock, async () => {
      // 1) ¿Ya confirmada (reintento) o un intento previo incierto sí se guardó?
      const prior = await this.store.getBooking(key);
      if (prior?.status === 'confirmed') return this.#view(prior, true);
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
        await this.store.putBooking(rec);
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

  async #confirm(key, rec, ev) {
    rec.status = 'confirmed'; rec.event_id = ev.id;
    await this.store.putBooking(rec);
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
    const found = await this.store.findBookingById(bookingId);
    if (!found || found.status !== 'confirmed') return { status: 'not_found' };
    if (!found.whatsapp_to) return { status: 'not_requested' };
    // reclamo atómico bajo candado: solo un envío por reserva
    const claim = await this.store.lock('wa:' + bookingId, async () => {
      const cur = await this.store.getBooking(found.key);
      if (cur.notification.state !== 'not_sent') return { rec: cur, already: true };
      cur.notification.state = 'sending'; cur.notification.attempted_at = new Date().toISOString();
      await this.store.putBooking(cur);
      return { rec: cur, already: false };
    });
    const rec = claim.rec, n = rec.notification;
    if (claim.already) return { status: 'already_handled', whatsapp_state: n.state }; // nunca reenviar
    const start = new Date(rec.start_utc), tz = this.cfg.timezone, service = getService(this.cfg, rec.service_id);
    try {
      const { messageId } = await this.whatsapp.sendTemplate({
        to: rec.whatsapp_to, bookingId: rec.booking_id,
        params: [this.cfg.name, service.name, spokenDate(start, tz), spokenTime(start, tz)],
      });
      n.state = 'accepted'; n.message_id = messageId; // aceptado por el proveedor, aún NO entregado
      await this.store.putBooking(rec); await this.store.indexWa(messageId, rec.key);
      return { status: 'accepted', whatsapp_state: 'accepted', message: 'Aceptado por WhatsApp; la entrega no está garantizada. Confirma verbalmente igual.' };
    } catch (e) {
      n.state = e.code === 'REJECTED' ? 'failed' : 'unknown'; n.error = e.code || 'ERR'; await this.store.putBooking(rec);
      this.log('whatsapp_failed', { booking_id: rec.booking_id, code: e.code });
      return { status: 'failed', whatsapp_state: n.state, message: 'No se pudo enviar el WhatsApp. La reserva sigue vigente: confirma el horario de forma verbal.' };
    }
  }

  /** Estados de entrega del webhook de WhatsApp (sent/delivered/read/failed). */
  async applyStatus(messageId, status) {
    const key = await this.store.keyByWa(messageId);
    const rec = key && (await this.store.getBooking(key));
    if (!rec) return false;
    const rank = { accepted: 1, sent: 2, delivered: 3, read: 4 };
    if (status === 'failed') rec.notification.state = 'failed';
    else if ((rank[status] || 0) > (rank[rec.notification.state] || 0)) rec.notification.state = status;
    await this.store.putBooking(rec);
    return true;
  }
}
