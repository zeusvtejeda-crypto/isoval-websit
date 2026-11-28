import Link from "next/link";
import { requireUser } from "@/lib/session";
import { listTemplates } from "@/server/services/routines";
export const metadata = { title: "Rutinas" };
export default async function Page() {
  const ctx = await requireUser(); const rows = await listTemplates(ctx);
  return (<><div className="row between"><h1>Rutinas</h1><Link className="btn" href="/routines/new">+ Nueva rutina</Link></div>
    <div className="grid g2" style={{ marginTop: "1rem" }}>{rows.length === 0 && <p className="muted">Aún no hay plantillas.</p>}
      {rows.map((r) => <Link key={r.id} href={`/routines/${r.id}`} className="glass card ex-card"><h2>{r.name}</h2><p className="muted small">{r.description || "Sin descripción"}</p><span className="badge">{({ manual: "Manual", ai: "IA", rules: "Reglas locales" })[r.origin]}</span></Link>)}</div></>);
}
