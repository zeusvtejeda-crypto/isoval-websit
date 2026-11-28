# Guía de uso — Prospección B2B ISOVAL

Todo en `prospeccion/`. Python 3 sin dependencias. Registro central: `data/registro.sqlite` (tablas: campaigns, companies, contacts, messages, replies, suppressions, notifications, cursor, log).

| Tarea | Comando |
|---|---|
| Cargar campaña (modo revisión) | `python3 cli.py init` |
| Añadir prospectos | `python3 cli.py import archivo.json` (formato: `data/prospectos_ficticios.json`) |
| Generar borradores | `python3 cli.py draft` |
| Revisar lote (da HASH) | `python3 cli.py review` |
| Aprobar lote | `python3 cli.py approve <HASH>` — falla si el texto cambió tras revisar |
| Pausar campaña y cancelar pendientes | `python3 cli.py pause` |
| Registrar baja manual | `python3 cli.py suppress correo@x.com` / `--dominio x.com` |
| Reporte | `python3 cli.py report` |
| Pruebas | `python3 -m unittest discover -s tests -v` |

Flujo: importar → calificar (≥7) → borrador → revisión humana → aprobar (hash) → envío → respuestas (`core.process_reply`) → avisos (`core.flush_notifications`) → reporte.

Reglas: prospecto sin correo con fuente/verificación queda en *investigación*; exclusiones y bajas prevalecen sobre puntuación; un contacto principal por empresa; seguimientos 3 y 5 días hábiles (editable en `campaign_pilot.json`); toda respuesta pausa la secuencia; envío real exige `ALLOW_REAL_SEND=1` + proveedor real + campaña `activa`.

## Pendiente para operar con correo real
- `remitente` (nombre, cargo, correo) y `avisos` (canal, responsable) en `campaign_pilot.json` están en PENDIENTE: los borradores quedan bloqueados hasta definirlos.
- Puente Gmail: `bridge.py` (exporta borradores para Gmail `create_draft`, importa respuestas leídas con `get_thread`, avisos WhatsApp/correo). Envío real automático desde Python no existe: el envío lo hace el agente con el conector tras aprobación.
- Automatización en segundo plano: este entorno no ejecuta tareas persistentes; programar `run_due` + sondeo de respuestas con cron o GitHub Actions cada 15–30 min.
- Cumplimiento: confirmar con asesor el aviso de privacidad/baja aplicable (México, LFPDPPP) antes de enviar.
