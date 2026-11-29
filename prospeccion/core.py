"""Núcleo de prospección B2B ISOVAL. Solo stdlib. Registro central: SQLite."""
import sqlite3, json, re, hashlib, datetime as dt, unicodedata, os

SCHEMA = """
CREATE TABLE IF NOT EXISTS campaigns(id TEXT PRIMARY KEY, config TEXT, estado TEXT, version TEXT, aprobado_hash TEXT, aprobado_en TEXT);
CREATE TABLE IF NOT EXISTS companies(id INTEGER PRIMARY KEY, dominio TEXT UNIQUE, nombre TEXT, industria TEXT, mercado TEXT, tamano TEXT,
  senal TEXT, senal_url TEXT, senal_fecha TEXT, senal_verificada INTEGER, relacion_oferta INTEGER, cliente_actual INTEGER DEFAULT 0, oportunidad_activa INTEGER DEFAULT 0, propietario TEXT);
CREATE TABLE IF NOT EXISTS contacts(id INTEGER PRIMARY KEY, company_id INTEGER, campaign_id TEXT, nombre TEXT, cargo TEXT, email TEXT, email_fuente TEXT,
  email_estado TEXT, principal INTEGER DEFAULT 1, score INTEGER, desglose TEXT, estado TEXT, motivo TEXT, UNIQUE(campaign_id,email));
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, contact_id INTEGER, campaign_id TEXT, paso INTEGER, asunto TEXT, cuerpo TEXT, hash TEXT,
  estado TEXT, idem_key TEXT UNIQUE, programado TEXT, thread_id TEXT, message_id TEXT, enviado_en TEXT, razon TEXT, fuente TEXT, revision TEXT);
CREATE TABLE IF NOT EXISTS replies(id INTEGER PRIMARY KEY, ext_id TEXT UNIQUE, contact_id INTEGER, thread_id TEXT, remitente TEXT, texto TEXT, tipo TEXT, accion TEXT, extra TEXT, recibido TEXT);
CREATE TABLE IF NOT EXISTS suppressions(id INTEGER PRIMARY KEY, valor TEXT, alcance TEXT, fecha TEXT, motivo TEXT, UNIQUE(valor,alcance));
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY, clave TEXT UNIQUE, reply_id INTEGER, payload TEXT, estado TEXT, intentos INTEGER DEFAULT 0, error TEXT);
CREATE TABLE IF NOT EXISTS cursor(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS log(id INTEGER PRIMARY KEY, ts TEXT, nivel TEXT, evento TEXT, detalle TEXT);
"""
def now(): return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
def norm(s): return unicodedata.normalize("NFKD", s or "").encode("ascii","ignore").decode().lower()
def domain(email): return email.split("@")[-1].strip().lower()
def connect(path=":memory:"):
    c = sqlite3.connect(path); c.row_factory = sqlite3.Row; c.executescript(SCHEMA); return c
def log(c, nivel, evento, detalle=""):
    c.execute("INSERT INTO log(ts,nivel,evento,detalle) VALUES(?,?,?,?)", (now(), nivel, evento, str(detalle))); c.commit()

# ---------- campaña ----------
def load_campaign(c, cfg):
    h = hashlib.sha256(json.dumps(cfg, sort_keys=True).encode()).hexdigest()[:12]
    c.execute("INSERT OR REPLACE INTO campaigns(id,config,estado,version) VALUES(?,?,?,?)", (cfg["id"], json.dumps(cfg), cfg.get("estado","revision"), h)); c.commit()
def cfg_of(c, cid): return json.loads(c.execute("SELECT config FROM campaigns WHERE id=?", (cid,)).fetchone()["config"])
def set_state(c, cid, estado): c.execute("UPDATE campaigns SET estado=? WHERE id=?", (estado, cid)); c.commit(); log(c, "info", "campaign_state", f"{cid}->{estado}")
def pause(c, cid):
    set_state(c, cid, "pausada")
    c.execute("UPDATE messages SET estado='cancelado', razon='campaña pausada' WHERE campaign_id=? AND estado IN('en_cola','aprobado')", (cid,)); c.commit()

