import { and, asc, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db/client";
import { AppError, notFound } from "@/lib/errors";
import { localDay, weekStart, addDays } from "@/lib/dates";
import { parseSettings } from "@/domain/settings";
import { activeAssignment } from "./routines";
import { markPresentByWorkout } from "./attendance";
import { emit } from "./notifications";

type ClientRef = { id: string; gymId: string };
export async function gymTz(gymId: string) {
  const [g] = await db.select({ tz: s.gyms.timezone }).from(s.gyms).where(eq(s.gyms.id, gymId));
  return g?.tz ?? "America/Mexico_City";
}

export async function startWorkout(c: ClientRef, dayId: string, now = new Date()) {
  const a = await activeAssignment(c.gymId, c.id);
  if (!a) throw new AppError(409, "No tienes una rutina activa");
  const tz = await gymTz(c.gymId);
  const today = localDay(now, tz);
  if (today < a.startDate) throw new AppError(409, `Tu rutina inicia el ${a.startDate}`);
  if (today > a.endDate) throw new AppError(409, "Tu rutina ya venció");
  const [day] = await db.select().from(s.routineDays).where(and(eq(s.routineDays.id, dayId), eq(s.routineDays.routineId, a.routineId)));
  if (!day) throw notFound("Día de rutina");
  const [open] = await db.select().from(s.workoutSessions).where(and(eq(s.workoutSessions.clientId, c.id), eq(s.workoutSessions.dayId, dayId), eq(s.workoutSessions.localDay, today), isNull(s.workoutSessions.finishedAt)));
  if (open) return open; // reanudar
  const [ws] = await db.insert(s.workoutSessions).values({ gymId: c.gymId, clientId: c.id, assignmentId: a.id, dayId, localDay: today, startedAt: now }).returning();
  await markPresentByWorkout(c.gymId, c.id, today);
  await emit({ gymId: c.gymId, clientId: c.id, type: "workout_started", dedupeKey: `ws:${ws!.id}`, at: now });
  return ws!;
}

async function ownSession(c: ClientRef, sessionId: string) {
  const [ws] = await db.select().from(s.workoutSessions).where(and(eq(s.workoutSessions.id, sessionId), eq(s.workoutSessions.clientId, c.id), eq(s.workoutSessions.gymId, c.gymId)));
  if (!ws) throw notFound("Entrenamiento");
  return ws;
}
async function ownExercise(ws: { dayId: string }, routineExerciseId: string) {
  const [re] = await db.select().from(s.routineExercises).where(and(eq(s.routineExercises.id, routineExerciseId), eq(s.routineExercises.dayId, ws.dayId)));
  if (!re) throw notFound("Ejercicio de la rutina");
  return re;
}

const setInput = z.object({ routineExerciseId: z.string().uuid(), setNumber: z.number().int().min(1).max(20), weightKg: z.number().min(0).max(1000), reps: z.number().int().min(0).max(200) });
const est1rm = (w: number, r: number) => w * (1 + r / 30); // Epley

/** Mejor 1RM estimado previo del cliente en un ejercicio, sin contar la serie que se está guardando. */
async function previousBest(c: ClientRef, exerciseId: string, sessionId: string, reId: string, setNumber: number) {
  const rows = await db.select({ w: s.setLogs.weightKg, r: s.setLogs.reps, sid: s.setLogs.sessionId, re: s.setLogs.routineExerciseId, n: s.setLogs.setNumber })
    .from(s.setLogs).innerJoin(s.workoutSessions, eq(s.workoutSessions.id, s.setLogs.sessionId))
    .where(and(eq(s.workoutSessions.clientId, c.id), eq(s.workoutSessions.gymId, c.gymId), eq(s.setLogs.exerciseId, exerciseId)));
  const prev = rows.filter((x) => !(x.sid === sessionId && x.re === reId && x.n === setNumber));
  return prev.length ? Math.max(...prev.map((x) => est1rm(Number(x.w), x.r))) : null;
}

export async function logSet(c: ClientRef, sessionId: string, raw: unknown) {
  const i = setInput.parse(raw);
  const ws = await ownSession(c, sessionId);
  if (ws.finishedAt) throw new AppError(409, "El entrenamiento ya terminó");
  const re = await ownExercise(ws, i.routineExerciseId);
  if (i.setNumber > re.sets + 4) throw new AppError(400, "Número de serie fuera de rango");
  const prev = await previousBest(c, re.exerciseId, sessionId, re.id, i.setNumber);
  await db.insert(s.setLogs).values({ gymId: c.gymId, sessionId, routineExerciseId: re.id, exerciseId: re.exerciseId, setNumber: i.setNumber, weightKg: String(i.weightKg), reps: i.reps })
    .onConflictDoUpdate({ target: [s.setLogs.sessionId, s.setLogs.routineExerciseId, s.setLogs.setNumber], set: { weightKg: String(i.weightKg), reps: i.reps, loggedAt: new Date() } });
  await emit({ gymId: c.gymId, clientId: c.id, type: "set_completed", dedupeKey: `set:${sessionId}:${re.id}:${i.setNumber}` });
  // Marca nueva: supera su mejor 1RM estimado anterior (la primera vez solo fija la base).
  const record = prev !== null && i.weightKg > 0 && i.reps > 0 && est1rm(i.weightKg, i.reps) > prev + 0.01;
  if (record) {
    const [ex] = await db.select({ name: s.exercises.name }).from(s.exercises).where(eq(s.exercises.id, re.exerciseId));
    await emit({ gymId: c.gymId, clientId: c.id, type: "new_record", payload: { exercise: ex?.name ?? "", weight: i.weightKg, reps: i.reps }, dedupeKey: `pr:${sessionId}:${re.id}:${i.setNumber}` });
  }
  return { record };
}
export async function deleteSet(c: ClientRef, sessionId: string, routineExerciseId: string, setNumber: number) {
  const ws = await ownSession(c, sessionId);
  if (ws.finishedAt) throw new AppError(409, "El entrenamiento ya terminó");
  await db.delete(s.setLogs).where(and(eq(s.setLogs.sessionId, sessionId), eq(s.setLogs.routineExerciseId, routineExerciseId), eq(s.setLogs.setNumber, setNumber)));
}
export async function setExerciseDone(c: ClientRef, sessionId: string, routineExerciseId: string, done: boolean) {
  const ws = await ownSession(c, sessionId);
  await ownExercise(ws, routineExerciseId);
  if (done) await db.insert(s.exerciseCompletions).values({ sessionId, routineExerciseId }).onConflictDoNothing();
  else await db.delete(s.exerciseCompletions).where(and(eq(s.exerciseCompletions.sessionId, sessionId), eq(s.exerciseCompletions.routineExerciseId, routineExerciseId)));
}

export async function finishWorkout(c: ClientRef, sessionId: string, clientNote = "", now = new Date()) {
  const ws = await ownSession(c, sessionId);
  if (ws.finishedAt) return ws;
  const [done] = await db.update(s.workoutSessions).set({ finishedAt: now, clientNote: clientNote.slice(0, 1000) }).where(eq(s.workoutSessions.id, sessionId)).returning();
  const [cnt] = await db.select({ n: sql<number>`count(*)::int` }).from(s.setLogs).where(eq(s.setLogs.sessionId, sessionId));
  await emit({ gymId: c.gymId, clientId: c.id, type: "workout_finished", payload: { sets: cnt?.n ?? 0 }, dedupeKey: `wf:${sessionId}`, at: now });
  // ¿Semana completa? = entrenamientos terminados en la semana (lun-dom) >= días de la rutina.
  const wk = weekStart(ws.localDay);
  const [days] = await db.select({ n: sql<number>`count(*)::int` }).from(s.routineDays).innerJoin(s.assignments, eq(s.assignments.routineId, s.routineDays.routineId)).where(eq(s.assignments.id, ws.assignmentId));
  const [fin] = await db.select({ n: sql<number>`count(distinct ${s.workoutSessions.dayId})::int` }).from(s.workoutSessions)
    .where(and(eq(s.workoutSessions.assignmentId, ws.assignmentId), gte(s.workoutSessions.localDay, wk), lte(s.workoutSessions.localDay, addDays(wk, 6)), sql`${s.workoutSessions.finishedAt} is not null`));
  if ((days?.n ?? 0) > 0 && (fin?.n ?? 0) >= (days?.n ?? 0)) {
    await emit({ gymId: c.gymId, clientId: c.id, type: "week_completed", payload: { workouts: fin!.n, week: wk }, dedupeKey: `week:${ws.assignmentId}:${wk}`, at: now });
  }
  return done!;
}

/** Estado de una sesión: series registradas y ejercicios completados (para reanudar la UI). */
export async function sessionState(c: ClientRef, sessionId: string) {
  const ws = await ownSession(c, sessionId);
  const sets = await db.select().from(s.setLogs).where(eq(s.setLogs.sessionId, sessionId)).orderBy(asc(s.setLogs.setNumber));
  const done = await db.select().from(s.exerciseCompletions).where(eq(s.exerciseCompletions.sessionId, sessionId));
  return { session: ws, sets, done: done.map((d) => d.routineExerciseId) };
}

export async function history(c: ClientRef, limit = 30) {
  const rows = await db.select({ ws: s.workoutSessions, dayName: s.routineDays.name, sets: sql<number>`(select count(*)::int from set_logs sl where sl.session_id = ${s.workoutSessions.id})`, volume: sql<number>`coalesce((select sum(weight_kg*reps) from set_logs sl where sl.session_id = ${s.workoutSessions.id}),0)::float` })
    .from(s.workoutSessions).innerJoin(s.routineDays, eq(s.routineDays.id, s.workoutSessions.dayId))
    .where(and(eq(s.workoutSessions.clientId, c.id), eq(s.workoutSessions.gymId, c.gymId))).orderBy(desc(s.workoutSessions.startedAt)).limit(limit);
  return rows;
}
/** Serie de progreso por ejercicio: mejor peso y 1RM estimado (Epley) por fecha. */
export async function exerciseProgress(c: ClientRef, exerciseId: string) {
  const rows = await db.select({ day: s.workoutSessions.localDay, w: s.setLogs.weightKg, r: s.setLogs.reps }).from(s.setLogs)
    .innerJoin(s.workoutSessions, eq(s.workoutSessions.id, s.setLogs.sessionId))
    .where(and(eq(s.workoutSessions.clientId, c.id), eq(s.workoutSessions.gymId, c.gymId), eq(s.setLogs.exerciseId, exerciseId))).orderBy(asc(s.workoutSessions.localDay));
  const byDay = new Map<string, { day: string; maxWeight: number; est1rm: number; volume: number }>();
  for (const x of rows) {
    const w = Number(x.w); const e = w * (1 + x.r / 30);
    const cur = byDay.get(x.day) ?? { day: x.day, maxWeight: 0, est1rm: 0, volume: 0 };
    cur.maxWeight = Math.max(cur.maxWeight, w); cur.est1rm = Math.max(cur.est1rm, Math.round(e * 10) / 10); cur.volume += w * x.r;
    byDay.set(x.day, cur);
  }
  return [...byDay.values()];
}
export { parseSettings };

/** Marcas personales por ejercicio: mejor peso (con sus reps), mejor 1RM estimado y fecha. */
export async function records(c: ClientRef) {
  const rows = await db.select({ ex: s.exercises.id, name: s.exercises.name, w: s.setLogs.weightKg, r: s.setLogs.reps, day: s.workoutSessions.localDay })
    .from(s.setLogs).innerJoin(s.workoutSessions, eq(s.workoutSessions.id, s.setLogs.sessionId)).innerJoin(s.exercises, eq(s.exercises.id, s.setLogs.exerciseId))
    .where(and(eq(s.workoutSessions.clientId, c.id), eq(s.workoutSessions.gymId, c.gymId)));
  const by = new Map<string, { exerciseId: string; name: string; bestWeight: number; bestWeightReps: number; best1rm: number; best1rmDay: string; sets: number }>();
  for (const x of rows) {
    const w = Number(x.w); if (w <= 0) continue;
    const cur = by.get(x.ex) ?? { exerciseId: x.ex, name: x.name, bestWeight: 0, bestWeightReps: 0, best1rm: 0, best1rmDay: x.day, sets: 0 };
    cur.sets++;
    if (w > cur.bestWeight || (w === cur.bestWeight && x.r > cur.bestWeightReps)) { cur.bestWeight = w; cur.bestWeightReps = x.r; }
    const e = Math.round(est1rm(w, x.r) * 10) / 10;
    if (e > cur.best1rm) { cur.best1rm = e; cur.best1rmDay = x.day; }
    by.set(x.ex, cur);
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
}
