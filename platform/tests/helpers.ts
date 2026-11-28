import { sql } from "drizzle-orm";
import { db, schema as s } from "@/db/client";
import { createUser } from "@/server/services/auth";
import { createClient } from "@/server/services/clients";
import { createRoutine } from "@/server/services/routines";
import { seedExercises } from "@/server/seed";
import type { Ctx } from "@/server/ctx";

export async function resetDb() {
  await db.execute(sql`truncate table gyms, exercises, audit_log restart identity cascade`);
  await seedExercises();
}
let n = 0;
export async function makeGym(name = "Gym") {
  n++;
  const [g] = await db.insert(s.gyms).values({ name: `${name} ${n}`, slug: `g${n}-${Date.now()}` }).returning();
  const userId = await createUser({ gymId: g!.id, email: `t${n}-${Date.now()}@test.local`, name: "Coach", password: "correct-horse-battery" , role: "owner" });
  const ctx: Ctx = { gymId: g!.id, userId, role: "owner" };
  return { gym: g!, ctx };
}
export async function exId(slug: string) {
  const [e] = await db.select().from(s.exercises).where(sql`${s.exercises.slug} = ${slug} and ${s.exercises.gymId} is null`);
  return e!.id;
}
export async function makeRoutine(ctx: Ctx, nDays = 2) {
  const days = [];
  for (let i = 0; i < nDays; i++) days.push({ name: `Día ${i + 1}`, exercises: [
    { exerciseId: await exId("sentadilla-trasera"), sets: 3, repsMin: 5, repsMax: 8, restSec: 90, tempo: "", notes: "" },
    { exerciseId: await exId("press-banca-plano"), sets: 3, repsMin: 8, repsMax: 10, restSec: 90, tempo: "", notes: "" } ] });
  return createRoutine(ctx, { name: "Rutina test", description: "", days });
}
export async function makeClient(ctx: Ctx, name = "Ana Pérez") {
  return createClient(ctx, { name, email: "ana.privada@example.com", phone: "5555551234", goals: "Fuerza", restrictions: "Dolor de rodilla" });
}
export const D = (iso: string) => new Date(iso);
