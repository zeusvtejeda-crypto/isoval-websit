import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db/client";
import { AppError, notFound } from "@/lib/errors";
import { addDays } from "@/lib/dates";
import { audit } from "./audit";
import type { Ctx } from "../ctx";

export const routineInput = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().max(2000).default(""),
  origin: z.enum(["manual", "ai", "rules"]).default("manual"),
  days: z.array(z.object({
    name: z.string().trim().min(1).max(80),
    note: z.string().max(2000).default(""),
    exercises: z.array(z.object({
      exerciseId: z.string().uuid(),
      sets: z.number().int().min(1).max(12),
      repsMin: z.number().int().min(1).max(100),
      repsMax: z.number().int().min(1).max(100),
      restSec: z.number().int().min(0).max(600).default(90),
      tempo: z.string().max(20).default(""),
      notes: z.string().max(1000).default(""),
    }).refine((e) => e.repsMax >= e.repsMin, "repsMax debe ser >= repsMin")).min(1).max(20),
  })).min(1).max(7),
});
export type RoutineInput = z.infer<typeof routineInput>;

async function assertExercisesVisible(ctx: Ctx, ids: string[]) {
  const uniq = [...new Set(ids)];
  const rows = await db.select({ id: s.exercises.id }).from(s.exercises)
    .where(and(inArray(s.exercises.id, uniq), or(isNull(s.exercises.gymId), eq(s.exercises.gymId, ctx.gymId))));
  if (rows.length !== uniq.length) throw new AppError(400, "Hay ejercicios que no existen en la biblioteca");
}

async function insertDays(routineId: string, days: RoutineInput["days"]) {
  for (const [di, d] of days.entries()) {
    const [day] = await db.insert(s.routineDays).values({ routineId, position: di, name: d.name, note: d.note }).returning({ id: s.routineDays.id });
    await db.insert(s.routineExercises).values(d.exercises.map((e, ei) => ({ dayId: day!.id, position: ei, ...e })));
  }
}

export async function createRoutine(ctx: Ctx, raw: unknown, kind: "template" | "assigned" = "template") {
  const i = routineInput.parse(raw);
  await assertExercisesVisible(ctx, i.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)));
  const [r] = await db.insert(s.routines).values({ gymId: ctx.gymId, trainerId: ctx.userId, name: i.name, description: i.description, origin: i.origin, kind }).returning();
  await insertDays(r!.id, i.days);
  await audit(ctx, "routine.create", "routine", r!.id);
  return r!;
}

/** Edita una plantilla reemplazando su contenido. Las rutinas ya asignadas son copias y no cambian. */
export async function updateRoutine(ctx: Ctx, id: string, raw: unknown) {
  const i = routineInput.parse(raw);
  const r = await getRoutineRow(ctx, id);
  if (r.kind !== "template") throw new AppError(409, "Las rutinas asignadas no se editan; edita la plantilla y reasigna");
  await assertExercisesVisible(ctx, i.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)));
  await db.update(s.routines).set({ name: i.name, description: i.description }).where(eq(s.routines.id, id));
  await db.delete(s.routineDays).where(eq(s.routineDays.routineId, id));
  await insertDays(id, i.days);
  await audit(ctx, "routine.update", "routine", id);
}

async function getRoutineRow(ctx: Ctx, id: string) {
  const [r] = await db.select().from(s.routines).where(and(eq(s.routines.id, id), eq(s.routines.gymId, ctx.gymId)));
  if (!r) throw notFound("Rutina");
  return r;
}

/** Rutina completa con días y ejercicios (incluye la animación asociada al ejercicio). */
export async function getRoutine(ctx: Ctx | { gymId: string }, id: string) {
  const [r] = await db.select().from(s.routines).where(and(eq(s.routines.id, id), eq(s.routines.gymId, ctx.gymId)));
  if (!r) throw notFound("Rutina");
  const days = await db.select().from(s.routineDays).where(eq(s.routineDays.routineId, id)).orderBy(asc(s.routineDays.position));
  const items = days.length ? await db.select({ re: s.routineExercises, ex: s.exercises }).from(s.routineExercises)
    .innerJoin(s.exercises, eq(s.exercises.id, s.routineExercises.exerciseId))
    .where(inArray(s.routineExercises.dayId, days.map((d) => d.id))).orderBy(asc(s.routineExercises.position)) : [];
  return { ...r, days: days.map((d) => ({ ...d, exercises: items.filter((x) => x.re.dayId === d.id).map((x) => ({ ...x.re, exercise: x.ex })) })) };
}

export async function listTemplates(ctx: Ctx) {
  return db.select().from(s.routines).where(and(eq(s.routines.gymId, ctx.gymId), eq(s.routines.kind, "template"))).orderBy(desc(s.routines.createdAt));
}

/** Asigna: CLONA la plantilla (congelada) y crea la asignación con vigencia en semanas. */
export async function assignRoutine(ctx: Ctx, input: { clientId: string; routineId: string; startDate: string; weeks: number; trainerNotes?: string }) {
  if (!Number.isInteger(input.weeks) || input.weeks < 1 || input.weeks > 52) throw new AppError(400, "Las semanas deben estar entre 1 y 52");
  const [c] = await db.select({ id: s.clients.id }).from(s.clients).where(and(eq(s.clients.id, input.clientId), eq(s.clients.gymId, ctx.gymId)));
  if (!c) throw notFound("Cliente");
  const src = await getRoutine(ctx, input.routineId);
  const copy = await createRoutine(ctx, {
    name: src.name, description: src.description, origin: src.origin,
    days: src.days.map((d) => ({ name: d.name, note: d.note, exercises: d.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: e.sets, repsMin: e.repsMin, repsMax: e.repsMax, restSec: e.restSec, tempo: e.tempo, notes: e.notes })) })),
  }, "assigned");
  // Una sola asignación activa por cliente: la anterior se cancela (queda en el historial).
  await db.update(s.assignments).set({ status: "cancelled" }).where(and(eq(s.assignments.clientId, input.clientId), eq(s.assignments.status, "active")));
  const endDate = addDays(input.startDate, input.weeks * 7 - 1);
  const [a] = await db.insert(s.assignments).values({
    gymId: ctx.gymId, clientId: input.clientId, routineId: copy.id, sourceRoutineId: src.id, assignedBy: ctx.userId,
    startDate: input.startDate, weeks: input.weeks, endDate, trainerNotes: input.trainerNotes ?? "",
  }).returning();
  await audit(ctx, "routine.assign", "assignment", a!.id);
  return a!;
}
export async function setAssignmentNotes(ctx: Ctx, id: string, trainerNotes: string) {
  const [a] = await db.update(s.assignments).set({ trainerNotes }).where(and(eq(s.assignments.id, id), eq(s.assignments.gymId, ctx.gymId))).returning({ id: s.assignments.id });
  if (!a) throw notFound("Asignación");
}
export async function listAssignments(ctx: Ctx, clientId: string) {
  return db.select({ a: s.assignments, routineName: s.routines.name }).from(s.assignments)
    .innerJoin(s.routines, eq(s.routines.id, s.assignments.routineId))
    .where(and(eq(s.assignments.clientId, clientId), eq(s.assignments.gymId, ctx.gymId))).orderBy(desc(s.assignments.startDate));
}
export async function activeAssignment(gymId: string, clientId: string) {
  const [a] = await db.select().from(s.assignments).where(and(eq(s.assignments.gymId, gymId), eq(s.assignments.clientId, clientId), eq(s.assignments.status, "active"))).orderBy(desc(s.assignments.startDate)).limit(1);
  return a ?? null;
}
