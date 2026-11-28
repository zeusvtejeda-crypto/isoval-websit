import { and, eq, gt, sql } from "drizzle-orm";
import { db, schema as s } from "@/db/client";
import { hashPassword, newToken, sha256, verifyPassword } from "@/lib/crypto";
import { AppError, unauthorized } from "@/lib/errors";
import type { Ctx } from "../ctx";

const SESSION_DAYS = 14;
const MAX_FAILS = 5;
const LOCK_MIN = 15;

export async function createUser(input: { gymId: string; email: string; name: string; password: string; role?: "owner" | "trainer" }) {
  if (input.password.length < 10) throw new AppError(400, "La contraseña debe tener al menos 10 caracteres");
  const [u] = await db.insert(s.users).values({
    gymId: input.gymId, email: input.email.trim(), name: input.name, role: input.role ?? "trainer",
    passwordHash: await hashPassword(input.password),
  }).returning({ id: s.users.id });
  return u!.id;
}

/** Mensaje genérico siempre: no revela si el correo existe. */
export async function login(email: string, password: string) {
  const bad = new AppError(401, "Credenciales inválidas", "bad_credentials");
  const [u] = await db.select().from(s.users).where(and(sql`lower(${s.users.email}) = lower(${email.trim()})`, eq(s.users.active, true))).limit(1);
  if (!u) { await hashPassword(password); throw bad; } // iguala tiempos
  if (u.lockedUntil && u.lockedUntil > new Date()) throw new AppError(429, "Cuenta bloqueada temporalmente. Intenta más tarde.", "locked");
  if (!(await verifyPassword(password, u.passwordHash))) {
    const fails = u.failedLogins + 1;
    await db.update(s.users).set(fails >= MAX_FAILS
      ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MIN * 60000) }
      : { failedLogins: fails }).where(eq(s.users.id, u.id));
    throw bad;
  }
  await db.update(s.users).set({ failedLogins: 0, lockedUntil: null }).where(eq(s.users.id, u.id));
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000);
  await db.insert(s.sessions).values({ tokenHash: sha256(token), userId: u.id, expiresAt });
  return { token, expiresAt, user: { id: u.id, name: u.name, role: u.role } };
}

export async function ctxFromToken(token: string | undefined): Promise<(Ctx & { name: string }) | null> {
  if (!token) return null;
  const [r] = await db.select({ id: s.users.id, gymId: s.users.gymId, role: s.users.role, name: s.users.name })
    .from(s.sessions).innerJoin(s.users, eq(s.users.id, s.sessions.userId))
    .where(and(eq(s.sessions.tokenHash, sha256(token)), gt(s.sessions.expiresAt, new Date()), eq(s.users.active, true))).limit(1);
  return r ? { userId: r.id, gymId: r.gymId, role: r.role, name: r.name } : null;
}
export async function requireCtx(token: string | undefined) {
  const c = await ctxFromToken(token);
  if (!c) throw unauthorized();
  return c;
}
export async function logout(token: string) {
  await db.delete(s.sessions).where(eq(s.sessions.tokenHash, sha256(token)));
}

export async function changePassword(ctx: Ctx, current: string, next: string) {
  if (next.length < 12) throw new AppError(400, "La nueva contraseña debe tener al menos 12 caracteres");
  const [u] = await db.select().from(s.users).where(eq(s.users.id, ctx.userId));
  if (!u || !(await verifyPassword(current, u.passwordHash))) throw new AppError(400, "La contraseña actual no es correcta");
  await db.update(s.users).set({ passwordHash: await hashPassword(next) }).where(eq(s.users.id, ctx.userId));
  await db.delete(s.sessions).where(eq(s.sessions.userId, ctx.userId)); // cierra todas las sesiones
}
