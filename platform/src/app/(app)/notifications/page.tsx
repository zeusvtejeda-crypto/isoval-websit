import Link from "next/link";
import { requireUser } from "@/lib/session";
import { listNotifications } from "@/server/services/notifications";
import { markReadAction } from "@/app/actions";
export const metadata = { title: "Alertas" };
export default async function Page() {
  const ctx = await requireUser(); const rows = await listNotifications(ctx, { limit: 100 });
  return (<><div className="row between"><h1>Alertas y actividad</h1><form action={markReadAction.bind(null, undefined)}><button className="btn ghost sm">Marcar todo como leído</button></form></div>
    <p className="muted small">Push y correo se activan al configurar los servicios (ver docs/NOTIFICATIONS.md). Mientras tanto, todo se consulta aquí.</p>
    <section className="glass card" style={{ marginTop: "1rem" }}>{rows.length === 0 ? <p className="muted">Sin notificaciones.</p> :
      <ul className="feed">{rows.map((n) => (<li key={n.id} style={{ opacity: n.readAt ? .6 : 1 }}><span className={`sev ${n.severity}`} style={{ marginTop: 7 }} /><div style={{ flex: 1 }}><div><b>{n.title}</b>{!n.readAt && <span className="badge" style={{ marginLeft: ".5rem" }}>nueva</span>}</div><div className="small muted">{n.body && `${n.body} · `}{n.createdAt.toLocaleString("es-MX", { timeZone: "America/Mexico_City" })}</div></div>
        {n.clientId && <Link className="small" href={`/clients/${n.clientId}`}>Ver cliente</Link>}</li>))}</ul>}</section></>);
}