# ---------- bajas ----------
def suppressed(c, email):
    e = email.lower(); d = domain(e)
    r = c.execute("SELECT * FROM suppressions WHERE (alcance='email' AND valor=?) OR (alcance='dominio' AND valor=?)", (e, d)).fetchone()
    return r
def suppress(c, valor, alcance, motivo):
    c.execute("INSERT OR IGNORE INTO suppressions(valor,alcance,fecha,motivo) VALUES(?,?,?,?)", (valor.lower(), alcance, now(), motivo)); c.commit()

# ---------- calificación ----------
def score(p, cfg):
    s = cfg["segmento"]; d = {}
    fit = 0
    if norm(p.get("industria")) in [norm(x) for x in s["industrias"]]: fit += 2
    if p.get("mercado") in s["mercados"]: fit += 1
    if norm(p.get("cargo","")) and any(k in norm(p["cargo"]) for k in map(norm, s["cargos"])): fit += 1
    d["ajuste"] = fit
    sig = 0
    if p.get("senal"):
        sig = 1 + (1 if p.get("senal_url") else 0) + (1 if p.get("senal_fecha","") >= "2026-01-01" else 0)
        if not p.get("senal_url"): sig = min(sig, 1)
    d["senal"] = sig
    d["oferta"] = max(0, min(2, int(p.get("relacion_oferta", 0)))); 
    em = p.get("email"); d["canal"] = 1 if em and p.get("email_fuente") and p.get("email_verificado") else 0
    return sum(d.values()), d

def ingest(c, cid, p):
    """Devuelve (estado, motivo). Estados: calificado | investigacion | excluido | duplicado | descartado"""
    cfg = cfg_of(c, cid); ex = cfg["exclusiones"]
    em = (p.get("email") or "").strip().lower(); dom = (p.get("dominio") or (domain(em) if em else "")).lower()
    if not dom: return "investigacion", "sin dominio"
    # duplicados
    if em and c.execute("SELECT 1 FROM contacts WHERE campaign_id=? AND email=?", (cid, em)).fetchone(): return "duplicado", "email ya en campaña"
    # exclusiones (prevalecen sobre puntuación)
    motivo = None
    if em and (suppressed(c, em)): motivo = "baja previa"
    elif suppressed(c, "x@"+dom) and c.execute("SELECT 1 FROM suppressions WHERE alcance='dominio' AND valor=?", (dom,)).fetchone(): motivo = "baja de dominio"
    elif p.get("cliente_actual"): motivo = "cliente actual"
    elif p.get("oportunidad_activa"): motivo = "oportunidad/conversación comercial activa"
    elif dom in ex["dominios"] or p.get("nombre") in ex["empresas"] or norm(p.get("industria")) in map(norm, ex["sectores"]): motivo = "exclusión de campaña"
    else:
        o = c.execute("""SELECT 1 FROM contacts ct JOIN companies co ON co.id=ct.company_id WHERE co.dominio=? AND ct.campaign_id<>? AND ct.estado NOT IN('descartado','excluido','duplicado')""", (dom, cid)).fetchone()
        if o: motivo = "empresa en otra campaña (coordinar)"
    sc, d = score(p, cfg)
    co = c.execute("SELECT id FROM companies WHERE dominio=?", (dom,)).fetchone()
    if not co:
        cur = c.execute("INSERT INTO companies(dominio,nombre,industria,mercado,tamano,senal,senal_url,senal_fecha,senal_verificada,relacion_oferta,cliente_actual,oportunidad_activa,propietario) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
          (dom, p.get("nombre"), p.get("industria"), p.get("mercado"), p.get("tamano"), p.get("senal"), p.get("senal_url"), p.get("senal_fecha"), 1 if p.get("senal_url") else 0, p.get("relacion_oferta",0), int(bool(p.get("cliente_actual"))), int(bool(p.get("oportunidad_activa"))), p.get("propietario")))
        co_id = cur.lastrowid
    else: co_id = co["id"]
    # un contacto principal por empresa en piloto
    principal = 0 if c.execute("SELECT 1 FROM contacts WHERE company_id=? AND campaign_id=? AND principal=1 AND estado<>'excluido'", (co_id, cid)).fetchone() else 1
    if motivo: estado = "excluido"
    elif not em or not p.get("email_fuente") or not p.get("email_verificado"): estado, motivo = "investigacion", "correo sin origen/verificación"
    elif sc < cfg["umbral"]: estado, motivo = "descartado", f"puntuación {sc} < {cfg['umbral']}"
    elif not principal: estado, motivo = "alternativa", "otro contacto principal ya preparado"
    else: estado, motivo = "calificado", "ok"
    c.execute("INSERT INTO contacts(company_id,campaign_id,nombre,cargo,email,email_fuente,email_estado,principal,score,desglose,estado,motivo) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
      (co_id, cid, p.get("contacto"), p.get("cargo"), em or None, p.get("email_fuente"), "verificado" if p.get("email_verificado") else "pendiente", principal, sc, json.dumps(d), estado, motivo)); c.commit()
    return estado, motivo

