import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { runTick } from "@/server/services/automations";
export const dynamic = "force-dynamic";
/** Cron externo (cada 5–15 min): curl -X POST -H "Authorization: Bearer $JOBS_TOKEN" /api/jobs/tick */
function authorized(req: Request) {
  const given = Buffer.from((req.headers.get("authorization") ?? "").replace(/^Bearer /, ""));
  return [env.jobsToken, process.env.CRON_SECRET ?? ""].some((t) => { const w = Buffer.from(t); return w.length > 0 && w.length === given.length && timingSafeEqual(given, w); });
}
export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  return NextResponse.json(await runTick());
}
/** Vercel Cron llama por GET con Authorization: Bearer $CRON_SECRET. */
export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  return NextResponse.json(await runTick());
}
