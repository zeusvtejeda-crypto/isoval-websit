import sys, json, pathlib, unittest, datetime as dt
sys.path.insert(0, str(pathlib.Path(__file__).parent.parent)); import core
HERE = pathlib.Path(__file__).parent.parent
CFG = json.load(open(HERE / "campaign_pilot.json")); CFG["remitente"].update(nombre="Remitente de Prueba", cargo="Dirección", email="prueba@isoval.test")
P = {p["nombre"]: p for p in json.load(open(HERE / "data/prospectos_ficticios.json"))["prospectos"]}
D0 = dt.date(2026, 11, 30)  # lunes
def setup():
    c = core.connect(); core.load_campaign(c, CFG); return c
def ready(c, names=("Hotel Boutique Palma Azul",)):
    for n in names:
        core.ingest(c, CFG["id"], P[n])
    for k in c.execute("SELECT id FROM contacts WHERE estado='calificado'").fetchall(): core.draft_first(c, k["id"])
    core.approve_batch(c, CFG["id"], core.batch_hash(c, CFG["id"]), D0)
def first_send(c, prov, day=D0): return core.run_due(c, CFG["id"], prov, day)
def thread(c): return c.execute("SELECT thread_id FROM messages WHERE thread_id IS NOT NULL").fetchone()[0]

