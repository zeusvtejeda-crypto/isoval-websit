import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, gte, isNotNull } from "drizzle-orm";
import { clientByToken } from "@/server/services/clients";
import { activeAssignment, getRoutine } from "@/server/services/routines";
import { gymTz } from "@/server/services/workouts";
import { clientAttendance } from "@/server/services/attendance";
import { db, schema as s } from "@/db/client";
import { diffDays, localDay, weekStart } from "@/lib/dates";
import CheckIn from "@/components/CheckIn";

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params; const c = await clientByToken(token); if (!c) notFound();
  const tz = await gymTz(c.gymId); const today = localDay(new Date(), tz);
  const a = await activeAssignment(c.gymId, c.id);
  const routine = a ? await getRoutine({ gymId: c.gymId }, a.routineId) : null;
  const att = await clientAttendance(c.gymId, c.id, today, today);
  const wk = weekStart(today);
  const done = a ? await db.select({ dayId: s.workoutSessions.dayId, day: s.workoutSessions.localDay }).from(s.workoutSessions).where(and(eq(s.workoutSessions.assignmentId, a.id), gte(s.workoutSessions.localDay, wk), isNotNull(s.workoutSessions.finishedAt))) : [];
  const doneIds = new Set(done.map((d) => d.dayId));
  const expired = a && today > a.endDate; const notStarted = a && today < a.startDate;
  const weeksLeft = a ? Math.max(0, Math.ceil((diffDays(today, a.endDate) + 1) / 7)) : 0;
  const total = a ? a.weeks * 7 : 1; const elapsed = a ? Math.min(total, Math.max(0, diffDays(a.startDate, today) + 1)) : 0;
  return (<>
    <section className="hero photo"><div className="muted small">Hola,</div><h1>{c.name.split(" ")[0]}</h1>
      {a && routine ? <><div>{routine.name}</div><div className="bar" style={{ margin: ".8rem 0 .4rem", background: "rgba(255,255,255,.28)" }}><i style={{ width: `${(elapsed / total) * 100}%`, background: "#fff" }} /></div>
        <div className="small">{notStarted ? `Inicia el ${a.startDate}` : expired ? "Rutina vencida" : `${weeksLeft} ${weeksLeft === 1 ? "semana restante" : "semanas restantes"} · vence el ${a.endDate}`}</div></> : <div>Aún no tienes una rutina asignada.</div>}
    </section>
    <div style={{ margin: "1rem 0" }}><CheckIn token={token} done={att.some((x) => x.status === "present")} /></div>
    {a?.trainerNotes && <section className="glass card"><h3>Nota de tu entrenador</h3><p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{a.trainerNotes}</p></section>}
    {routine && !expired && !notStarted && <section style={{ marginTop: "1rem" }}><h2>Tus entrenamientos</h2>
      <div className="grid">{routine.days.map((d) => (<Link key={d.id} href={`/c/${token}/w/${d.id}`} className="glass card ex-card"><div className="row between"><div><h3>{d.name}</h3><div className="small muted">{d.exercises.length} ejercicios · {d.exercises.reduce((n, e) => n + e.sets, 0)} series</div></div>{doneIds.has(d.id) ? <span className="badge ok">Hecho esta semana</span> : <span className="btn sm">Comenzar</span>}</div></Link>))}</div></section>}
    {routine && notStarted && <section style={{ marginTop: "1rem" }}><h2>Vista previa de tu rutina</h2><p className="small muted">Podrás comenzar a registrar desde el {a!.startDate}.</p>
      <div className="grid">{routine.days.map((d) => (<details key={d.id} className="glass card ex"><summary>{d.name} <span className="muted small">· {d.exercises.length} ejercicios</span></summary><div style={{ marginTop: ".5rem" }}><Link className="btn ghost sm" href={`/c/${token}/w/${d.id}`}>Ver el día completo →</Link></div><ul style={{ margin: ".6rem 0 0", paddingLeft: "1.1rem" }}>{d.exercises.map((e) => <li key={e.id}>{e.exercise.name} — {e.sets}×{e.repsMin === e.repsMax ? e.repsMin : `${e.repsMin}-${e.repsMax}`}</li>)}</ul></details>))}</div></section>}
    {expired && <div className="notice" style={{ marginTop: "1rem" }}>Tu rutina terminó. Tu entrenador te asignará una nueva.</div>}
  </>);
}
