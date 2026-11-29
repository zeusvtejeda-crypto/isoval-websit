import { notFound } from "next/navigation";
import { and, desc, eq, isNull } from "drizzle-orm";
import { clientByToken } from "@/server/services/clients";
import { activeAssignment, getRoutine } from "@/server/services/routines";
import { gymTz, sessionState } from "@/server/services/workouts";
import { db, schema as s } from "@/db/client";
import { localDay } from "@/lib/dates";
import WorkoutPlayer, { type PEx } from "@/components/WorkoutPlayer";
import type { AnimationSpec } from "@/domain/animation";

export default async function Page({ params }: { params: Promise<{ token: string; dayId: string }> }) {
  const { token, dayId } = await params; const c = await clientByToken(token); if (!c) notFound();
  const a = await activeAssignment(c.gymId, c.id); if (!a) notFound();
  const r = await getRoutine({ gymId: c.gymId }, a.routineId); const day = r.days.find((d) => d.id === dayId); if (!day) notFound();
  const today = localDay(new Date(), await gymTz(c.gymId));
  const [open] = await db.select().from(s.workoutSessions).where(and(eq(s.workoutSessions.clientId, c.id), eq(s.workoutSessions.dayId, dayId), eq(s.workoutSessions.localDay, today), isNull(s.workoutSessions.finishedAt)));
  const st = open ? await sessionState({ id: c.id, gymId: c.gymId }, open.id) : null;
  const exs: PEx[] = [];
  for (const e of day.exercises) {
    const [last] = await db.select({ w: s.setLogs.weightKg, r: s.setLogs.reps }).from(s.setLogs).innerJoin(s.workoutSessions, eq(s.workoutSessions.id, s.setLogs.sessionId)).where(and(eq(s.workoutSessions.clientId, c.id), eq(s.setLogs.exerciseId, e.exerciseId))).orderBy(desc(s.setLogs.loggedAt)).limit(1);
    const x = e.exercise;
    exs.push({ id: e.id, sets: e.sets, repsMin: e.repsMin, repsMax: e.repsMax, restSec: e.restSec, notes: e.notes, tempo: e.tempo, last: last ? { weightKg: Number(last.w), reps: last.r } : null,
      exercise: { name: x.name, muscleGroup: x.muscleGroup, primaryMuscles: x.primaryMuscles, secondaryMuscles: x.secondaryMuscles, equipment: x.equipment, startPosition: x.startPosition, execution: x.execution, movementPath: x.movementPath, endPosition: x.endPosition, commonErrors: x.commonErrors, tips: x.tips, animation: (x.animation as AnimationSpec | null), images: x.images } });
  }
  return <WorkoutPlayer token={token} dayId={dayId} dayName={day.name} dayNote={day.note} exercises={exs}
    init={{ sessionId: open?.id ?? null, sets: (st?.sets ?? []).map((x) => ({ routineExerciseId: x.routineExerciseId, setNumber: x.setNumber, weightKg: Number(x.weightKg), reps: x.reps })), done: st?.done ?? [] }} />;
}
