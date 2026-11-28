import { and, asc, eq, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db/client";
import { AppError } from "@/lib/errors";
import { emit } from "./notifications";
import { getClient } from "./clients";
import type { Ctx } from "../ctx";

const clean = (b: string) => { const t = b.trim(); if (!t || t.length > 2000) throw new AppError(400, "Mensaje vacío o demasiado largo"); return t; };

export async function trainerSend(ctx: Ctx, clientId: string, body: string) {
  await getClient(ctx, clientId);
  await db.insert(s.messages).values({ gymId: ctx.gymId, clientId, sender: "trainer", body: clean(body) });
}
export async function clientSend(c: { id: string; gymId: string }, body: string) {
  const [m] = await db.insert(s.messages).values({ gymId: c.gymId, clientId: c.id, sender: "client", body: clean(body) }).returning({ id: s.messages.id });
  await emit({ gymId: c.gymId, clientId: c.id, type: "message_received", dedupeKey: `msg:${m!.id}` });
}
export async function thread(gymId: string, clientId: string, readAs: "trainer" | "client") {
  const other = readAs === "trainer" ? "client" : "trainer";
  await db.update(s.messages).set({ readAt: new Date() }).where(and(eq(s.messages.clientId, clientId), eq(s.messages.gymId, gymId), eq(s.messages.sender, other), isNull(s.messages.readAt)));
  return db.select().from(s.messages).where(and(eq(s.messages.clientId, clientId), eq(s.messages.gymId, gymId))).orderBy(asc(s.messages.createdAt)).limit(200);
}
