import { and, eq, isNull, or } from "drizzle-orm";
import { db, schema as s } from "@/db/client";
import { AppError, notFound } from "@/lib/errors";
import { anthropicProvider } from "../ai/anthropic";
import { openaiProvider } from "../ai/openai";
import { rulesProvider } from "../ai/rules";
import { proposalSchema, type AIProvider, type Proposal } from "../ai/types";
import { createRoutine } from "./routines";
import { getClient } from "./clients";
import { audit } from "./audit";
import type { Ctx } from "../ctx";

export function activeProvider(): AIProvider {
  if (process.env.AI_PROVIDER === "openai" && process.env.OPENAI_API_KEY) return openaiProvider();
  return process.env.AI_PROVIDER === "anthropic" && process.env.ANTHROPIC_API_KEY && process.env.AI_MODEL ? anthropicProvider() : rulesProvider;
}

/** Genera una PROPUESTA pendiente. Nunca crea ni asigna rutinas por sí sola. */
export async function generateProposal(ctx: Ctx, input: { prompt: string; clientId?: string }, provider = activeProvider()) {
  const prompt = input.prompt.trim();
  if (prompt.length < 10 || prompt.length > 2000) throw new AppError(400, "Describe la rutina (10–2000 caracteres)");
  const catalog = (await db.select().from(s.exercises).where(or(isNull(s.exercises.gymId), eq(s.exercises.gymId, ctx.gymId))))
    .map((e) => ({ slug: e.slug, name: e.name, muscleGroup: e.muscleGroup, primaryMuscles: e.primaryMuscles, equipment: e.equipment }));
  if (!catalog.length) throw new AppError(409, "La biblioteca de ejercicios está vacía");
  let client = null;
  if (input.clientId) { const c = await getClient(ctx, input.clientId); client = { experience: c.experience, goals: c.goals, restrictions: c.restrictions }; }
  let proposal: Proposal;
  try { proposal = await provider.generate({ prompt, catalog, client }); }
  catch (e) { throw new AppError(502, `No se pudo generar la propuesta: ${(e as Error).message.slice(0, 120)}`, "ai_failed"); }
  proposal = proposalSchema.parse(proposal);
  const known = new Set(catalog.map((c) => c.slug));
  const unknown = proposal.days.flatMap((d) => d.exercises.map((e) => e.slug)).filter((x) => !known.has(x));
  if (unknown.length) throw new AppError(502, "La propuesta incluyó ejercicios que no existen en la biblioteca; se descartó", "ai_invalid");
  const [row] = await db.insert(s.aiProposals).values({ gymId: ctx.gymId, trainerId: ctx.userId, clientId: input.clientId ?? null, prompt, provider: provider.id, proposal }).returning();
  await audit(ctx, "ai.propose", "ai_proposal", row!.id);
  return { id: row!.id, provider: provider.id, isModel: provider.isModel, proposal };
}

/** El entrenador acepta (con ediciones opcionales) => se crea una PLANTILLA. La asignación es un paso aparte y explícito. */
export async function acceptProposal(ctx: Ctx, id: string, edited?: Proposal) {
  const [row] = await db.select().from(s.aiProposals).where(and(eq(s.aiProposals.id, id), eq(s.aiProposals.gymId, ctx.gymId)));
  if (!row) throw notFound("Propuesta");
  if (row.status !== "pending") throw new AppError(409, "La propuesta ya fue resuelta");
  const p = proposalSchema.parse(edited ?? row.proposal);
  const exs = await db.select().from(s.exercises).where(or(isNull(s.exercises.gymId), eq(s.exercises.gymId, ctx.gymId)));
  const bySlug = new Map(exs.map((e) => [e.slug, e.id]));
  const routine = await createRoutine(ctx, {
    name: p.name, description: p.description, origin: row.provider === "rules" ? "rules" : "ai",
    days: p.days.map((d) => ({ name: d.name, exercises: d.exercises.map((e) => { const exerciseId = bySlug.get(e.slug); if (!exerciseId) throw new AppError(400, `Ejercicio desconocido: ${e.slug}`); return { exerciseId, sets: e.sets, repsMin: e.repsMin, repsMax: e.repsMax, restSec: e.restSec, tempo: "", notes: e.notes }; }) })),
  });
  await db.update(s.aiProposals).set({ status: "accepted", routineId: routine.id }).where(eq(s.aiProposals.id, id));
  return routine;
}
export async function discardProposal(ctx: Ctx, id: string) {
  const r = await db.update(s.aiProposals).set({ status: "discarded" }).where(and(eq(s.aiProposals.id, id), eq(s.aiProposals.gymId, ctx.gymId), eq(s.aiProposals.status, "pending"))).returning({ id: s.aiProposals.id });
  if (!r.length) throw notFound("Propuesta pendiente");
}
