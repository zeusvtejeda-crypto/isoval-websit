import { eq, isNull, and } from "drizzle-orm";
import { db, schema as s } from "@/db/client";
import { EXERCISE_SEEDS } from "@/data/exercises";
import { animationSchema } from "@/domain/animation";
import { createUser } from "./services/auth";
import { createClient } from "./services/clients";
import { createRoutine, assignRoutine } from "./services/routines";
import { setSchedule } from "./services/attendance";
import type { Ctx } from "./ctx";

/** Idempotente: inserta o actualiza el contenido técnico, pero NO toca el estado de revisión. */
export async function seedExercises() {
  let n = 0;
  for (const e of EXERCISE_SEEDS) {
    animationSchema.parse(e.animation);
    const vals = { slug: e.slug, name: e.name, muscleGroup: e.muscleGroup, primaryMuscles: e.primaryMuscles, secondaryMuscles: e.secondaryMuscles, equipment: e.equipment, startPosition: e.startPosition, execution: e.execution, movementPath: e.movementPath, endPosition: e.endPosition, commonErrors: e.commonErrors, tips: e.tips, animation: e.animation };
    const [cur] = await db.select({ id: s.exercises.id }).from(s.exercises).where(and(isNull(s.exercises.gymId), eq(s.exercises.slug, e.slug)));
    if (cur) await db.update(s.exercises).set(vals).where(eq(s.exercises.id, cur.id));
    else await db.insert(s.exercises).values(vals);
    n++;
  }
  return n;
}

/** Datos de demostración (SOLO desarrollo). Credenciales de demo públicas en este repositorio, nunca para producción. */
export async function seedDemo() {
  const [g0] = await db.select().from(s.gyms).where(eq(s.gyms.slug, "demo"));
  if (g0) return "demo ya existe";
  const [g] = await db.insert(s.gyms).values({ name: "Gimnasio Demo", slug: "demo" }).returning();
  const userId = await createUser({ gymId: g!.id, email: "entrenador@demo.local", name: "Entrenador Demo", password: "demo-password-123", role: "owner" });
  const ctx: Ctx = { gymId: g!.id, userId, role: "owner" };
  const ex = Object.fromEntries((await db.select().from(s.exercises).where(isNull(s.exercises.gymId))).map((e) => [e.slug, e.id]));
  const routine = await createRoutine(ctx, {
    name: "Fuerza base 3 días", description: "Rutina de ejemplo",
    days: [
      { name: "Día A · Empuje", exercises: [
        { exerciseId: ex["press-banca-plano"], sets: 4, repsMin: 6, repsMax: 8, restSec: 120, tempo: "", notes: "Escápulas atrás y abajo" },
        { exerciseId: ex["press-militar-barra"], sets: 3, repsMin: 8, repsMax: 10, restSec: 90, tempo: "", notes: "" },
        { exerciseId: ex["flexion-de-brazos"], sets: 3, repsMin: 10, repsMax: 15, restSec: 60, tempo: "", notes: "" } ] },
      { name: "Día B · Piernas", exercises: [
        { exerciseId: ex["sentadilla-trasera"], sets: 4, repsMin: 5, repsMax: 8, restSec: 150, tempo: "", notes: "Profundidad paralela" },
        { exerciseId: ex["peso-muerto-convencional"], sets: 3, repsMin: 4, repsMax: 6, restSec: 180, tempo: "", notes: "" } ] },
      { name: "Día C · Tirón", exercises: [
        { exerciseId: ex["dominada-pronada"], sets: 4, repsMin: 5, repsMax: 8, restSec: 120, tempo: "", notes: "" },
        { exerciseId: ex["remo-barra-inclinado"], sets: 3, repsMin: 8, repsMax: 10, restSec: 90, tempo: "", notes: "" },
        { exerciseId: ex["curl-biceps-mancuernas"], sets: 3, repsMin: 10, repsMax: 12, restSec: 60, tempo: "", notes: "" } ] },
    ],
  });
  const { client, accessToken } = await createClient(ctx, { name: "Cliente Demo", experience: "intermediate", goals: "Hipertrofia", restrictions: "" });
  await setSchedule(ctx, client.id, [{ weekday: 1, startTime: "18:00", graceMinutes: 90 }, { weekday: 3, startTime: "18:00", graceMinutes: 90 }, { weekday: 5, startTime: "18:00", graceMinutes: 90 }]);
  const today = new Date().toISOString().slice(0, 10);
  await assignRoutine(ctx, { clientId: client.id, routineId: routine.id, startDate: today, weeks: 8, trainerNotes: "Bienvenido" });
  return `Demo listo. Entrenador: entrenador@demo.local / demo-password-123 · Enlace cliente: /c/${accessToken}`;
}
