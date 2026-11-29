import { notFound } from "next/navigation";
import Link from "next/link";
import { requireUser } from "@/lib/session";
import { getClient, listMeasurements } from "@/server/services/clients";
import { listAssignments, listTemplates, getRoutine } from "@/server/services/routines";
import { clientAttendance, getSchedule } from "@/server/services/attendance";
import { clientReport } from "@/server/services/reports";
import { thread } from "@/server/services/messages";
import { history, records } from "@/server/services/workouts";
import { AppError } from "@/lib/errors";
import ClientForm from "@/components/ClientForm";
import { updateClientAction } from "@/app/actions";
import { AccessLink, AssignForm, AssignmentNotes, AttendanceFix, MeasurementForm, MessageBox, ScheduleEditor } from "@/components/ClientTools";
import { addDays } from "@/lib/dates";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const ctx = await requireUser();
  let c; try { c = await getClient(ctx, id); } catch (e) { if (e instanceof AppError) notFound(); throw e; }
  const to = new Date().toISOString().slice(0, 10);
  const recs = await records({ id, gymId: ctx.gymId });
  const [report, assigns, templates, sched, att, meas, msgs, hist] = await Promise.all([
    clientReport(ctx, id), listAssignments(ctx, id), listTemplates(ctx), getSchedule(ctx.gymId, id), clientAttendance(ctx.gymId, id, addDays(to, -60), to), listMeasurements(ctx, id), thread(ctx.gymId, id, "trainer"), history({ id, gymId: ctx.gymId }, 10),
  ]);
  const active = assigns.find((a) => a.a.status === "active");
  const routine = active ? await getRoutine(ctx, active.a.routineId) : null;
  return (<>
    <div className="row between"><div><h1>{c.name}</h1><span className="muted">{c.goals.slice(0, 90)}</span></div><Link href="/clients" className="btn ghost sm">← Clientes</Link></div>
    <div className="grid g3" style={{ margin: "1rem 0" }}>
      <div className="glass stat"><b>{report.compliancePct ?? "—"}{report.compliancePct != null && "%"}</b><span>Cumplimiento ({report.completed}/{report.expected})</span></div>
      <div className="glass stat"><b>{active ? report.weeksLeft : "—"}</b><span>Semanas restantes</span></div>
      <div className="glass stat"><b>{report.attendance.present ?? 0}</b><span>Asistencias · {report.attendance.absent ?? 0} faltas</span></div>
    </div>
    <div className="grid g2">
      <section className="glass card"><h2>Rutina actual</h2>
        {active && routine ? (<><p><b>{routine.name}</b> · {active.a.startDate} → {active.a.endDate} ({active.a.weeks} sem.)</p>
          {routine.days.map((d) => <details className="ex" key={d.id}><summary>{d.name} <span className="muted small">({d.exercises.length} ejercicios)</span></summary><ul>{d.exercises.map((e) => <li key={e.id}>{e.exercise.name} — {e.sets}×{e.repsMin}-{e.repsMax}, {e.restSec}s</li>)}</ul></details>)}
          <AssignmentNotes clientId={id} id={active.a.id} initial={active.a.trainerNotes} /></>) : <p className="muted">Sin rutina activa.</p>}
        <h3 style={{ marginTop: "1.2rem" }}>Asignar nueva rutina</h3><AssignForm clientId={id} templates={templates.map((t) => ({ id: t.id, name: t.name }))} />
      </section>
      <section className="glass card"><h2>Datos y expediente</h2><ClientForm action={updateClientAction.bind(null, id)} initial={c} submitLabel="Guardar cambios" plain /></section>
    </div>
    <div className="grid g2" style={{ marginTop: "1rem" }}>
      <section className="glass card"><h2>Horario y asistencia</h2><ScheduleEditor clientId={id} initial={sched} /><div style={{ marginTop: "1.2rem" }}><AttendanceFix clientId={id} rows={att.map((a) => ({ day: a.day, status: a.status, source: a.source, note: a.note }))} /></div></section>
      <section className="glass card"><h2>Mensajes</h2><MessageBox clientId={id} thread={msgs} /></section>
    </div>
    <div className="grid g2" style={{ marginTop: "1rem" }}>
      <section className="glass card"><h2>Historial de entrenamientos</h2>
        {hist.length === 0 ? <p className="muted">Aún no entrena.</p> : <div className="table-wrap"><table><thead><tr><th>Fecha</th><th>Día</th><th>Series</th><th>Volumen</th><th></th></tr></thead><tbody>{hist.map((h) => <tr key={h.ws.id}><td>{h.ws.localDay}</td><td>{h.dayName}</td><td>{h.sets}</td><td>{Math.round(h.volume)} kg</td><td>{h.ws.finishedAt ? <span className="badge ok">Terminado</span> : <span className="badge warn">En curso</span>}</td></tr>)}</tbody></table></div>}
        <h3 style={{ marginTop: "1rem" }}>🏆 Marcas por ejercicio</h3>{recs.length === 0 ? <p className="muted small">Aún sin cargas registradas.</p> : <div className="table-wrap"><table><thead><tr><th>Ejercicio</th><th>Mejor peso</th><th>1RM est.</th></tr></thead><tbody>{recs.map((r) => <tr key={r.exerciseId}><td>{r.name}</td><td>{r.bestWeight} kg × {r.bestWeightReps}</td><td>{r.best1rm} kg</td></tr>)}</tbody></table></div>}
        <h3 style={{ marginTop: "1rem" }}>Historial de rutinas</h3>
        <ul>{assigns.map((a) => <li key={a.a.id}>{a.routineName} · {a.a.startDate} → {a.a.endDate} <span className="badge">{({ active: "activa", expired: "vencida", cancelled: "reemplazada" })[a.a.status]}</span></li>)}</ul>
      </section>
      <section className="glass card"><h2>Medidas corporales</h2><MeasurementForm clientId={id} />
        {meas.length > 0 && <table style={{ marginTop: ".6rem" }}><tbody>{meas.slice(0, 8).map((m) => <tr key={m.id}><td>{m.measuredOn}</td><td>{m.weightKg ?? "—"} kg</td><td>{m.bodyFatPct ?? "—"} %</td></tr>)}</tbody></table>}
        <h2 style={{ marginTop: "1.4rem" }}>Acceso del cliente</h2><AccessLink clientId={id} status={c.status} /></section>
    </div></>);
}
