import fs from 'node:fs';
import path from 'node:path';

/** Mutex por clave (un solo proceso). */
export class KeyedMutex {
  constructor() { this.tails = new Map(); }
  async run(key, fn) {
    const prev = this.tails.get(key) || Promise.resolve();
    let release;
    const next = new Promise((r) => (release = r));
    const tail = prev.then(() => next);
    this.tails.set(key, tail);
    await prev;
    try { return await fn(); } finally {
      release();
      if (this.tails.get(key) === tail) this.tails.delete(key);
    }
  }
}

/** Almacén en memoria o archivo JSON (desarrollo/pruebas; NO para serverless). */
export class Store {
  constructor(dir) {
    this.file = dir ? path.join(dir, 'state.json') : null;
    this.data = { bookings: {}, messages: [], byWaId: {} };
    this.mutex = new KeyedMutex();
    if (this.file) {
      fs.mkdirSync(dir, { recursive: true });
      if (fs.existsSync(this.file)) this.data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    }
  }
  #save() {
    if (!this.file) return;
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
  async setupClaim(name) { this.data.setup ??= {}; if (this.data.setup[name]) return false; this.data.setup[name] = { state: 'running' }; this.#save(); return true; }
  async setupGet(name) { return this.data.setup?.[name] || null; }
  async setupPut(name, v) { this.data.setup ??= {}; if (v === null) delete this.data.setup[name]; else this.data.setup[name] = v; this.#save(); }
  async getBooking(key) { return this.data.bookings[key] || null; }
  async putBooking(rec) { this.data.bookings[rec.key] = rec; this.#save(); }
  async findBookingById(id) { return Object.values(this.data.bookings).find((b) => b.booking_id === id) || null; }
  async indexWa(id, key) { this.data.byWaId[id] = key; this.#save(); }
  async keyByWa(id) { return this.data.byWaId[id] || null; }
  async addMessage(m) {
    if (this.data.messages.some((x) => x.id === m.id)) return false;
    this.data.messages.push(m); this.#save(); return true;
  }
  lock(name, fn) { return this.mutex.run(name, fn); }
}

/** Redis vía Upstash REST (para Vercel). Candado distribuido SET NX PX + liberación comparada. */
export class RedisStore {
  constructor({ url, token, prefix = 'vr:' }) { Object.assign(this, { url, token, p: prefix }); }
  async #cmd(...args) {
    const r = await fetch(this.url, {
      method: 'POST', headers: { authorization: 'Bearer ' + this.token, 'content-type': 'application/json' },
      body: JSON.stringify(args), signal: AbortSignal.timeout(3000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error('redis ' + (j.error || r.status));
    return j.result;
  }
  async setupClaim(name) { return (await this.#cmd('SET', `${this.p}setup:${name}`, JSON.stringify({ state: 'running' }), 'NX', 'EX', 120)) === 'OK'; }
  async setupGet(name) { const v = await this.#cmd('GET', `${this.p}setup:${name}`); return v ? JSON.parse(v) : null; }
  async setupPut(name, v) { if (v === null) await this.#cmd('DEL', `${this.p}setup:${name}`); else await this.#cmd('SET', `${this.p}setup:${name}`, JSON.stringify(v)); }
  async getBooking(key) { const v = await this.#cmd('GET', `${this.p}bk:${key}`); return v ? JSON.parse(v) : null; }
  async putBooking(rec) {
    const ttl = 60 * 60 * 24 * 90; // retención: 90 días
    await this.#cmd('SET', `${this.p}bk:${rec.key}`, JSON.stringify(rec), 'EX', ttl);
    await this.#cmd('SET', `${this.p}bkid:${rec.booking_id}`, rec.key, 'EX', ttl);
  }
  async findBookingById(id) { const k = await this.#cmd('GET', `${this.p}bkid:${id}`); return k ? this.getBooking(k) : null; }
  async indexWa(id, key) { await this.#cmd('SET', `${this.p}wa:${id}`, key, 'EX', 60 * 60 * 24 * 90); }
  async keyByWa(id) { return this.#cmd('GET', `${this.p}wa:${id}`); }
  async addMessage(m) { return (await this.#cmd('SET', `${this.p}msg:${m.id}`, JSON.stringify(m), 'NX', 'EX', 60 * 60 * 24 * 30)) === 'OK'; }
  async lock(name, fn, { ttlMs = 30000, waitMs = 10000 } = {}) {
    const k = `${this.p}lock:${name}`, token = Math.random().toString(36).slice(2) + Date.now();
    const t0 = Date.now();
    while ((await this.#cmd('SET', k, token, 'NX', 'PX', ttlMs)) !== 'OK') {
      if (Date.now() - t0 > waitMs) throw Object.assign(new Error('lock timeout'), { status: 503 });
      await new Promise((r) => setTimeout(r, 50));
    }
    try { return await fn(); } finally {
      await this.#cmd('EVAL', "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end", '1', k, token).catch(() => {});
    }
  }
}
