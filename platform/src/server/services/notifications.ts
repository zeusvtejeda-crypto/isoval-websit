import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { db, schema as s } from "@/db/client";
import { parseSettings } from "@/domain/settings";
import { channels } from "../notify/channels";
import type { Ctx } from "../ctx";

export type EventType =
  | "workout_started" | "workout_finished" | "set_completed" | "attendance_missed"
  | "client_inactive" | "assignment_expiring" | "assignment_expired" | "week_completed" | "message_received" | "new_record";

const RULES: Record<EventType, { severity: "info" | "success" | "warning" | "critical"; title: (n: string) => string; body?: (p: Record<string, unknown>) => string }> = {
  workout_started: { severity: "info", title: (n) => `${n} comenzó su entrenamiento` },
  workout_finished: { severity: "success", title: (n) => `${n} terminó su entrenamiento`, body: (p) => `${p.sets ?? 0} series registradas` },
  set_completed: { severity: "info", title: (n) => `${n} completó una serie` },
  attendance_missed: { severity: "warning", title: (n) => `${n} no registró asistencia en su horario`, body: (p) => `Horario programado ${p.scheduled ?? ""}. Puedes corregirlo en Asistencias.` },
  client_inactive: { severity: "warning", title: (n) => `${n} lleva varios días sin entrenar`, body: (p) => `${p.days} días desde su último entrenamiento` },
  assignment_expiring: { severity: "warning", title: (n) => `La rutina de ${n} está por vencer`, body: (p) => `Vence el ${p.endDate}` },
  assignment_expired: { severity: "critical", title: (n) => `La rutina de ${n} venció`, body: (p) => `Venció el ${p.endDate}. Asigna una nueva.` },
  week_completed: { severity: "success", title: (n) => `${n} completó una semana de entrenamiento`, body: (p) => `${p.workouts} entrenamientos` },
  message_received: { severity: "info", title: (n) => `Mensaje nuevo de ${n}` },
  new_record: { severity: "success", title: (n) => `${n} logró una nueva marca`, body: (p) => `${p.exercise}: ${p.weight} kg × ${p.reps}` },
};

type EmitInput = { gymId: string; clientId: string; type: EventType; payload?: Record<string, unknown>; dedupeKey?: string; at?: Date };

/** Registra el evento (idempotente por dedupeKey) y genera la notificación del panel. */
export async function emit(i: EmitInput) {
  const ev = await db.insert(s.events).values({
    gymId: i.gymId, clientId: i.clientId, type: i.type, payload: i.payload ?? {},
    dedupeKey: i.dedupeKey ?? null, occurredAt: i.at ?? new Date(),
  }).onConflictDoNothing().returning({ id: s.events.id });
  if (!ev.length) return null; // duplicado: ya se notificó
  const [g] = await db.select({ settings: s.gyms.settings }).from(s.gyms).where(eq(s.gyms.id, i.gymId));
  if (i.type === "set_completed" && !parseSettings(g?.settings).notifyOnSet) return null;
  const [c] = await db.select({ name: s.clients.name }).from(s.clients).where(and(eq(s.clients.id, i.clientId), eq(s.clients.gymId, i.gymId)));
  if (!c) return null;
  const first = c.name.split(" ")[0] ?? c.name; // solo nombre de pila
  const rule = RULES[i.type];
  const [n] = await db.insert(s.notifications).values({
    gymId: i.gymId, clientId: i.clientId, kind: i.type, severity: rule.severity,
    title: rule.title(first), body: rule.body?.(i.payload ?? {}) ?? "", dedupeKey: i.dedupeKey ?? null,
  }).onConflictDoNothing().returning();
  if (n) {
    const active = channels.filter((c) => c.isConfigured());
    if (active.length && (rule.severity === "warning" || rule.severity === "critical")) {
      await db.insert(s.notificationDeliveries).values(active.map((c) => ({ notificationId: n.id, channel: c.name })));
    }
  }
  return n ?? null;
}

export async function listNotifications(ctx: Ctx, opts: { unreadOnly?: boolean; limit?: number } = {}) {
  const where = and(
    eq(s.notifications.gymId, ctx.gymId),
    or(isNull(s.notifications.userId), eq(s.notifications.userId, ctx.userId)),
    opts.unreadOnly ? isNull(s.notifications.readAt) : undefined,
  );
  return db.select().from(s.notifications).where(where).orderBy(desc(s.notifications.createdAt)).limit(opts.limit ?? 50);
}
export async function unreadCount(ctx: Ctx) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(s.notifications)
    .where(and(eq(s.notifications.gymId, ctx.gymId), isNull(s.notifications.readAt)));
  return r?.n ?? 0;
}
export async function markRead(ctx: Ctx, id?: string) {
  await db.update(s.notifications).set({ readAt: new Date() })
    .where(and(eq(s.notifications.gymId, ctx.gymId), isNull(s.notifications.readAt), id ? eq(s.notifications.id, id) : undefined));
}

/** Envía entregas pendientes de canales configurados. Con reintentos acotados. */
export async function dispatchDeliveries(limit = 50) {
  const rows = await db.select({ d: s.notificationDeliveries, n: s.notifications })
    .from(s.notificationDeliveries).innerJoin(s.notifications, eq(s.notifications.id, s.notificationDeliveries.notificationId))
    .where(eq(s.notificationDeliveries.status, "pending")).limit(limit);
  for (const { d, n } of rows) {
    const ch = channels.find((c) => c.name === d.channel);
    if (!ch || !ch.isConfigured()) { await db.update(s.notificationDeliveries).set({ status: "skipped", updatedAt: new Date() }).where(eq(s.notificationDeliveries.id, d.id)); continue; }
    try {
      await ch.send({ title: n.title, body: n.body, notificationId: n.id });
      await db.update(s.notificationDeliveries).set({ status: "sent", attempts: d.attempts + 1, updatedAt: new Date() }).where(eq(s.notificationDeliveries.id, d.id));
    } catch (e) {
      const attempts = d.attempts + 1;
      await db.update(s.notificationDeliveries).set({ status: attempts >= 3 ? "failed" : "pending", attempts, lastError: (e as Error).message.slice(0, 200), updatedAt: new Date() }).where(eq(s.notificationDeliveries.id, d.id));
    }
  }
}
