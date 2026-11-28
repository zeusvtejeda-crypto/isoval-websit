"""Puente Gmail/WhatsApp. Python no llama MCP: este módulo normaliza datos entrada/salida para que el agente use los conectores.
- export_gmail_drafts: lista de argumentos para mcp__Gmail__create_draft (borradores de REVISIÓN; no envía).
- import_inbox: procesa mensajes normalizados {id,threadId,from,subject,body} leídos con Gmail get_thread/search_threads; guarda cursor.
- whatsapp_link / email_alert: texto de aviso listo para enviar al responsable."""
import json, urllib.parse, core
def export_gmail_drafts(c, cid, estados=("borrador","en_cola")):
    return [dict(to=[r["email"]], subject=r["asunto"], body=r["cuerpo"]) for r in c.execute(
        "SELECT m.asunto,m.cuerpo,k.email FROM messages m JOIN contacts k ON k.id=m.contact_id WHERE m.campaign_id=? AND m.paso=1 AND m.estado IN (%s)" % ",".join("?"*len(estados)), (cid, *estados))]
def import_inbox(c, msgs, today=None):
    """Idempotente (ext_id único) y con cursor del último id procesado."""
    res = []
    for m in msgs:
        res.append((m["id"], core.process_reply(c, m["id"], m["from"], m.get("subject",""), m["body"], m.get("threadId"), today)))
        c.execute("INSERT OR REPLACE INTO cursor(k,v) VALUES('gmail_last_id',?)", (m["id"],))
    c.commit(); return res
def alert_text(a):
    return (f"🔔 {a['tipo'].upper()} — {a['empresa']}\n{a['contacto']} · {a['campaña']}\nDijo: {a['resumen']}\nHilo: {a['enlace_hilo']}\n"
            f"Siguiente: {a['siguiente_paso']} (responder antes de {a['responder_antes_de']})\n\nBorrador:\n{a['borrador']}")
def whatsapp_link(a, numero):
    return f"https://wa.me/{numero}?text=" + urllib.parse.quote(alert_text(a)[:1500])
def email_alert(a, to):
    return dict(to=[to], subject=f"[Prospección] {a['tipo']}: {a['empresa']}", body=alert_text(a))
