import { and, desc, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db/client";
import { newToken, sha256 } from "@/lib/crypto";
import { notFound } from "@/lib/errors";
import { audit } from "./audit";
import type { Ctx } from "../ctx";

export const clientInput = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200).optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional(),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  sex: z.enum(["f", "m", "x"]).optional(),
  heightCm: z.number().min(80).max(250).optional(),
  experience: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"),
  goals: z.string().max(2000).default(""),
  restrictions: z.string().max(2000).default(""),
  notes: z.string().max(4000).default(""),
});
export type ClientInput = z.infer<typeof clientInput>;

const toRow = (i: ClientInput) => ({
  name: i.name, email: i.email || null, phone: i.phone || null, birthDate: i.birthDate || null, sex: i.sex ?? null,
  heightCm: i.heightCm != null ? String(i.heightCm) : null, experience: i.experience, goals: i.goals, restrictions: i.restrictions, notes: i.notes,
});

/** Devuelve el token en claro UNA sola vez; en BD solo queda su hash. */
export async function createClient(ctx: Ctx, raw: unknown) {
  const i = clientInput.parse(raw);
  const token = newToken(24);
  const [c] = await db.insert(s.clients).values({ ...toRow(i), gymId: ctx.gymId, trainerId: ctx.userId, accessTokenHash: sha256(token) }).returning();
  await audit(ctx, "client.create", "client", c!.id);
  return { client: c!, accessToken: token };
}
export async function updateClient(ctx: Ctx, id: string, raw: unknown) {
  const i = clientInput.parse(raw);
  const [c] = await db.update(s.clients).set(toRow(i)).where(and(eq(s.clients.id, id), eq(s.clients.gymId, ctx.gymId))).returning();
  if (!c) throw notFound("Cliente");
  await audit(ctx, "client.update", "client", id);
  return c;
}
export async function setClientStatus(ctx: Ctx, id: string, status: "active" | "paused" | "archived") {
  const [c] = await db.update(s.clients).set({ status }).where(and(eq(s.clients.id, id), eq(s.clients.gymId, ctx.gymId))).returning({ id: s.clients.id });
  if (!c) throw notFound("Cliente");
  await audit(ctx, `client.${status}`, "client", id);
}
export async function rotateToken(ctx: Ctx, id: string) {
  const token = newToken(24);
  const [c] = await db.update(s.clients).set({ accessTokenHash: sha256(token) }).where(and(eq(s.clients.id, id), eq(s.clients.gymId, ctx.gymId))).returning({ id: s.clients.id });
  if (!c) throw notFound("Cliente");
  await audit(ctx, "client.rotate_token", "client", id);
  return token;
}
export async function getClient(ctx: Ctx, id: string) {
  const [c] = await db.select().from(s.clients).where(and(eq(s.clients.id, id), eq(s.clients.gymId, ctx.gymId)));
  if (!c) throw notFound("Cliente");
  return c;
}
export async function listClients(ctx: Ctx, q?: string, status?: "active" | "paused" | "archived") {
  return db.select().from(s.clients).where(and(
    eq(s.clients.gymId, ctx.gymId),
    status ? eq(s.clients.status, status) : undefined,
    q ? or(ilike(s.clients.name, `%${q}%`), ilike(s.clients.email, `%${q}%`)) : undefined,
  )).orderBy(s.clients.name);
}
/** Acceso del cliente por enlace privado. Devuelve null si el token no existe o el cliente está archivado. */
export async function clientByToken(token: string) {
  if (!token || token.length < 20 || token.length > 100) return null;
  const [c] = await db.select().from(s.clients).where(eq(s.clients.accessTokenHash, sha256(token)));
  return c && c.status !== "archived" ? c : null;
}

export async function addMeasurement(ctx: Ctx, clientId: string, m: { measuredOn: string; weightKg?: number; bodyFatPct?: number; notes?: string }) {
  await getClient(ctx, clientId);
  await db.insert(s.bodyMeasurements).values({
    gymId: ctx.gymId, clientId, measuredOn: m.measuredOn, weightKg: m.weightKg != null ? String(m.weightKg) : null,
    bodyFatPct: m.bodyFatPct != null ? String(m.bodyFatPct) : null, notes: m.notes ?? "",
  });
}
export async function listMeasurements(ctx: Ctx, clientId: string) {
  await getClient(ctx, clientId);
  return db.select().from(s.bodyMeasurements).where(and(eq(s.bodyMeasurements.clientId, clientId), eq(s.bodyMeasurements.gymId, ctx.gymId))).orderBy(desc(s.bodyMeasurements.measuredOn));
}
