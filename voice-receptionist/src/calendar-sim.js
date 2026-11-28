import crypto from 'node:crypto';

export class CalendarTimeout extends Error { constructor() { super('calendar timeout'); this.code = 'TIMEOUT'; } }

/** Agenda simulada con inyección de fallos y latencia para pruebas. */
export class SimCalendar {
  constructor({ latencyMs = 0 } = {}) {
    this.events = new Map(); // id -> {id,key,start,end,summary}
    this.latencyMs = latencyMs;
    this.faults = []; // 'timeout_after_save' | 'timeout_before_save' | 'error'
    this.createCalls = 0;
  }
  async #lag() { if (this.latencyMs) await new Promise((r) => setTimeout(r, this.latencyMs)); }
  seed(start, end, summary = 'Ocupado') {
    const id = crypto.randomUUID();
    this.events.set(id, { id, key: null, start, end, summary });
  }
  async listBusy(from, to) {
    await this.#lag();
    return [...this.events.values()].filter((e) => e.start < to && e.end > from).map((e) => ({ start: e.start, end: e.end }));
  }
  async findByKey(key) {
    await this.#lag();
    return [...this.events.values()].find((e) => e.key === key) || null;
  }
  async createEvent({ key, start, end, summary, description }) {
    this.createCalls++;
    await this.#lag();
    const fault = this.faults.shift();
    if (fault === 'timeout_before_save') throw new CalendarTimeout();
    if (fault === 'error') throw Object.assign(new Error('calendar 500'), { code: 'HTTP_500' });
    const dup = [...this.events.values()].find((e) => e.key === key);
    if (dup) return dup; // mismo comportamiento que id determinista en Google (409 -> existente)
    const ev = { id: 'sim_' + crypto.randomBytes(6).toString('hex'), key, start, end, summary, description };
    this.events.set(ev.id, ev);
    if (fault === 'timeout_after_save') throw new CalendarTimeout();
    return ev;
  }
}
