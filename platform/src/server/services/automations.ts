import { and, eq, sql } from "drizzle-orm";
import { db, schema as s } from "@/db/client";
import { addDays, diffDays, hhmmToMin, localParts, weekdayOf } from "@/lib/dates";
import { parseSettings } from "@/domain/settings";
import { insertAutoAbsence } from "./attendance";
import { dispatchDeliveries, emit } from "./notifications";

export type TickSummary = { expired: number; expiring: number; absences: number; inactive: number };

/**
 * Motor de reglas. Idempotente: cada notificación lleva dedupeKey, así que ejecutarlo
 * muchas veces (cron cada 5–15 min) no duplica nada.
 */
export async function runTick(now = new Date(), onlyGymId?: string): Promise<TickSummary> {
  const sum: TickSummary = { expired: 0, expiring: 0, absences: 0, inactive: 0 };
  const gyms = onlyGymId ? await db.select().from(s.gyms).where(eq(s.gyms.id, onlyGymId)) : await db.select().from(s.gyms);
  for (const g of gyms) {
    const cfg = parseSettings(g.settings);
    const lp = localParts(now, g.timezone);
    const today = lp.day;

    // 1) Rutinas vencidas / por vencer
    const active = await db.select({ a: s.assignments, c: s.clients }).from(s.assignments)
      .innerJoin(s.clients, eq(s.clients.id, s.assignments.clientId))
      .where(and(eq(s.assignments.gymId, g.id), eq(s.assignments.status, "active"), eq(s.clients.status, "active")));
    for (const { a } of active) {
      if (a.endDate < today) {
        await db.update(s.assignments).set({ status: "expired" }).where(eq(s.assignments.id, a.id));
        if (await emit({ gymId: g.id, clientId: a.clientId, type: "assignment_expired", payload: { endDate: a.endDate }, dedupeKey: `exp:${a.id}` })) sum.expired++;
      } else if (diffDays(today, a.endDate) <= cfg.expiringDays) {
        if (await emit({ gymId: g.id, clientId: a.clientId, type: "assignment_expiring", payload: { endDate: a.endDate }, dedupeKey: `expiring:${a.id}` })) sum.expiring++;
      }
    }

    // 2) Inasistencias: SOLO con horario programado, pasada su tolerancia y sin ninguna actividad/registro ese día.
    const slots = await db.select({ sc: s.attendanceSchedules }).from(s.attendanceSchedules)
      .innerJoin(s.clients, eq(s.clients.id, s.attendanceSchedules.clientId))
      .where(and(eq(s.attendanceSchedules.gymId, g.id), eq(s.attendanceSchedules.active, true), eq(s.clients.status, "active")));
    for (const back of [0, 1, 2]) { // tolera ticks caídos hasta 2 días
      const day = addDays(today, -back);
      const wd = weekdayOf(day);
      for (const { sc } of slots.filter((x) => x.sc.weekday === wd)) {
        const due = hhmmToMin(sc.startTime) + sc.graceMinutes;
        if (back * 1440 + lp.minutes < due) continue; // aún dentro de la tolerancia
        const [att] = await db.select({ id: s.attendance.id }).from(s.attendance).where(and(eq(s.attendance.clientId, sc.clientId), eq(s.attendance.day, day)));
        const [ws] = await db.select({ id: s.workoutSessions.id }).from(s.workoutSessions).where(and(eq(s.workoutSessions.clientId, sc.clientId), eq(s.workoutSessions.localDay, day)));
        if (att || ws) continue;
        await insertAutoAbsence(g.id, sc.clientId, day, sc.id);
        if (await emit({ gymId: g.id, clientId: sc.clientId, type: "attendance_missed", payload: { scheduled: `${day} ${sc.startTime.slice(0, 5)}` }, dedupeKey: `miss:${sc.clientId}:${day}` })) sum.absences++;
      }
    }

    // 3) Inactividad: días sin entrenar con rutina activa ya iniciada.
    for (const { a } of active) {
      if (a.endDate < today || a.startDate > today) continue;
      const [last] = await db.select({ d: sql<string | null>`max(${s.workoutSessions.localDay})` }).from(s.workoutSessions).where(eq(s.workoutSessions.clientId, a.clientId));
      const ref = last?.d && last.d > a.startDate ? last.d : a.startDate;
      const days = diffDays(ref, today);
      if (days >= cfg.inactivityDays) {
        if (await emit({ gymId: g.id, clientId: a.clientId, type: "client_inactive", payload: { days }, dedupeKey: `inactive:${a.clientId}:${ref}` })) sum.inactive++;
      }
    }
  }
  await dispatchDeliveries();
  return sum;
}
