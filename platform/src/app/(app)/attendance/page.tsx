import Link from "next/link";
import { requireUser } from "@/lib/session";
import { listAttendance } from "@/server/services/attendance";
import { addDays } from "@/lib/dates";
export const metadata = { title: "Asistencia" };
export default async function Page({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const ctx = await requireUser(); const sp = await searchParams; const n = Math.min(90, Math.max(1, Number(sp.days) || 14));
  const to = new Date().toISOString().slice(0, 10); const rows = await listAttendance(ctx, { from: addDays(to, -n), to });
  const L = { present: "Asistió", absent: "Faltó", excused: "Justificada" } as const; const S = { client: "Cliente", trainer: "Entrenador", workout: "Entrenamiento", auto: "Automática" } as const;
  return (<><h1>Asistencia</h1><p className="muted small">Las faltas automáticas solo se generan en horarios programados y puedes corregirlas desde el expediente del cliente.</p>
    <div className="seg" style={{ margin: ".8rem 0" }}>{[7, 14, 30, 90].map((d) => <Link key={d} href={`/attendance?days=${d}`}><button className={n === d ? "on" : ""}>{d} días</button></Link>)}</div>
    <section className="glass card table-wrap">{rows.length === 0 ? <p className="muted">Sin registros en el periodo.</p> :
      <table><thead><tr><th>Día</th><th>Cliente</th><th>Estado</th><th>Origen</th></tr></thead><tbody>{rows.map((r) => <tr key={r.a.id}><td>{r.a.day}</td><td><Link href={`/clients/${r.a.clientId}`}>{r.clientName}</Link></td><td><span className={`badge ${r.a.status === "present" ? "ok" : r.a.status === "absent" ? "bad" : "warn"}`}>{L[r.a.status]}</span></td><td className="muted">{S[r.a.source]}</td></tr>)}</tbody></table>}</section></>);
}
