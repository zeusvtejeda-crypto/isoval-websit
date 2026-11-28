import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { runTick } from "@/server/services/automations";
export const dynamic = "force-dynamic";
/** Cron externo (cada 5–15 min): curl -X POST -H "Authorization: Bearer $JOBS_TOKEN" /api/jobs/tick */
export async function POST(req: Request) {
  const given = Buffer.from((req.headers.get("authorization") ?? "").replace(/^Bearer /, ""));
  const want = Buffer.from(env.jobsToken);
  if (!want.length || given.length !== want.length || !timingSafeEqual(given, want)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  return NextResponse.json(await runTick());
}