# ---------- redacción ----------
def wc(t): return len(re.findall(r"\w+", t))
def draft_first(c, contact_id):
    ct = c.execute("SELECT * FROM contacts WHERE id=?", (contact_id,)).fetchone()
    co = c.execute("SELECT * FROM companies WHERE id=?", (ct["company_id"],)).fetchone(); cfg = cfg_of(c, ct["campaign_id"])
    pend = []
    if not co["senal_verificada"]: pend.append("señal sin fuente")
    generico = not ct["nombre"]
    if generico: pend.append("sin contacto nombrado: saludo genérico, confirmar destinatario")
    if cfg["remitente"]["nombre"] == "PENDIENTE": pend.append("remitente sin definir")
    nombre = (ct["nombre"] or "").split(" ")[0] or f"equipo de {co['nombre']}"
    asunto = f"Diseño y obra para {co['nombre']}"
    cuerpo = (f"Hola {nombre},\n\nVi que {co['nombre']} {co['senal']}. Escribo porque, en proyectos así, suele pesar tener diseño y obra "
      f"bajo un mismo equipo.\n\n{cfg['negocio']['oferta']}\n\nComo referencia: {cfg['negocio']['prueba_aprobada'][1]}.\n\n{cfg['cta']}\n\n")
    firma = f"{cfg['remitente']['nombre']}\n{cfg['remitente']['cargo']}\n{cfg['remitente']['firma']}\n\n{cfg['baja_texto']}"
    n = wc(cuerpo)
    if not 60 <= n <= 110: pend.append(f"cuerpo {n} palabras (fuera de 60–110)")
    if re.search(r"\{\{|\}\}|None|PENDIENTE", cuerpo + firma.replace("PENDIENTE","")) : pend.append("campo sin resolver")
    return _store(c, ct, 1, asunto, cuerpo + firma, "borrador_pendiente_revision" if pend else "borrador", "; ".join(pend), co["senal_url"])

def draft_followup(c, ct, paso, cfg):
    co = c.execute("SELECT * FROM companies WHERE id=?", (ct["company_id"],)).fetchone(); nombre = (ct["nombre"] or "").split(" ")[0]
    if paso == 2:
        cuerpo = f"Hola {nombre},\n\nRetomo mi mensaje: un caso concreto es {cfg['negocio']['prueba_aprobada'][0]} Si le sirve, le muestro cómo cerramos presupuesto antes de iniciar obra.\n\n{cfg['cta']}\n\n"
    else:
        cuerpo = f"Hola {nombre},\n\nCierro por aquí para no insistir. Si más adelante {co['nombre']} retoma el proyecto, basta con responder este correo.\n\n"
    firma = f"{cfg['remitente']['nombre']}\n{cfg['remitente']['firma']}\n\n{cfg['baja_texto']}"
    return _store(c, ct, paso, "Re: " + (c.execute("SELECT asunto FROM messages WHERE contact_id=? AND paso=1", (ct["id"],)).fetchone()["asunto"]), cuerpo + firma, "borrador", "", co["senal_url"])

