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

## Puesta en marcha (Vercel) — requiere tu autorización
1. **Redis:** Vercel → Storage/Marketplace → Upstash Redis → copia `UPSTASH_REDIS_REST_URL/TOKEN` a las variables del proyecto (estado + candado entre instancias).
2. **Proyecto Vercel** con *Root Directory* = `voice-receptionist`. Variables: `TOOLS_AUTH_TOKEN` (`openssl rand -hex 24`), `MODE=sim` al inicio, `OWNER_NOTIFY_PHONE`, `UPSTASH_*`.
3. **ElevenLabs → plataforma ElevenAgents.** `PUBLIC_BASE_URL=https://<tu-dominio> ELEVENLABS_API_KEY=… ELEVENLABS_VOICE_ID=… npm run deploy:elevenlabs -- --apply`. Prueba primero con *Test AI agent* (sin teléfono).
4. **Número:** `311 394 7286` no está registrado en ningún proveedor. Opción práctica: comprar un número en Twilio (México), importarlo en ElevenAgents → Phone numbers, y activar en tu línea el **desvío de llamadas** (por no contestar / ocupado) hacia ese número.
5. **Google Calendar (`zeusvtejeda@gmail.com`):** crea credenciales OAuth en Google Cloud (API Calendar), autoriza esa cuenta una vez para obtener `GOOGLE_REFRESH_TOKEN`. El agente verá TODOS los eventos de ese calendario como ocupados.
6. **WhatsApp:** número en Meta + 2 plantillas aprobadas: `confirmacion_cita` (negocio, servicio, fecha, hora) y `aviso_mensaje` (motivo, nombre, teléfono, mensaje). Webhook `GET/POST /webhooks/whatsapp`.
7. Solo entonces: `MODE=live`, `ENABLE_REAL_CALENDAR=true`, `ENABLE_REAL_WHATSAPP=true`.

## Garantías implementadas
- Auth `Bearer` (comparación en tiempo constante), JSON ≤16 KB, validación estricta, rate-limit, webhook WhatsApp con firma HMAC.
- Clave de idempotencia = hash(conversación, servicio, inicio); en Google es además el `id` del evento (409 ⇒ ya existe).
- Revalidación contra la agenda dentro de un candado por día; timeout/5xx ⇒ se verifica por clave antes de reintentar; si sigue incierto devuelve `uncertain` (el agente no dice «agendado»).
- WhatsApp: un envío por reserva (`not_sent→sending→accepted→delivered/read` o `failed/unknown`); sin reenvío automático.
- Grabación desactivada (`record_voice:false`, retención 30 días); solo se guarda nombre, teléfono, servicio y hora.

## Límites conocidos
- Con `UPSTASH_REDIS_REST_URL` el candado es distribuido (probado con un Upstash simulado, no con el real). Sin Redis (solo local) es por proceso.
- `notification.state=unknown` (timeout de WhatsApp) requiere revisión manual: puede haberse enviado.
- `take_message` guarda el mensaje y avisa al dueño por WhatsApp (`OWNER_NOTIFY_PHONE`), solo en `MODE=live`. "Llamarte" no está implementado.
- `api/index.js` asume que Vercel no consume el cuerpo antes de la firma del webhook: sin validar en Vercel.
