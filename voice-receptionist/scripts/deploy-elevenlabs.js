// Crea herramientas + agente en ElevenLabs. Por defecto SOLO imprime (dry-run). --apply para crear.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const apply = process.argv.includes('--apply');
const env = process.env;
const base = (env.PUBLIC_BASE_URL || 'https://TU-BACKEND.example.com').replace(/\/$/, '');
const prompt = fs.readFileSync(path.join(here, '../prompts/system_prompt.es.md'), 'utf8');
const str = (description) => ({ type: 'string', description });
const dyn = (name) => ({ type: 'string', dynamic_variable: name });
const cid = { conversation_id: dyn('system__conversation_id') };
const headers = { Authorization: `Bearer ${env.TOOLS_AUTH_TOKEN || '<TOOLS_AUTH_TOKEN>'}` };
const hook = (name, description, properties, required) => ({
  type: 'webhook', name, description, response_timeout_secs: 20,
  api_schema: { url: `${base}/tools/${name}`, method: 'POST', request_headers: headers,
    request_body_schema: { type: 'object', properties, required } },
});

const tools = [
  hook('get_faq', 'Devuelve las respuestas aprobadas a preguntas frecuentes del negocio.', { note: { type: 'string', constant_value: 'faq' } }, []),
  hook('check_availability', 'Consulta horarios libres (máx. 2). Úsala al conocer servicio y día/franja.', {
    service_id: { type: 'string', enum: ['consulta_inicial', 'visita_sitio'], description: 'Servicio elegido' },
    from_date: str('Fecha más temprana YYYY-MM-DD en zona America/Mazatlan; omitir si no la dijo'),
    part_of_day: { type: 'string', enum: ['morning', 'afternoon', 'any'], description: 'Franja preferida' },
    excluded_starts: { type: 'array', description: 'Valores start ya rechazados por la persona', items: { type: 'string', description: 'start ISO' } },
  }, ['service_id']),
  hook('book_appointment', 'Crea la reserva. Solo tras confirmación verbal explícita de la persona.', {
    ...cid,
    service_id: { type: 'string', enum: ['consulta_inicial', 'visita_sitio'], description: 'Servicio' },
    start: str('Campo start EXACTO devuelto por check_availability'),
    name: str('Nombre de la persona'),
    contact_phone: dyn('system__caller_id'),
    whatsapp_opt_in: { type: 'boolean', description: 'true si aceptó confirmación por WhatsApp' },
    whatsapp_phone: str('Solo si dio un número distinto al de la llamada; formato +52...'),
    caller_confirmed: { type: 'boolean', description: 'true solo si dijo sí al resumen de la reserva' },
  }, ['service_id', 'start', 'name', 'caller_confirmed']),
  hook('send_whatsapp_confirmation', 'Envía la confirmación por WhatsApp (una vez por reserva).', {
    booking_id: str('booking_id devuelto por book_appointment'),
  }, ['booking_id']),
  hook('check_human_availability', 'Indica si hay atención humana ahora.', { note: { type: 'string', constant_value: 'check' } }, []),
  hook('take_message', 'Registra mensaje/devolución de llamada (fuera de horario, pregunta sin respuesta, reserva incierta).', {
    ...cid, contact_phone: dyn('system__caller_id'),
    reason: { type: 'string', enum: ['out_of_hours', 'unanswered_question', 'callback_request', 'other'], description: 'Motivo' },
    name: str('Nombre, si lo dio'), message: str('Resumen breve del motivo, sin datos sensibles'),
  }, ['reason', 'message']),
];

const agent = (toolIds) => ({
  name: 'ISOVAL Recepcionista (PRUEBA)',
  tags: ['recepcionista', 'es-MX'],
  conversation_config: {
    agent: {
      language: 'es',
      first_message: 'Hola, soy el asistente virtual de ISOVAL. ¿En qué te ayudo?',
      prompt: {
        prompt, llm: 'gemini-2.5-flash', temperature: 0.2, timezone: 'America/Mazatlan', tool_ids: toolIds,
        built_in_tools: { end_call: { name: 'end_call', type: 'system', params: { system_tool_type: 'end_call' } },
          transfer_to_number: { name: 'transfer_to_number', type: 'system', description: 'Transfiere a una persona SOLO si check_human_availability devolvió human_available=true.',
            params: { system_tool_type: 'transfer_to_number', transfers: [{ transfer_destination: { type: 'phone', phone_number: env.HANDOFF_PHONE_E164 || '+520000000000' },
              condition: 'La persona pide hablar con alguien o no se puede resolver, y hay atención humana.', transfer_type: 'conference' }] } } },
      },
    },
    tts: { voice_id: env.ELEVENLABS_VOICE_ID || '<VOICE_ID_ES>', model_id: 'eleven_flash_v2_5' },
    turn: { turn_eagerness: 'normal', turn_timeout: 7 },
    conversation: { max_duration_seconds: 600 },
  },
  platform_settings: { privacy: { record_voice: false, retention_days: 30, delete_audio: true } },
});

async function api(p, body) {
  const r = await fetch('https://api.elevenlabs.io' + p, { method: 'POST', headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${p} -> ${r.status} ${JSON.stringify(j).slice(0, 400)}`);
  return j;
}

if (!apply) {
  const redacted = JSON.parse(JSON.stringify({ tools, agent: agent(['<tool_ids>']) }).replaceAll(env.TOOLS_AUTH_TOKEN || '\u0000', '<redacted>'));
  fs.writeFileSync(path.join(here, '../elevenlabs/agent.preview.json'), JSON.stringify(redacted, null, 2));
  console.log('DRY-RUN: escrito elevenlabs/agent.preview.json (usa --apply para crear en ElevenLabs).');
} else {
  if (!env.ELEVENLABS_API_KEY || !env.PUBLIC_BASE_URL || !env.TOOLS_AUTH_TOKEN) throw new Error('Faltan ELEVENLABS_API_KEY, PUBLIC_BASE_URL o TOOLS_AUTH_TOKEN');
  const ids = [];
  for (const t of tools) ids.push((await api('/v1/convai/tools', { tool_config: t })).id);
  const { agent_id } = await api('/v1/convai/agents/create', agent(ids));
  console.log('agent_id:', agent_id, '\nSiguiente paso MANUAL: conectar el número entrante (Twilio/SIP) al agente en el panel.');
}
