import { and, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { db, schema as s } from "@/db/client";
import { addDays, diffDays, localDay, weekStart } from "@/lib/dates";
import { gymTz } from "./workouts";
import type { Ctx } from "../ctx";

export async function dashboard(ctx: Ctx, now = new Date()) {
  const tz = await gymTz(ctx.gymId);
  const today = localDay(now, tz);
  const one = async <T>(q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
  const [activeClients, workoutsToday, inProgress, unread, expiring] = await Promise.all([
    one(db.select({ n: sql<number>`count(*)::int` }).from(s.clients).where(and(eq(s.clients.gymId, ctx.gymId), eq(s.clients.status, "active")))),
    one(db.select({ n: sql<number>`count(*)::int` }).from(s.workoutSessions).where(and(eq(s.workoutSessions.gymId, ctx.gymId), eq(s.workoutSessions.localDay, today)))),
    one(db.select({ n: sql<number>`count(*)::int` }).from(s.workoutSessions).where(and(eq(s.workoutSessions.gymId, ctx.gymId), isNull(s.workoutSessions.finishedAt), gte(s.workoutSessions.startedAt, new Date(now.getTime() - 4 * 3600000))))),
    one(db.select({ n: sql<number>`count(*)::int` }).from(s.notifications).where(and(eq(s.notifications.gymId, ctx.gymId), isNull(s.notifications.readAt)))),
    one(db.select({ n: sql<number>`count(*)::int` }).from(s.assignments).where(and(eq(s.assignments.gymId, ctx.gymId), eq(s.assignments.status, "active"), lte(s.assignments.endDate, addDays(today, 7))))),
  ]);
  const live = await db.select({ id: s.workoutSessions.id, clientId: s.clients.id, name: s.clients.name, startedAt: s.workoutSessions.startedAt, day: s.routineDays.name, sets: sql<number>`(select count(*)::int from set_logs sl where sl.session_id = ${s.workoutSessions.id})` })
    .from(s.workoutSessions).innerJoin(s.clients, eq(s.clients.id, s.workoutSessions.clientId)).innerJoin(s.routineDays, eq(s.routineDays.id, s.workoutSessions.dayId))
    .where(and(eq(s.workoutSessions.gymId, ctx.gymId), isNull(s.workoutSessions.finishedAt), gte(s.workoutSessions.startedAt, new Date(now.getTime() - 4 * 3600000)))).orderBy(desc(s.workoutSessions.startedAt));
  const feed = await db.select().from(s.notifications).where(eq(s.notifications.gymId, ctx.gymId)).orderBy(desc(s.notifications.createdAt)).limit(12);
  return { today, activeClients, workoutsToday, inProgress, unread, expiring, live, feed };
}

/** Cumplimiento = entrenamientos terminados / esperados (días por semana × semanas transcurridas). */
export async function clientReport(ctx: Ctx, clientId: string, now = new Date()) {
  const tz = await gymTz(ctx.gymId);
  const today = localDay(now, tz);
  const [a] = await db.select().from(s.assignments).where(and(eq(s.assignments.gymId, ctx.gymId), eq(s.assignments.clientId, clientId))).orderBy(desc(s.assignments.startDate)).limit(1);
  const weeklyRows = await db.select({ day: s.workoutSessions.localDay }).from(s.workoutSessions)
    .where(and(eq(s.workoutSessions.gymId, ctx.gymId), eq(s.workoutSessions.clientId, clientId), sql`${s.workoutSessions.finishedAt} is not null`));
  const perWeek = new Map<string, number>();
  for (const r of weeklyRows) perWeek.set(weekStart(r.day), (perWeek.get(weekStart(r.day)) ?? 0) + 1);
  let expected = 0, completed = 0, daysPerWeek = 0, weeksLeft = 0;
  if (a) {
    const [d] = await db.select({ n: sql<number>`count(*)::int` }).from(s.routineDays).where(eq(s.routineDays.routineId, a.routineId));
    daysPerWeek = d?.n ?? 0;
    const elapsedDays = Math.max(0, Math.min(diffDays(a.startDate, today), diffDays(a.startDate, a.endDate)) + 1);
    expected = Math.floor(elapsedDays / 7) * daysPerWeek + Math.min(daysPerWeek, Math.ceil((elapsedDays % 7) * daysPerWeek / 7));
    completed = weeklyRows.filter((r) => r.day >= a.startDate && r.day <= a.endDate).length;
    weeksLeft = Math.max(0, Math.ceil((diffDays(today, a.endDate) + 1) / 7));
  }
  const att = await db.select({ status: s.attendance.status, n: sql<number>`count(*)::int` }).from(s.attendance).where(and(eq(s.attendance.gymId, ctx.gymId), eq(s.attendance.clientId, clientId))).groupBy(s.attendance.status);
  const m = await db.select().from(s.bodyMeasurements).where(and(eq(s.bodyMeasurements.gymId, ctx.gymId), eq(s.bodyMeasurements.clientId, clientId))).orderBy(s.bodyMeasurements.measuredOn);
  return {
    assignment: a ?? null, daysPerWeek, expected, completed, weeksLeft,
    compliancePct: expected > 0 ? Math.min(100, Math.round((completed / expected) * 100)) : null,
    weekly: [...perWeek.entries()].sort().map(([week, n]) => ({ week, workouts: n })),
    attendance: Object.fromEntries(att.map((r) => [r.status, r.n])) as Record<string, number>,
    measurements: m,
  };
}
