import { notFound } from "next/navigation";
import { clientByToken } from "@/server/services/clients";
import { history } from "@/server/services/workouts";
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params; const c = await clientByToken(token); if (!c) notFound();
  const rows = await history({ id: c.id, gymId: c.gymId }, 40);
  return (<><h1>Historial</h1>{rows.length === 0 ? <p className="muted">Todavía no has entrenado.</p> :
    <div className="grid">{rows.map((h) => (<div key={h.ws.id} className="glass card"><div className="row between"><b>{h.dayName}</b><span className={`badge ${h.ws.finishedAt ? "ok" : "warn"}`}>{h.ws.finishedAt ? "Terminado" : "Incompleto"}</span></div><div className="small muted">{h.ws.localDay} · {h.sets} series · {Math.round(h.volume)} kg de volumen</div></div>))}</div>}</>);
}
