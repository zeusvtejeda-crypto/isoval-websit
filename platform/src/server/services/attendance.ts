import { and, desc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db/client";
import { AppError, notFound } from "@/lib/errors";
import { localDay } from "@/lib/dates";
import { audit } from "./audit";
import { getClient } from "./clients";
import type { Ctx } from "../ctx";

const dayRe = /^\d{4}-\d{2}-\d{2}$/;

/** Upsert por (cliente, día). El registro manual del entrenador siempre gana sobre el automático. */
async function upsert(gymId: string, clientId: string, day: string, status: "present" | "absent" | "excused", source: "client" | "trainer" | "workout" | "auto", opts: { note?: string; scheduleId?: string; by?: string } = {}) {
  const [cur] = await db.select().from(s.attendance).where(and(eq(s.attendance.clientId, clientId), eq(s.attendance.day, day)));
  if (cur && source === "auto") return cur; // nunca pisar un registro existente
  if (cur?.source === "trainer" && source !== "trainer" && status !== "present") return cur;
  const vals = { status, source, note: opts.note ?? cur?.note ?? "", scheduleId: opts.scheduleId ?? cur?.scheduleId ?? null, updatedBy: opts.by ?? null };
  if (cur) { const [r] = await db.update(s.attendance).set(vals).where(eq(s.attendance.id, cur.id)).returning(); return r!; }
  const [r] = await db.insert(s.attendance).values({ gymId, clientId, day, ...vals }).returning();
  return r!;
}
export const markPresentByWorkout = (gymId: string, clientId: string, day: string) => upsert(gymId, clientId, day, "present", "workout");
export const insertAutoAbsence = (gymId: string, clientId: string, day: string, scheduleId: string) => upsert(gymId, clientId, day, "absent", "auto", { scheduleId });

export async function clientCheckIn(gymId: string, clientId: string, tz: string, now = new Date()) {
  return upsert(gymId, clientId, localDay(now, tz), "present", "client");
}
/** Corrección manual del entrenador (p. ej. cambiar una inasistencia automática a presente/justificada). */
export async function trainerSetAttendance(ctx: Ctx, clientId: string, day: string, status: "present" | "absent" | "excused", note = "") {
  if (!dayRe.test(day)) throw new AppError(400, "Fecha inválida");
  await getClient(ctx, clientId);
  const r = await upsert(ctx.gymId, clientId, day, status, "trainer", { note: note.slice(0, 500), by: ctx.userId });
  await audit(ctx, "attendance.set", "attendance", r.id);
  return r;
}
export async function listAttendance(ctx: Ctx, f: { clientId?: string; from: string; to: string }) {
  return db.select({ a: s.attendance, clientName: s.clients.name }).from(s.attendance)
    .innerJoin(s.clients, eq(s.clients.id, s.attendance.clientId))
    .where(and(eq(s.attendance.gymId, ctx.gymId), f.clientId ? eq(s.attendance.clientId, f.clientId) : undefined, gte(s.attendance.day, f.from), lte(s.attendance.day, f.to)))
    .orderBy(desc(s.attendance.day));
}
export async function clientAttendance(gymId: string, clientId: string, from: string, to: string) {
  return db.select().from(s.attendance).where(and(eq(s.attendance.gymId, gymId), eq(s.attendance.clientId, clientId), gte(s.attendance.day, from), lte(s.attendance.day, to))).orderBy(desc(s.attendance.day));
}

const slotSchema = z.object({ weekday: z.number().int().min(0).max(6), startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), graceMinutes: z.number().int().min(15).max(600).default(90) });
export async function setSchedule(ctx: Ctx, clientId: string, raw: unknown) {
  const slots = z.array(slotSchema).max(14).parse(raw);
  await getClient(ctx, clientId);
  await db.delete(s.attendanceSchedules).where(and(eq(s.attendanceSchedules.clientId, clientId), eq(s.attendanceSchedules.gymId, ctx.gymId)));
  if (slots.length) await db.insert(s.attendanceSchedules).values(slots.map((x) => ({ ...x, gymId: ctx.gymId, clientId }))).onConflictDoNothing();
  await audit(ctx, "schedule.set", "client", clientId);
}
export async function getSchedule(gymId: string, clientId: string) {
  return db.select().from(s.attendanceSchedules).where(and(eq(s.attendanceSchedules.gymId, gymId), eq(s.attendanceSchedules.clientId, clientId), eq(s.attendanceSchedules.active, true))).orderBy(s.attendanceSchedules.weekday, s.attendanceSchedules.startTime);
}
export { notFound };