def _store(c, ct, paso, asunto, cuerpo, estado, razon, fuente):
    h = hashlib.sha256((asunto + cuerpo).encode()).hexdigest()[:12]
    key = f"{ct['campaign_id']}:{ct['id']}:{paso}"
    c.execute("INSERT OR IGNORE INTO messages(contact_id,campaign_id,paso,asunto,cuerpo,hash,estado,idem_key,razon,fuente) VALUES(?,?,?,?,?,?,?,?,?,?)", (ct["id"], ct["campaign_id"], paso, asunto, cuerpo, h, estado, key, razon, fuente)); c.commit()
    return c.execute("SELECT * FROM messages WHERE idem_key=?", (key,)).fetchone()

# ---------- agenda / días hábiles ----------
def add_bdays(start, n, cfg):
    d = start; env = cfg["envio"]
    while n > 0:
        d += dt.timedelta(days=1)
        if d.weekday() in env["dias_habiles"] and d.isoformat() not in env["festivos"]: n -= 1
    return d

# ---------- aprobación ----------
def batch_hash(c, cid):
    rows = c.execute("SELECT id,hash FROM messages WHERE campaign_id=? AND paso=1 AND estado IN('borrador','aprobado') ORDER BY id", (cid,)).fetchall()
    return hashlib.sha256(json.dumps([(r["id"], r["hash"]) for r in rows]).encode()).hexdigest()[:12]
def approve_batch(c, cid, preview_hash, start=None):
    """Aprueba SOLO si el hash revisado coincide con el contenido actual (cambio material = nueva revisión)."""
    cur = batch_hash(c, cid)
    if preview_hash != cur: raise ValueError(f"El contenido cambió desde la revisión ({preview_hash} != {cur}); revise de nuevo")
    cfg = cfg_of(c, cid); start = start or dt.date.today()
    n = 0
    for m in c.execute("SELECT * FROM messages WHERE campaign_id=? AND paso=1 AND estado='borrador'", (cid,)).fetchall():
        c.execute("UPDATE messages SET estado='en_cola', programado=? WHERE id=?", (start.isoformat(), m["id"]))
        f1 = add_bdays(start, cfg["secuencia"]["seguimiento1_dias_habiles"], cfg); f2 = add_bdays(f1, cfg["secuencia"]["seguimiento2_dias_habiles"], cfg)
        ct = c.execute("SELECT * FROM contacts WHERE id=?", (m["contact_id"],)).fetchone()
        for paso, f in ((2, f1), (3, f2)):
            fm = draft_followup(c, ct, paso, cfg); c.execute("UPDATE messages SET estado='en_cola', programado=? WHERE id=?", (f.isoformat(), fm["id"]))
        n += 1
    c.execute("UPDATE campaigns SET aprobado_hash=?, aprobado_en=?, estado='activa' WHERE id=?", (cur, now(), cid)); c.commit(); log(c, "info", "approved", f"{cid} {n} contactos"); return n

# ---------- envío ----------
class SimProvider:
    """Simula proveedor. fallo: 'timeout' deja resultado incierto pero el mensaje SÍ sale (para probar verificación)."""
    def __init__(self): self.sent = []; self.fallo = None; self.n = 0
    def send(self, to, asunto, cuerpo, thread_id=None, idem=None):
        if self.fallo == "error": raise ConnectionError("proveedor caído")
        self.n += 1; mid = f"<sim{self.n}@isoval.test>"; self.sent.append(dict(to=to, asunto=asunto, idem=idem, mid=mid, thread=thread_id or f"T{self.n}"))
        if self.fallo == "timeout": raise TimeoutError("sin respuesta")
        return {"message_id": mid, "thread_id": thread_id or f"T{self.n}"}
    def find_sent(self, idem): return next((s for s in self.sent if s["idem"] == idem), None)

