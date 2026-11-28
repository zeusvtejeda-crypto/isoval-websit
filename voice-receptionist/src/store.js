import fs from 'node:fs';
import path from 'node:path';

/** Almacén JSON mínimo (escritura atómica). Solo datos necesarios para operar. */
export class Store {
  constructor(dir) {
    this.file = dir ? path.join(dir, 'state.json') : null;
    this.data = { bookings: {}, messages: [], byWaId: {} };
    if (this.file) {
      fs.mkdirSync(dir, { recursive: true });
      if (fs.existsSync(this.file)) this.data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    }
  }
  save() {
    if (!this.file) return;
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
}

/** Mutex por clave (una sola instancia). */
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
