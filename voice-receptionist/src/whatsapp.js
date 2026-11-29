import crypto from 'node:crypto';

export class SimWhatsApp {
  constructor() { this.mode = 'ok'; this.sent = []; }
  async sendTemplate({ to, params, bookingId, template }) {
    if (this.mode === 'fail') throw Object.assign(new Error('provider rejected (131026)'), { code: 'REJECTED' });
    if (this.mode === 'timeout') throw Object.assign(new Error('timeout'), { code: 'TIMEOUT' });
    const id = 'wamid.SIM' + crypto.randomBytes(5).toString('hex');
    this.sent.push({ to, params, bookingId, template, id });
    return { messageId: id };
  }
}

/** WhatsApp Business Platform (Cloud API) con plantilla aprobada. SIN VALIDAR contra cuenta real. */
export class CloudWhatsApp {
  constructor(env = process.env) { this.env = env; }
  async sendTemplate({ to, params, template }) {
    const r = await fetch(`https://graph.facebook.com/v21.0/${this.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + this.env.WHATSAPP_ACCESS_TOKEN, 'content-type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp', to: to.replace('+', ''), type: 'template',
        template: {
          name: template || this.env.WHATSAPP_TEMPLATE_NAME || 'confirmacion_cita',
          language: { code: this.env.WHATSAPP_TEMPLATE_LANG || 'es_MX' },
          components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }],
        },
      }),
      signal: AbortSignal.timeout(5000),
    }).catch((e) => { throw Object.assign(new Error(e.message), { code: e.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK' }); });
    if (!r.ok) throw Object.assign(new Error('whatsapp ' + r.status), { code: 'REJECTED' });
    const j = await r.json();
    return { messageId: j.messages?.[0]?.id };
  }
}

export function verifySignature(rawBody, header, appSecret) {
  if (!header || !appSecret) return false;
  const exp = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const a = Buffer.from(exp), b = Buffer.from(header);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