def run_due(c, cid, provider, today=None, real=False):
    """Procesa en_cola con fecha <= hoy. Devuelve contadores. real=True exige ALLOW_REAL_SEND=1."""
    if real and os.environ.get("ALLOW_REAL_SEND") != "1": raise PermissionError("envío real bloqueado: falta ALLOW_REAL_SEND=1 y aprobación")
    today = (today or dt.date.today()).isoformat(); out = dict(enviado=0, omitido=0, incierto=0, error=0)
    camp = c.execute("SELECT * FROM campaigns WHERE id=?", (cid,)).fetchone(); cfg = json.loads(camp["config"])
    if camp["estado"] != "activa": return out | {"bloqueado": f"campaña en estado {camp['estado']}"}
    limite = cfg["envio"]["limite_diario"]
    for m in c.execute("SELECT * FROM messages WHERE campaign_id=? AND estado='en_cola' AND programado<=? ORDER BY paso,id", (cid, today)).fetchall():
        if c.execute("SELECT COUNT(*) FROM messages WHERE enviado_en LIKE ? AND campaign_id=?", (today + "%", cid)).fetchone()[0] >= limite: break
        ct = c.execute("SELECT * FROM contacts WHERE id=?", (m["contact_id"],)).fetchone()
        # comprobación final
        why = None
        if camp["estado"] != "activa": why = "campaña no activa"
        elif ct["estado"] in ("interesado","respondio","rechazo","baja","pausado","rebotado","ausente","revision"): why = f"contacto {ct['estado']}"
        elif suppressed(c, ct["email"]): why = "baja"
        elif m["paso"] == 1 and m["hash"] != hashlib.sha256((m["asunto"] + m["cuerpo"]).encode()).hexdigest()[:12]: why = "contenido distinto al aprobado"
        if why:
            c.execute("UPDATE messages SET estado='cancelado', razon=? WHERE id=?", (why, m["id"])); out["omitido"] += 1; continue
        # reclamar atómicamente (evita doble proceso concurrente)
        if c.execute("UPDATE messages SET estado='enviando' WHERE id=? AND estado='en_cola'", (m["id"],)).rowcount == 0: continue
        c.commit()
        prev = c.execute("SELECT thread_id FROM messages WHERE contact_id=? AND thread_id IS NOT NULL ORDER BY paso LIMIT 1", (ct["id"],)).fetchone()
        try:
            r = provider.send(ct["email"], m["asunto"], m["cuerpo"], prev["thread_id"] if prev else None, m["idem_key"])
            c.execute("UPDATE messages SET estado='aceptado', message_id=?, thread_id=?, enviado_en=? WHERE id=?", (r["message_id"], r["thread_id"], now(), m["id"])); out["enviado"] += 1
            if m["paso"] == 1: c.execute("UPDATE contacts SET estado='contactado' WHERE id=?", (ct["id"],))
        except Exception as e:
            f = provider.find_sent(m["idem_key"]) if hasattr(provider, "find_sent") else None
            if f: c.execute("UPDATE messages SET estado='aceptado', message_id=?, thread_id=?, enviado_en=?, razon='verificado en enviados tras error' WHERE id=?", (f["mid"], f["thread"], now(), m["id"])); out["enviado"] += 1
            else:
                c.execute("UPDATE messages SET estado='incierto', razon=? WHERE id=?", (str(e), m["id"])); out["incierto"] += 1; log(c, "error", "send_failed", f"{m['idem_key']}: {e}")
        c.commit()
    return out

