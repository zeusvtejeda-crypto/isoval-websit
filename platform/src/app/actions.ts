"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { ZodError } from "zod";
import { AppError } from "@/lib/errors";
import { COOKIE, clearSessionCookie, requireUser, setSessionCookie } from "@/lib/session";
import { changePassword, login, logout } from "@/server/services/auth";
import * as clients from "@/server/services/clients";
import * as routines from "@/server/services/routines";
import * as attendance from "@/server/services/attendance";
import * as notifs from "@/server/services/notifications";
import * as messages from "@/server/services/messages";
import * as ai from "@/server/services/ai";
import * as exs from "@/server/services/exercises";
import { gymSettingsSchema } from "@/domain/settings";
import { db, schema as s } from "@/db/client";
import { and, eq } from "drizzle-orm";

export type R<T = null> = { ok: true; data: T } | { ok: false; error: string };
async function run<T>(fn: () => Promise<T>): Promise<R<T>> {
  try { return { ok: true, data: await fn() }; }
  catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    if (e instanceof ZodError) return { ok: false, error: e.issues.map((i) => `${i.path.join(".") || "dato"}: ${i.message}`).join("; ").slice(0, 300) };
    console.error("action_error", (e as Error).message); // sin datos de clientes
    return { ok: false, error: "Ocurrió un error inesperado" };
  }
}
const num = (v: FormDataEntryValue | null) => (v === null || v === "" ? undefined : Number(v));
const str = (v: FormDataEntryValue | null) => (v == null ? "" : String(v));

export async function loginAction(_: unknown, f: FormData): Promise<{ error?: string }> {
  try {
    const r = await login(str(f.get("email")), str(f.get("password")));
    await setSessionCookie(r.token, r.expiresAt);
  } catch (e) { return { error: e instanceof AppError ? e.message : "No se pudo iniciar sesión" }; }
  redirect("/dashboard");
}
export async function logoutAction() {
  const t = (await cookies()).get(COOKIE)?.value; if (t) await logout(t);
  await clearSessionCookie(); redirect("/login");
}

