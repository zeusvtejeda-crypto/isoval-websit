# Recepcionista de voz Villeda (ElevenLabs Agents)

Backend sin dependencias (Node ≥ 20) que expone las herramientas del agente: disponibilidad, reserva idempotente, confirmación por WhatsApp, derivación y mensajes. **Modo por defecto: simulado** (agenda y WhatsApp falsos). Nada real se activa sin `MODE=live` + `ENABLE_REAL_CALENDAR=true` + `ENABLE_REAL_WHATSAPP=true`.

## Archivos
| Ruta | Qué es |
|---|---|
| `prompts/system_prompt.es.md` | Prompt listo para pegar en ElevenLabs |
| `scripts/deploy-elevenlabs.js` | Crea 6 herramientas webhook + agente (dry-run por defecto → `elevenlabs/agent.preview.json`) |
| `src/` | server, disponibilidad (zona del negocio), reservas idempotentes, adaptadores Google Calendar / WhatsApp Cloud API / simuladores |
| `config/business.json` | Negocio, servicios, horarios, FAQ aprobadas (**supuestos: confirmar**) |
| `test/` | 15 pruebas (`npm test`) |

## Variables de entorno (ver `.env.example`)
`MODE`, `PORT`, `TOOLS_AUTH_TOKEN`, `ENABLE_REAL_CALENDAR`, `ENABLE_REAL_WHATSAPP`, `DATA_DIR`, `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `PUBLIC_BASE_URL`, `HANDOFF_PHONE_E164`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_CALENDAR_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANG`.

## Probar sin llamada real (simulado)
```bash
cd voice-receptionist
npm test                                   # 15 pruebas de los casos requeridos
npm run latency -- 200                     # latencia del backend con agenda simulada de 200 ms
TOOLS_AUTH_TOKEN=$(openssl rand -hex 24) npm run start:sim
curl -s localhost:8787/tools/check_availability -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{"service_id":"consulta_inicial"}'
```

## Llamada de prueba real (cuando autorices)
1. Despliega el backend en HTTPS (`MODE=sim` primero) y define `TOOLS_AUTH_TOKEN` en el gestor de secretos.
2. `PUBLIC_BASE_URL=... ELEVENLABS_API_KEY=... ELEVENLABS_VOICE_ID=... HANDOFF_PHONE_E164=... npm run deploy:elevenlabs -- --apply`
3. En ElevenLabs → agente → **Test AI agent** (sin teléfono): comprueba saludo, reserva y mensaje.
4. Importa un número Twilio/SIP en ElevenLabs → asígnalo al agente y llama desde tu móvil. Mide primer audio con cronómetro/transcripción.
5. Para producción: plantilla de WhatsApp aprobada (`confirmacion_cita`, 4 variables: negocio, servicio, fecha, hora), webhook `POST/GET /webhooks/whatsapp` en Meta, `MODE=live` con los tres interruptores.

## Garantías implementadas
- Auth `Bearer` (comparación en tiempo constante), JSON ≤16 KB, validación estricta, rate-limit, webhook WhatsApp con firma HMAC.
- Clave de idempotencia = hash(conversación, servicio, inicio); en Google es además el `id` del evento (409 ⇒ ya existe).
- Revalidación contra la agenda dentro de un candado por día; timeout/5xx ⇒ se verifica por clave antes de reintentar; si sigue incierto devuelve `uncertain` (el agente no dice «agendado»).
- WhatsApp: un envío por reserva (`not_sent→sending→accepted→delivered/read` o `failed/unknown`); sin reenvío automático.
- Grabación desactivada (`record_voice:false`, retención 30 días); solo se guarda nombre, teléfono, servicio y hora.

## Límites conocidos
- Candado por día es **por proceso**: ejecutar UNA instancia, o añadir bloqueo distribuido (Redis) antes de escalar.
- `notification.state=unknown` (timeout de WhatsApp) requiere revisión manual: puede haberse enviado.
- Los mensajes (`take_message`) se guardan en `data/state.json`; **falta** avisar al equipo (email/WhatsApp interno) — no se activó ningún envío.
