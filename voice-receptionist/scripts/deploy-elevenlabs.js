// Crea herramientas + agente en ElevenLabs. Por defecto SOLO imprime (dry-run). --apply para crear.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { definitions, createAgent } from '../src/elevenlabs-agent.js';
const here = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;
if (!process.argv.includes('--apply')) {
  const { tools, agent } = definitions(env);
  const redacted = JSON.parse(JSON.stringify({ tools, agent: agent(['<tool_ids>']) }).replaceAll(env.TOOLS_AUTH_TOKEN || '\u0000', '<redacted>'));
  fs.writeFileSync(path.join(here, '../elevenlabs/agent.preview.json'), JSON.stringify(redacted, null, 2));
  console.log('DRY-RUN: escrito elevenlabs/agent.preview.json (usa --apply para crear en ElevenLabs).');
} else {
  const { agent_id } = await createAgent(env);
  console.log('agent_id:', agent_id, '\nSiguiente paso MANUAL: conectar el número entrante (Twilio/SIP) al agente en el panel.');
}
