import { notFound } from "next/navigation";
import { eq, and } from "drizzle-orm";
import { clientByToken } from "@/server/services/clients";
import { exerciseProgress, records } from "@/server/services/workouts";
import { db, schema as s } from "@/db/client";
import Chart from "@/components/Chart";
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params; const c = await clientByToken(token); if (!c) notFound();
  const used = await db.selectDistinct({ id: s.exercises.id, name: s.exercises.name }).from(s.setLogs).innerJoin(s.exercises, eq(s.exercises.id, s.setLogs.exerciseId)).where(eq(s.setLogs.gymId, c.gymId)).innerJoin(s.workoutSessions, and(eq(s.workoutSessions.id, s.setLogs.sessionId), eq(s.workoutSessions.clientId, c.id)));
  const meas = await db.select().from(s.bodyMeasurements).where(and(eq(s.bodyMeasurements.clientId, c.id), eq(s.bodyMeasurements.gymId, c.gymId))).orderBy(s.bodyMeasurements.measuredOn);
  const series = await Promise.all(used.map(async (u) => ({ ...u, pts: await exerciseProgress({ id: c.id, gymId: c.gymId }, u.id) })));
  const recs = await records({ id: c.id, gymId: c.gymId });
  const w = meas.filter((m) => m.weightKg).map((m) => ({ x: m.measuredOn, y: Number(m.weightKg) }));
  return (<><h1>Progreso</h1>
    {recs.length > 0 && <section className="glass card"><h2>🏆 Mis marcas</h2><div className="table-wrap"><table><thead><tr><th>Ejercicio</th><th>Mejor peso</th><th>1RM est.</th></tr></thead><tbody>{recs.map((r) => <tr key={r.exerciseId}><td>{r.name}</td><td>{r.bestWeight} kg × {r.bestWeightReps}</td><td>{r.best1rm} kg</td></tr>)}</tbody></table></div></section>}
    {series.length === 0 && <p className="muted">Registra tus entrenamientos para ver tus gráficas.</p>}
    <div className="grid">{series.map((x) => <section key={x.id} className="glass card"><h3>{x.name}</h3><div className="small muted">1RM estimado (kg)</div><Chart label={`1RM estimado de ${x.name}`} unit=" kg" points={x.pts.map((p) => ({ x: p.day, y: p.est1rm }))} /></section>)}
      {w.length > 0 && <section className="glass card"><h3>Peso corporal</h3><Chart label="Peso corporal" unit=" kg" points={w} /></section>}</div></>);
}
