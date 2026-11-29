import { NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { AppError } from "@/lib/errors";
import { clientByToken } from "@/server/services/clients";
import * as w from "@/server/services/workouts";
import * as att from "@/server/services/attendance";
import * as msgs from "@/server/services/messages";
export const dynamic = "force-dynamic";

const hits = new Map<string, { n: number; t: number }>();
function limited(key: string) { const now = Date.now(); const h = hits.get(key); if (!h || now - h.t > 60000) { hits.set(key, { n: 1, t: now }); return false; } h.n++; return h.n > 120; }

export async function POST(req: Request, ctx: { params: Promise<{ token: string; action: string }> }) {
  const { token, action } = await ctx.params;
  if (limited(token.slice(0, 12))) return NextResponse.json({ error: "Demasiadas solicitudes" }, { status: 429 });
  const c = await clientByToken(token);
  if (!c) return NextResponse.json({ error: "Enlace inválido" }, { status: 404 });
  if (c.status === "paused") return NextResponse.json({ error: "Tu cuenta está en pausa. Contacta a tu entrenador." }, { status: 403 });
  const ref = { id: c.id, gymId: c.gymId };
  let body: Record<string, unknown> = {};
  try { body = (await req.json()) as Record<string, unknown>; } catch { /* sin cuerpo */ }
  const uuid = z.string().uuid();
  try {
    switch (action) {
      case "start": return NextResponse.json({ session: await w.startWorkout(ref, uuid.parse(body.dayId)) });
      case "set": return NextResponse.json({ ok: true, ...(await w.logSet(ref, uuid.parse(body.sessionId), body)) });
      case "delset": await w.deleteSet(ref, uuid.parse(body.sessionId), uuid.parse(body.routineExerciseId), z.number().int().parse(body.setNumber)); return NextResponse.json({ ok: true });
      case "done": await w.setExerciseDone(ref, uuid.parse(body.sessionId), uuid.parse(body.routineExerciseId), z.boolean().parse(body.done)); return NextResponse.json({ ok: true });
      case "finish": await w.finishWorkout(ref, uuid.parse(body.sessionId), typeof body.note === "string" ? body.note : ""); return NextResponse.json({ ok: true });
      case "checkin": await att.clientCheckIn(c.gymId, c.id, await w.gymTz(c.gymId)); return NextResponse.json({ ok: true });
      case "message": await msgs.clientSend(ref, String(body.body ?? "")); return NextResponse.json({ ok: true });
      default: return NextResponse.json({ error: "Acción desconocida" }, { status: 404 });
    }
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof ZodError) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    console.error("client_api_error", action, (e as Error).message);
    return NextResponse.json({ error: "Error inesperado" }, { status: 500 });
  }
}
