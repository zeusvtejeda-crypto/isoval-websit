#!/usr/bin/env python3
"""Uso: python3 cli.py <cmd>  — registro en data/registro.sqlite. Modo revisión por defecto."""
import sys, json, argparse, pathlib, datetime as dt, core
HERE = pathlib.Path(__file__).parent; DB = HERE / "data" / "registro.sqlite"
def main():
    ap = argparse.ArgumentParser(); sp = ap.add_subparsers(dest="cmd", required=True)
    sp.add_parser("init"); i = sp.add_parser("import"); i.add_argument("archivo")
    sp.add_parser("draft"); sp.add_parser("review"); a = sp.add_parser("approve"); a.add_argument("hash")
    sp.add_parser("pause"); sp.add_parser("report"); sp.add_parser("status")
    s = sp.add_parser("suppress"); s.add_argument("valor"); s.add_argument("--dominio", action="store_true")
    r = ap.parse_args(); c = core.connect(str(DB)); cfg = json.load(open(HERE / "campaign_pilot.json")); cid = cfg["id"]
    if r.cmd == "init": core.load_campaign(c, cfg); print("campaña cargada en modo", cfg["estado"])
    elif r.cmd == "import":
        for p in json.load(open(r.archivo))["prospectos"]: print(p["nombre"], "->", *core.ingest(c, cid, p))
    elif r.cmd == "draft":
        for k in c.execute("SELECT id FROM contacts WHERE campaign_id=? AND estado='calificado'", (cid,)).fetchall(): m = core.draft_first(c, k["id"]); print(k["id"], m["estado"], m["razon"])
    elif r.cmd == "review":
        print("HASH DE REVISIÓN:", core.batch_hash(c, cid))
        for m in c.execute("SELECT m.*,k.email FROM messages m JOIN contacts k ON k.id=m.contact_id WHERE m.campaign_id=? AND m.paso=1", (cid,)): print(f"\n--- {m['estado']} → {m['email']}\nAsunto: {m['asunto']}\nFuente: {m['fuente']}\nPendiente: {m['razon']}\n{m['cuerpo']}")
    elif r.cmd == "approve": print(core.approve_batch(c, cid, r.hash), "contactos en cola (solo se envía con ALLOW_REAL_SEND=1 + proveedor real)")
    elif r.cmd == "pause": core.pause(c, cid); print("pausada")
    elif r.cmd == "suppress": core.suppress(c, r.valor, "dominio" if r.dominio else "email", "manual"); print("ok")
    elif r.cmd == "report": print(json.dumps(core.report(c, cid), ensure_ascii=False, indent=1))
    elif r.cmd == "status": print(dict(c.execute("SELECT estado,COUNT(*) FROM contacts GROUP BY estado").fetchall()), "| campaña:", c.execute("SELECT estado FROM campaigns").fetchone()[0])
main()
