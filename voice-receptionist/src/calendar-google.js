import crypto from 'node:crypto';
import { CalendarTimeout } from './calendar-sim.js';

/** Adaptador Google Calendar (REST + OAuth refresh token). SIN VALIDAR contra cuenta real. */
export class GoogleCalendar {
  constructor(env = process.env, timeoutMs = 4000) {
    this.env = env; this.timeoutMs = timeoutMs; this.token = null; this.exp = 0;
    this.calId = encodeURIComponent(env.GOOGLE_CALENDAR_ID);
  }
  async #auth() {
    if (this.token && Date.now() < this.exp - 30000) return this.token;
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.env.GOOGLE_CLIENT_ID, client_secret: this.env.GOOGLE_CLIENT_SECRET,
        refresh_token: this.env.GOOGLE_REFRESH_TOKEN, grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!r.ok) throw Object.assign(new Error('google auth ' + r.status), { code: 'AUTH' });
    const j = await r.json();
    this.token = j.access_token; this.exp = Date.now() + j.expires_in * 1000;
    return this.token;
  }
  async #req(method, path, body) {
    const token = await this.#auth();
    try {
      const r = await fetch('https://www.googleapis.com/calendar/v3' + path, {
        method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(this.timeoutMs),
      });
      return r;
    } catch (e) {
      if (e.name === 'TimeoutError' || e.name === 'AbortError') throw new CalendarTimeout();
      throw e;
    }
  }
  static eventId(key) { return crypto.createHash('sha256').update(key).digest('hex'); } // [0-9a-f]: válido para Google
  async listBusy(from, to) {
    const r = await this.#req('POST', '/freeBusy', { timeMin: from.toISOString(), timeMax: to.toISOString(), items: [{ id: this.env.GOOGLE_CALENDAR_ID }] });
    if (!r.ok) throw Object.assign(new Error('freebusy ' + r.status), { code: 'HTTP_' + r.status });
    const j = await r.json();
    return (j.calendars?.[this.env.GOOGLE_CALENDAR_ID]?.busy || []).map((b) => ({ start: new Date(b.start), end: new Date(b.end) }));
  }
  async findByKey(key) {
    const r = await this.#req('GET', `/calendars/${this.calId}/events/${GoogleCalendar.eventId(key)}`);
    if (r.status === 404) return null;
    if (!r.ok) throw Object.assign(new Error('get ' + r.status), { code: 'HTTP_' + r.status });
    const e = await r.json();
    return e.status === 'cancelled' ? null : { id: e.id, key };
  }
  async createEvent({ key, start, end, summary, description, timeZone }) {
    const id = GoogleCalendar.eventId(key);
    const r = await this.#req('POST', `/calendars/${this.calId}/events?sendUpdates=none`, {
      id, summary, description, start: { dateTime: start.toISOString(), timeZone }, end: { dateTime: end.toISOString(), timeZone },
    });
    if (r.status === 409) return { id, key }; // ya existe con la misma clave => idempotente
    if (!r.ok) throw Object.assign(new Error('insert ' + r.status), { code: 'HTTP_' + r.status });
    return { id, key };
  }
}