class T(unittest.TestCase):
    def test01_prospecto_adecuado(self):
        c = setup(); self.assertEqual(core.ingest(c, CFG["id"], P["Hotel Boutique Palma Azul"])[0], "calificado")
        m = core.draft_first(c, 1); self.assertEqual(m["estado"], "borrador"); self.assertTrue(m["fuente"].startswith("https://"))
        body = m["cuerpo"].split("Si no desea")[0]; self.assertTrue(60 <= core.wc(body.split("\n\nRemitente")[0]) <= 140)
        self.assertNotIn("{{", m["cuerpo"])
    def test02_datos_insuficientes(self):
        c = setup(); self.assertEqual(core.ingest(c, CFG["id"], P["Hotel Sin Correo"])[0], "investigacion")
        self.assertEqual(core.ingest(c, CFG["id"], P["Tienda de Abarrotes Lupita"])[0], "descartado")
        cfg2 = json.loads(json.dumps(CFG)); cfg2["remitente"]["nombre"] = "PENDIENTE"; c2 = core.connect(); core.load_campaign(c2, cfg2); core.ingest(c2, CFG["id"], P["Hotel Boutique Palma Azul"])
        self.assertEqual(core.draft_first(c2, 1)["estado"], "borrador_pendiente_revision")
    def test03_duplicado(self):
        c = setup(); core.ingest(c, CFG["id"], P["Hotel Boutique Palma Azul"]); self.assertEqual(core.ingest(c, CFG["id"], P["Hotel Palma Azul (duplicado)"])[0], "duplicado")
        self.assertEqual(c.execute("SELECT COUNT(*) FROM contacts").fetchone()[0], 1)
    def test04_excluidos(self):
        c = setup(); core.suppress(c, "ana@bajaprevia.example", "email", "baja")
        self.assertEqual(core.ingest(c, CFG["id"], P["Restaurante Baja Previa"])[0], "excluido")
        self.assertEqual(core.ingest(c, CFG["id"], P["Hotel En Negociación"])[0], "excluido")
        self.assertFalse(c.execute("SELECT 1 FROM contacts WHERE estado='calificado'").fetchone())
    def test05_aprobacion(self):
        c = setup(); core.ingest(c, CFG["id"], P["Hotel Boutique Palma Azul"]); core.draft_first(c, 1)
        prov = core.SimProvider(); self.assertIn("bloqueado", first_send(c, prov)); self.assertEqual(prov.sent, [])
        h = core.batch_hash(c, CFG["id"]); c.execute("UPDATE messages SET cuerpo=cuerpo||' EXTRA', hash='cambio' WHERE paso=1"); c.commit()
        with self.assertRaises(ValueError): core.approve_batch(c, CFG["id"], h, D0)  # cambio material visible
        with self.assertRaises(PermissionError): core.run_due(c, CFG["id"], prov, D0, real=True)
    def test06_interes(self):
        c = setup(); ready(c); prov = core.SimProvider(); first_send(c, prov); th = thread(c)
        r = core.process_reply(c, "e1", "laura@palmaazul.example", "Re: Idea", "Me interesa, ¿pueden enviarme más información y presupuesto?\n\nEl lun escribió:\n> Hola", th)
        self.assertEqual(r, "interes"); self.assertEqual(c.execute("SELECT COUNT(*) FROM messages WHERE estado='cancelado'").fetchone()[0], 2)
        n = core.SimNotifier(); self.assertEqual(core.flush_notifications(c, n), 1); a = n.out[0]
        self.assertIn(th, a["enlace_hilo"]); self.assertIn("REVISAR AGENDA", a["borrador"]); self.assertEqual(core.flush_notifications(c, n), 0)  # un solo aviso
    def test07_baja_otra_campania(self):
        c = setup(); ready(c); first_send(c, core.SimProvider()); th = thread(c)
        self.assertEqual(core.process_reply(c, "e2", "laura@palmaazul.example", "Re", "Por favor, no me contacten más. Ninguna persona de la empresa desea recibir correos.", th), "baja")
        self.assertTrue(core.suppressed(c, "otro@palmaazul.example"))
        cfg2 = dict(CFG, id="otra"); core.load_campaign(c, cfg2); self.assertEqual(core.ingest(c, "otra", dict(P["Hotel Boutique Palma Azul"], email="otro@palmaazul.example"))[0], "excluido")
    def test08_ausencia_rebote(self):
        c = setup(); ready(c, ("Hotel Boutique Palma Azul", "Beach Club Marea")); first_send(c, core.SimProvider())
        ths = [r[0] for r in c.execute("SELECT thread_id FROM messages WHERE paso=1 ORDER BY id")]
        self.assertEqual(core.process_reply(c, "a1", "laura@palmaazul.example", "Respuesta automática", "Estoy fuera de la oficina. Regreso el 5 de enero.", ths[0], D0), "ausencia")
        self.assertEqual(c.execute("SELECT estado FROM contacts WHERE email='laura@palmaazul.example'").fetchone()[0], "ausente")
        self.assertIn("2027-01-05", c.execute("SELECT extra FROM replies WHERE ext_id='a1'").fetchone()[0])
        self.assertEqual(core.process_reply(c, "b1", "MAILER-DAEMON@x", "Undeliverable", "550 user unknown", ths[1]), "rebote")
        self.assertTrue(core.suppressed(c, "diego@marea.example")); self.assertEqual(c.execute("SELECT estado FROM contacts WHERE email='diego@marea.example'").fetchone()[0], "rebotado")
    def test09_respuesta_antes_de_seguimiento(self):
        c = setup(); ready(c); prov = core.SimProvider(); first_send(c, prov); th = thread(c)
        fu = core.add_bdays(D0, 3, CFG)
        # la respuesta llega pero el seguimiento ya estaba en cola: la comprobación final lo bloquea
        c.execute("UPDATE contacts SET estado='interesado'"); c.commit()  # simula carrera: estado cambia sin cancelar aún
        out = core.run_due(c, CFG["id"], prov, fu); self.assertEqual(out["enviado"], 0); self.assertEqual(len(prov.sent), 1)
    def test10_idempotencia(self):
        c = setup(); ready(c); prov = core.SimProvider(); first_send(c, prov); first_send(c, prov); self.assertEqual(len(prov.sent), 1)
        core.process_reply(c, "dup", "laura@palmaazul.example", "Re", "Me interesa", thread(c)); self.assertEqual(core.process_reply(c, "dup", "laura@palmaazul.example", "Re", "Me interesa", thread(c)), "duplicado")
        self.assertEqual(c.execute("SELECT COUNT(*) FROM notifications").fetchone()[0], 1)
        c2 = setup(); ready(c2); p2 = core.SimProvider(); p2.fallo = "timeout"; o = first_send(c2, p2)  # sale pero error: se verifica en enviados
        self.assertEqual((o["enviado"], o["incierto"], len(p2.sent)), (1, 0, 1))
    def test11_fallo_integracion(self):
        c = setup(); ready(c); p = core.SimProvider(); p.fallo = "error"; o = first_send(c, p); self.assertEqual(o["incierto"], 1)
        self.assertTrue(c.execute("SELECT 1 FROM log WHERE nivel='error'").fetchone())
        c.execute("UPDATE messages SET estado='en_cola', razon=NULL WHERE estado='incierto'"); c.commit(); p.fallo = None  # reanudar tras revisión
        self.assertEqual(first_send(c, p)["enviado"], 1)
        c.execute("INSERT INTO notifications(clave,payload,estado) VALUES('k','{}','pendiente')"); n = core.SimNotifier(); n.fallar = True; core.flush_notifications(c, n)
        self.assertEqual(c.execute("SELECT estado FROM notifications").fetchone()[0], "error"); n.fallar = False; self.assertEqual(core.flush_notifications(c, n), 1)
    def test12_reporte(self):
        c = setup(); ready(c, ("Hotel Boutique Palma Azul", "Beach Club Marea", "Desarrollos Costa Verde")); first_send(c, core.SimProvider())
        th = [r[0] for r in c.execute("SELECT thread_id FROM messages WHERE paso=1 ORDER BY id")]
        core.process_reply(c, "r1", "laura@palmaazul.example", "Re", "Nos interesa, cuéntenme más", th[0])
        core.process_reply(c, "r2", "diego@marea.example", "Re", "No me interesa, gracias", th[1])
        core.process_reply(c, "r3", "MAILER-DAEMON@x", "Undeliverable", "550 user unknown", th[2])
        r = core.report(c, CFG["id"]); self.assertEqual((r["contactos_unicos_enviados"], r["rebotes_definitivos"], r["respuestas_humanas_unicas"], r["respuestas_positivas_unicas"]), (3, 1, 2, 1))
        self.assertEqual((r["tasa_respuesta"], r["tasa_positiva"]), ("100%", "50%"))
    def test13_clasificador(self):
        for t, esp in [("¿Te sirve el jueves para una llamada?", "horario"), ("Más adelante, retomamos después de enero", "mas_adelante"), ("No gracias", "rechazo"), ("Escriba a mi colega pedro@otra.example, él lleva el proyecto", "derivacion"), ("ok", "ambigua")]:
            self.assertEqual(core.classify(t)[0], esp, t)
if __name__ == "__main__": unittest.main(verbosity=2)

class TBridge(unittest.TestCase):
    def test_puente(self):
        import bridge
        c = setup(); ready(c)
        self.assertEqual(len(bridge.export_gmail_drafts(c, CFG["id"])), 1)
        first_send(c, core.SimProvider()); th = thread(c)
        msg = dict(id="g1", threadId=th, **{"from": "Laura <laura@palmaazul.example>"}, subject="Re", body="Nos interesa, ¿cuánto cuesta?")
        self.assertEqual(bridge.import_inbox(c, [msg, msg])[1][1], "duplicado")
        self.assertEqual(c.execute("SELECT v FROM cursor").fetchone()[0], "g1")
        import json as j; a = j.loads(c.execute("SELECT payload FROM notifications").fetchone()[0])
        self.assertIn("wa.me/523114957286", bridge.whatsapp_link(a, "523114957286")); self.assertEqual(bridge.email_alert(a, "x@y.z")["to"], ["x@y.z"])
