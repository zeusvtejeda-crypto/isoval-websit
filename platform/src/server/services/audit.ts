import { db, schema as s } from "@/db/client";
import type { Ctx } from "../ctx";
/** Solo ids y acciones; nunca datos personales ni de salud. */
export async function audit(ctx: Pick<Ctx, "gymId" | "userId">, action: string, entity: string, entityId?: string) {
  await db.insert(s.auditLog).values({ gymId: ctx.gymId, actorId: ctx.userId, action, entity, entityId });
}