export async function createClientAction(_: unknown, f: FormData): Promise<{ error?: string; link?: string; id?: string }> {
  const ctx = await requireUser();
  const r = await run(() => clients.createClient(ctx, {
    name: str(f.get("name")), email: str(f.get("email")), phone: str(f.get("phone")) || undefined, birthDate: str(f.get("birthDate")),
    sex: str(f.get("sex")) || undefined, heightCm: num(f.get("heightCm")), experience: str(f.get("experience")) || "beginner",
    goals: str(f.get("goals")), restrictions: str(f.get("restrictions")), notes: str(f.get("notes")),
  }));
  if (!r.ok) return { error: r.error };
  revalidatePath("/clients");
  return { id: r.data.client.id, link: `/c/${r.data.accessToken}` };
}
export async function updateClientAction(id: string, _: unknown, f: FormData): Promise<{ error?: string; saved?: boolean }> {
  const ctx = await requireUser();
  const r = await run(() => clients.updateClient(ctx, id, {
    name: str(f.get("name")), email: str(f.get("email")), phone: str(f.get("phone")) || undefined, birthDate: str(f.get("birthDate")),
    sex: str(f.get("sex")) || undefined, heightCm: num(f.get("heightCm")), experience: str(f.get("experience")) || "beginner",
    goals: str(f.get("goals")), restrictions: str(f.get("restrictions")), notes: str(f.get("notes")),
  }));
  revalidatePath(`/clients/${id}`);
  return r.ok ? { saved: true } : { error: r.error };
}
export async function rotateTokenAction(id: string): Promise<R<string>> {
  const ctx = await requireUser(); const r = await run(() => clients.rotateToken(ctx, id)); return r.ok ? { ok: true, data: `/c/${r.data}` } : r;
}
export async function setStatusAction(id: string, status: "active" | "paused" | "archived") {
  const ctx = await requireUser(); const r = await run(() => clients.setClientStatus(ctx, id, status)); revalidatePath(`/clients/${id}`); return r;
}
export async function setScheduleAction(id: string, slots: unknown) {
  const ctx = await requireUser(); const r = await run(() => attendance.setSchedule(ctx, id, slots)); revalidatePath(`/clients/${id}`); return r;
}
export async function setAttendanceAction(clientId: string, day: string, status: "present" | "absent" | "excused", note: string) {
  const ctx = await requireUser(); const r = await run(() => attendance.trainerSetAttendance(ctx, clientId, day, status, note));
  revalidatePath("/attendance"); revalidatePath(`/clients/${clientId}`); return r;
}
export async function addMeasurementAction(clientId: string, m: { measuredOn: string; weightKg?: number; bodyFatPct?: number; notes?: string }) {
  const ctx = await requireUser(); const r = await run(() => clients.addMeasurement(ctx, clientId, m)); revalidatePath(`/clients/${clientId}`); return r;
}
export async function assignAction(input: { clientId: string; routineId: string; startDate: string; weeks: number; trainerNotes?: string }) {
  const ctx = await requireUser(); const r = await run(() => routines.assignRoutine(ctx, input)); revalidatePath(`/clients/${input.clientId}`); return r;
}
export async function assignmentNotesAction(clientId: string, id: string, notes: string) {
  const ctx = await requireUser(); const r = await run(() => routines.setAssignmentNotes(ctx, id, notes)); revalidatePath(`/clients/${clientId}`); return r;
}
export async function saveRoutineAction(id: string | null, input: unknown): Promise<R<string>> {
  const ctx = await requireUser();
  const r = await run(async () => { if (id) { await routines.updateRoutine(ctx, id, input); return id; } return (await routines.createRoutine(ctx, input)).id; });
  revalidatePath("/routines"); return r;
}
export async function markReadAction(id?: string) { const ctx = await requireUser(); await notifs.markRead(ctx, id); revalidatePath("/notifications"); }
export async function sendMessageAction(clientId: string, body: string) {
  const ctx = await requireUser(); const r = await run(() => messages.trainerSend(ctx, clientId, body)); revalidatePath(`/clients/${clientId}`); return r;
}
export async function generateProposalAction(input: { prompt: string; clientId?: string }) {
  const ctx = await requireUser(); return run(() => ai.generateProposal(ctx, input));
}
export async function acceptProposalAction(id: string, edited?: unknown): Promise<R<string>> {
  const ctx = await requireUser(); const r = await run(async () => (await ai.acceptProposal(ctx, id, edited as never)).id); revalidatePath("/routines"); return r;
}
export async function discardProposalAction(id: string) { const ctx = await requireUser(); return run(() => ai.discardProposal(ctx, id)); }
export async function reviewExerciseAction(id: string, status: "draft" | "reviewed") {
  const ctx = await requireUser(); const r = await run(() => exs.setReview(ctx, id, status)); revalidatePath("/exercises"); return r;
}
export async function saveSettingsAction(_: unknown, f: FormData): Promise<{ error?: string; saved?: boolean }> {
  const ctx = await requireUser();
  if (ctx.role !== "owner") return { error: "Solo el propietario puede cambiar la configuración" };
  const p = gymSettingsSchema.safeParse({ inactivityDays: Number(f.get("inactivityDays")), expiringDays: Number(f.get("expiringDays")), defaultGraceMinutes: Number(f.get("defaultGraceMinutes")), notifyOnSet: f.get("notifyOnSet") === "on" });
  if (!p.success) return { error: "Valores fuera de rango" };
  await db.update(s.gyms).set({ settings: p.data }).where(and(eq(s.gyms.id, ctx.gymId)));
  revalidatePath("/settings"); return { saved: true };
}

export async function changePasswordAction(_: unknown, f: FormData): Promise<{ error?: string; saved?: boolean }> {
  const ctx = await requireUser();
  const next = str(f.get("next"));
  if (next !== str(f.get("confirm"))) return { error: "La confirmación no coincide" };
  const r = await run(() => changePassword(ctx, str(f.get("current")), next));
  if (!r.ok) return { error: r.error };
  await clearSessionCookie(); redirect("/login");
}
