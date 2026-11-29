import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/server.js';

function call(app, method, path) {
  return new Promise((resolve) => {
    const req = Object.assign(new (require_stream())(), { method, url: path, headers: { host: 'x.test', 'content-type': 'application/json' }, socket: { remoteAddress: '1.2.3.4' } });
    req.push(null);
    let code, body = '';
    const res = { writeHead(c) { code = c; }, end(b) { body = b; resolve({ code, json: JSON.parse(b || '{}') }); } };
    app.handler(req, res);
  });
}
import { Readable } from 'node:stream';
function require_stream() { return Readable; }

test('alta única del agente: crea una vez, luego queda cerrada; si falla se puede reintentar', async () => {
  let n = 0, fail = true;
  const env = { TOOLS_AUTH_TOKEN: 'x'.repeat(30) };
  const app = buildApp(env, { createAgent: async (e) => { n++; assert.equal(e.PUBLIC_BASE_URL, 'https://x.test'); if (fail) throw new Error('boom'); return { agent_id: 'ag_1' }; } });
  assert.equal((await call(app, 'GET', '/setup/elevenlabs')).code, 405);
  assert.equal((await call(app, 'POST', '/setup/elevenlabs')).code, 502);
  fail = false;
  const ok = await call(app, 'POST', '/setup/elevenlabs');
  assert.equal(ok.code, 201); assert.equal(ok.json.agent_id, 'ag_1');
  const again = await call(app, 'POST', '/setup/elevenlabs');
  assert.equal(again.json.already, true); assert.equal(n, 2);
});
