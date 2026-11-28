import { NextResponse } from "next/server";
import { getCtx } from "@/lib/session";
import { dashboard } from "@/server/services/reports";
export const dynamic = "force-dynamic";
export async function GET() {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  return NextResponse.json(await dashboard(ctx), { headers: { "Cache-Control": "no-store" } });
}
