import Link from "next/link";
import { requireUser } from "@/lib/session";
import { listClients } from "@/server/services/clients";
export const metadata = { title: "Clientes" };
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const ctx = await requireUser(); const sp = await searchParams;
  const status = (["active", "paused", "archived"] as const).find((x) => x === sp.status) ?? "active";
  const rows = await listClients(ctx, sp.q?.slice(0, 80), status);
  return (<>
    <div className="row between"><h1>Clientes</h1><Link href="/clients/new" className="btn">+ Nuevo cliente</Link></div>
    <form className="row" style={{ margin: "1rem 0" }}>
      <input name="q" defaultValue={sp.q} placeholder="Buscar por nombre o correo" style={{ maxWidth: 340 }} aria-label="Buscar" />
      <select name="status" defaultValue={status} style={{ maxWidth: 160 }} aria-label="Estado"><option value="active">Activos</option><option value="paused">En pausa</option><option value="archived">Archivados</option></select>
      <button className="btn ghost">Filtrar</button>
    </form>
    <div className="glass card table-wrap">
      {rows.length === 0 ? <p className="muted">No hay clientes con este filtro.</p> :
        <table><thead><tr><th>Nombre</th><th>Nivel</th><th>Objetivo</th><th>Estado</th></tr></thead><tbody>
          {rows.map((c) => (<tr key={c.id}><td><Link href={`/clients/${c.id}`}><b>{c.name}</b></Link></td><td>{({ beginner: "Principiante", intermediate: "Intermedio", advanced: "Avanzado" })[c.experience]}</td><td className="muted">{c.goals.slice(0, 60) || "—"}</td><td><span className={`badge ${c.status === "active" ? "ok" : "warn"}`}>{({ active: "Activo", paused: "En pausa", archived: "Archivado" })[c.status]}</span></td></tr>))}
        </tbody></table>}
    </div></>);
}