# ---------- respuestas ----------
MESES = {m: i+1 for i, m in enumerate("enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split())}
def strip_quoted(t):
    out = []
    for l in t.splitlines():
        if l.strip().startswith(">") or re.match(r"^(el .* escribi[oó]|on .* wrote|-{2,}\s*(mensaje original|original message)|de:|from:)", l.strip(), re.I): break
        out.append(l)
    return "\n".join(out).strip()
def classify(text, sender="", subject=""):
    t = norm(strip_quoted(text)); extra = {}
    if re.search(r"mailer-daemon|postmaster", norm(sender)) or re.search(r"delivery status|undeliverable|no se pudo entregar|address not found|user unknown", t):
        extra["definitivo"] = bool(re.search(r"550|user unknown|address not found|no existe|does not exist", t)); return "rebote", extra
    if re.search(r"fuera de (la )?oficina|respuesta automatica|auto-?reply|out of office|de vacaciones", t + norm(subject)):
        m = re.search(r"(?:regres\w+|vuelvo|de regreso|return\w*)\D{0,25}(\d{1,2}) de (\w+)", t)
        if m and m.group(2) in MESES:
            y = dt.date.today().year; d = dt.date(y, MESES[m.group(2)], int(m.group(1)))
            extra["regreso"] = (d if d >= dt.date.today() else d.replace(year=y+1)).isoformat()
        return "ausencia", extra
    if re.search(r"\b(baja|darme de baja|dar de baja|no me contacten|no nos contacten|no me escriban|no volver a escribir|eliminen mi|remuevan|unsubscribe|stop)\b|no (quiero|queremos) (recibir|mas correos)|dejen de (escribir|contactar)", t):
        extra["alcance"] = "dominio" if re.search(r"(ninguna persona|nadie|toda la empresa|todos en|nuestra empresa|ninguno de nosotros)", t) else "email"; return "baja", extra
    if re.search(r"no (me |nos )?interes|no gracias|no por ahora|no es de nuestro interes|no necesitamos|ya tenemos (arquitecto|constructor)", t): return "rechazo", extra
    if re.search(r"(mas adelante|en unos meses|el proximo (año|ano|trimestre|mes)|despues de (enero|las fiestas)|retomamos)", t):
        extra["revisar"] = "pendiente fecha"; return "mas_adelante", extra
    dias = re.search(r"\b(lunes|martes|miercoles|jueves|viernes)\b", t)
    if dias and re.search(r"(te sirve|le sirve|podemos|reunion|llamada|agendar|vernos|visita)", t): extra["dia"] = dias.group(1); return "horario", extra
    if re.search(r"(contacte|escriba|hable|pase|comparto el contacto|derivo|reenvio).*(a |con )|(quien lleva|la persona encargada|mi colega|mi socio)", t) and re.search(r"[\w.-]+@[\w.-]+", t) is not None: 
        extra["nuevo_email"] = re.search(r"[\w.+-]+@[\w-]+\.[\w.-]+", strip_quoted(text)).group(0).lower(); return "derivacion", extra
    if re.search(r"(me interesa|nos interesa|interesad|cuentenme|cuentame|envie|mandame|manden|mas informacion|cotiza|presupuesto|precio|costo)", t):
        return ("pregunta" if "?" in t and not re.search(r"me interesa|nos interesa", t) else "interes"), extra
    if "?" in t: return "pregunta", extra
    return "ambigua", extra

def next_weekday(name, base):
    idx = ["lunes","martes","miercoles","jueves","viernes"].index(name); d = base + dt.timedelta(days=1)
    while d.weekday() != idx: d += dt.timedelta(days=1)
    return d

def process_reply(c, ext_id, sender, subject, text, thread_id=None, today=None):
    today = today or dt.date.today()
    if c.execute("SELECT 1 FROM replies WHERE ext_id=?", (ext_id,)).fetchone(): return "duplicado"
    # relacionar con hilo / contacto
    m = c.execute("SELECT contact_id FROM messages WHERE thread_id=? LIMIT 1", (thread_id,)).fetchone() if thread_id else None
    ct = c.execute("SELECT * FROM contacts WHERE id=?", (m["contact_id"],)).fetchone() if m else None
    coincide = bool(ct and ct["email"] == domain_free(sender))
    tipo, extra = classify(text, sender, subject)
    if tipo == "rebote" and not ct: tipo = "ambigua"
    if not ct or (not coincide and tipo not in ("rebote", "ausencia")): 
        c.execute("INSERT INTO replies(ext_id,contact_id,thread_id,remitente,texto,tipo,accion,extra,recibido) VALUES(?,?,?,?,?,?,?,?,?)", (ext_id, ct["id"] if ct else None, thread_id, sender, text, tipo, "revision_manual: remitente/hilo no coincide", json.dumps(extra), now())); c.commit()
        if ct: _pause_contact(c, ct["id"], "revision")
        return "revision"
    cid = ct["campaign_id"]; cfg = cfg_of(c, cid); accion = ""; estado = None
    if tipo == "baja":
        alc = extra["alcance"]; suppress(c, ct["email"] if alc == "email" else domain(ct["email"]), alc, "solicitud en respuesta"); estado = "baja"; accion = f"baja ({alc}); pendientes cancelados"
        if alc == "dominio":
            for o in c.execute("SELECT id FROM contacts WHERE company_id=?", (ct["company_id"],)).fetchall(): _pause_contact(c, o["id"], "baja", cancel_only=True)
    elif tipo == "rechazo": estado, accion = "rechazo", "secuencia detenida"
    elif tipo == "rebote":
        if extra.get("definitivo"): suppress(c, ct["email"], "email", "rebote definitivo"); estado, accion = "rebotado", "dirección invalidada"
        else: estado, accion = "pausado", "rebote temporal: revisar"
    elif tipo == "ausencia":
        estado = "ausente"; accion = f"pausa; revisar {extra['regreso']}" if "regreso" in extra else "pausa; sin fecha: a revisión"
    elif tipo == "mas_adelante": estado, accion = "pausado", "pausa; tarea: fijar fecha de revisión"
    elif tipo == "derivacion": estado, accion = "pausado", f"revisar pertinencia de {extra.get('nuevo_email')} antes de nuevo mensaje"
    elif tipo == "ambigua": estado, accion = "revision", "a revisión humana"
    else: estado, accion = "interesado", "pausa; aviso + borrador"
    _pause_contact(c, ct["id"], estado)
    rid = c.execute("INSERT INTO replies(ext_id,contact_id,thread_id,remitente,texto,tipo,accion,extra,recibido) VALUES(?,?,?,?,?,?,?,?,?)", (ext_id, ct["id"], thread_id, sender, text, tipo, accion, json.dumps(extra), now())).lastrowid
    if tipo in ("interes", "pregunta", "horario"):
        d = draft_reply(c, ct, tipo, extra, cfg, today)
        c.execute("INSERT OR IGNORE INTO notifications(clave,reply_id,payload,estado) VALUES(?,?,?,'pendiente')", (f"reply:{rid}", rid, json.dumps(build_alert(c, ct, tipo, text, d, cfg, thread_id), ensure_ascii=False)))
    c.commit(); return tipo

def domain_free(sender):
    m = re.search(r"[\w.+-]+@[\w-]+\.[\w.-]+", sender); return m.group(0).lower() if m else sender.lower()
def _pause_contact(c, contact_id, estado, cancel_only=False):
    if not cancel_only: c.execute("UPDATE contacts SET estado=? WHERE id=?", (estado, contact_id))
    else: c.execute("UPDATE contacts SET estado='baja' WHERE id=?", (contact_id,))
    c.execute("UPDATE messages SET estado='cancelado', razon=? WHERE contact_id=? AND estado IN('en_cola','aprobado')", (f"secuencia detenida: {estado}", contact_id)); c.commit()

def draft_reply(c, ct, tipo, extra, cfg, today):
    n = (ct["nombre"] or "").split(" ")[0]; r = cfg["remitente"]
    if tipo == "horario":
        f = next_weekday(extra["dia"], today); tz = cfg["envio"]["zona_horaria"]
        cuerpo = f"Hola {n},\n\nGracias por la respuesta. Para el {extra['dia']} {f.isoformat()} ({tz}), ¿a qué hora le conviene? [REVISAR AGENDA: disponibilidad sin comprobar; no confirmar hasta verificarla]\n\n{r['nombre']}"
    elif tipo == "pregunta":
        cuerpo = f"Hola {n},\n\nGracias por escribir. Sobre su pregunta: {cfg['negocio']['oferta']} Si me comparte [dato necesario: alcance/ubicación/superficie], le doy una respuesta puntual. [REVISAR: completar con información aprobada]\n\n{r['nombre']}"
    else:
        cuerpo = f"Hola {n},\n\nGracias por responder. El primer paso es una visita o asesoría inicial sin costo, donde definimos alcance y presupuesto. ¿Le queda bien una llamada de 15 minutos esta semana? [REVISAR AGENDA antes de proponer horarios]\n\n{r['nombre']}"
    return cuerpo
def build_alert(c, ct, tipo, text, borrador, cfg, thread_id):
    co = c.execute("SELECT nombre FROM companies WHERE id=?", (ct["company_id"],)).fetchone()
    return dict(empresa=co["nombre"], contacto=f"{ct['nombre']} <{ct['email']}>", campaña=ct["campaign_id"], tipo=tipo, resumen=strip_quoted(text)[:280], enlace_hilo=f"https://mail.google.com/mail/u/0/#all/{thread_id}",
      siguiente_paso="Revisar y enviar borrador", borrador=borrador, responsable=cfg["avisos"]["responsable"], responder_antes_de=f"{cfg['avisos']['sla_horas']} h")

# ---------- avisos ----------
class SimNotifier:
    def __init__(self): self.out = []; self.fallar = False
    def send(self, payload):
        if self.fallar: raise ConnectionError("canal de avisos caído")
        self.out.append(payload)
def flush_notifications(c, notifier):
    n = 0
    for r in c.execute("SELECT * FROM notifications WHERE estado IN('pendiente','error')").fetchall():
        try: notifier.send(json.loads(r["payload"])); c.execute("UPDATE notifications SET estado='enviado' WHERE id=?", (r["id"],)); n += 1
        except Exception as e: c.execute("UPDATE notifications SET estado='error', intentos=intentos+1, error=? WHERE id=?", (str(e), r["id"])); log(c, "error", "notify_failed", e)
    c.commit(); return n

# ---------- reporte ----------
def report(c, cid):
    q = lambda s, *a: c.execute(s, a).fetchone()[0]
    contactados = q("SELECT COUNT(DISTINCT contact_id) FROM messages WHERE campaign_id=? AND paso=1 AND enviado_en IS NOT NULL", cid)
    reb = q("SELECT COUNT(*) FROM replies r JOIN contacts k ON k.id=r.contact_id WHERE k.campaign_id=? AND r.tipo='rebote' AND r.extra LIKE '%true%'", cid)
    base = contactados - reb
    humanas = q("SELECT COUNT(DISTINCT contact_id) FROM replies r JOIN contacts k ON k.id=r.contact_id WHERE k.campaign_id=? AND r.tipo NOT IN('ausencia','rebote')", cid)
    pos = q("SELECT COUNT(DISTINCT contact_id) FROM replies r JOIN contacts k ON k.id=r.contact_id WHERE k.campaign_id=? AND r.tipo IN('interes','pregunta','horario')", cid)
    pct = lambda a: f"{a/base:.0%}" if base > 0 else "n/d"
    return dict(prospectos_investigados=q("SELECT COUNT(*) FROM contacts WHERE campaign_id=?", cid), calificados=q("SELECT COUNT(*) FROM contacts WHERE campaign_id=? AND estado IN('calificado','contactado','interesado','pausado','rechazo','baja','ausente','rebotado','revision')", cid),
      aprobados=q("SELECT COUNT(DISTINCT contact_id) FROM messages WHERE campaign_id=? AND paso=1 AND estado IN('en_cola','aceptado','cancelado')", cid), contactos_unicos_enviados=contactados,
      iniciales_enviados=q("SELECT COUNT(*) FROM messages WHERE campaign_id=? AND paso=1 AND enviado_en IS NOT NULL", cid), seguimientos_enviados=q("SELECT COUNT(*) FROM messages WHERE campaign_id=? AND paso>1 AND enviado_en IS NOT NULL", cid),
      rebotes_definitivos=reb, bajas=q("SELECT COUNT(*) FROM replies r JOIN contacts k ON k.id=r.contact_id WHERE k.campaign_id=? AND r.tipo='baja'", cid),
      base_tasas=f"contactos únicos enviados ({contactados}) − rebotes definitivos ({reb}) = {base}", respuestas_humanas_unicas=humanas, tasa_respuesta=pct(humanas), respuestas_positivas_unicas=pos, tasa_positiva=pct(pos),
      nota="Muestra pequeña: resultado preliminar" if base < 100 else "")
