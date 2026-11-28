import { and, eq, isNull, or, ilike } from "drizzle-orm";
import { db, schema as s } from "@/db/client";
import { notFound } from "@/lib/errors";
import type { Ctx } from "../ctx";

const visible = (ctx: Ctx) => or(isNull(s.exercises.gymId), eq(s.exercises.gymId, ctx.gymId));

export async function listExercises(ctx: Ctx, f: { q?: string; group?: string } = {}) {
  return db.select().from(s.exercises).where(and(visible(ctx),
    f.group ? eq(s.exercises.muscleGroup, f.group) : undefined,
    f.q ? ilike(s.exercises.name, `%${f.q}%`) : undefined)).orderBy(s.exercises.muscleGroup, s.exercises.name);
}
export async function getExerciseBySlug(ctx: Ctx, slug: string) {
  const [e] = await db.select().from(s.exercises).where(and(visible(ctx), eq(s.exercises.slug, slug)));
  if (!e) throw notFound("Ejercicio");
  return e;
}
export async function setReview(ctx: Ctx, id: string, status: "draft" | "reviewed") {
  const [e] = await db.update(s.exercises).set({ reviewStatus: status, reviewedBy: status === "reviewed" ? ctx.userId : null })
    .where(and(eq(s.exercises.id, id), visible(ctx))).returning({ id: s.exercises.id });
  if (!e) throw notFound("Ejercicio");
}
