// Importador genérico y idempotente de rutinas/clientes. Lee IMPORT_DATA (JSON) del entorno: los datos de
// clientes NUNCA van en el repositorio. No imprime nombres ni enlaces. No sobrescribe nada existente.
export {};
const raw = process.env.IMPORT_DATA;
if (!raw) { console.log("[import] sin IMPORT_DATA: omitido"); process.exit(0); }
type D = { owner: { email: string; name: string }; map: Record<string, string>; exercises: { name: string; group: string; equipment: string }[];
  routines: { name: string; replace?: boolean; days: { name: string; note?: string; items: { ex: string; sets: number; min: number; max: number; rest?: number; notes?: string }[] }[] }[];
  clients: { name: string; goals: string; notes: string; routine: string; weeks: number; start: string; reassign?: boolean }[] };
const d = JSON.parse(raw) as D;
const { and, eq, isNull, or, sql } = await import("drizzle-orm");
const { db, pool, schema: s } = await import("../src/db/client");
const { createRoutine, assignRoutine, updateRoutine } = await import("../src/server/services/routines");
const { createClient } = await import("../src/server/services/clients");

const [u] = await db.select().from(s.users).where(sql`lower(${s.users.email}) = lower(${d.owner.email})`);
if (!u) { console.log("[import] propietario no encontrado: omitido"); await pool.end(); process.exit(0); }
await db.update(s.users).set({ name: d.owner.name }).where(eq(s.users.id, u.id));
const ctx = { gymId: u.gymId, userId: u.id, role: "owner" as const };
const slugify = (n: string) => n.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const ids = new Map<string, string>(); let newEx = 0;
for (const [name, slug] of Object.entries(d.map)) { const [e] = await db.select({ id: s.exercises.id }).from(s.exercises).where(and(isNull(s.exercises.gymId), eq(s.exercises.slug, slug))); if (e) ids.set(name, e.id); }
for (const e of d.exercises) {
  if (ids.has(e.name)) continue;
  const slug = slugify(e.name);
  const [cur] = await db.select({ id: s.exercises.id }).from(s.exercises).where(and(eq(s.exercises.gymId, ctx.gymId), eq(s.exercises.slug, slug)));
  if (cur) { ids.set(e.name, cur.id); continue; }
  const pend = "Pendiente de redactar por el entrenador.";
  const [r] = await db.insert(s.exercises).values({ gymId: ctx.gymId, slug, name: e.name, muscleGroup: e.group, primaryMuscles: [e.group], secondaryMuscles: [], equipment: e.equipment, startPosition: pend, execution: pend, movementPath: pend, endPosition: pend, commonErrors: [], tips: [], animation: null }).returning({ id: s.exercises.id });
  ids.set(e.name, r!.id); newEx++;
}
// Resuelve por nombre los ejercicios ya existentes (propios del gimnasio o globales) que aún no tengan id.
for (const r of d.routines) for (const dy of r.days) for (const i of dy.items) {
  if (ids.has(i.ex)) continue;
  const [e] = await db.select({ id: s.exercises.id }).from(s.exercises).where(and(eq(s.exercises.name, i.ex), or(isNull(s.exercises.gymId), eq(s.exercises.gymId, ctx.gymId))));
  if (!e) throw new Error("Ejercicio no encontrado para una fila de rutina");
  ids.set(i.ex, e.id);
}
let nr = 0; const tpl = new Map<string, string>();
for (const r of d.routines) {
  const body = { name: r.name, description: "Importada de Pulse", origin: "manual" as const, days: r.days.map((dy) => ({ name: dy.name, note: dy.note ?? "", exercises: dy.items.map((i) => ({ exerciseId: ids.get(i.ex)!, sets: i.sets, repsMin: i.min, repsMax: i.max, restSec: i.rest ?? 90, tempo: "", notes: i.notes ?? "" })) })) };
  const [cur] = await db.select({ id: s.routines.id }).from(s.routines).where(and(eq(s.routines.gymId, ctx.gymId), eq(s.routines.kind, "template"), eq(s.routines.name, r.name)));
  if (cur) { if (r.replace) { await updateRoutine(ctx, cur.id, body); nr++; } tpl.set(r.name, cur.id); continue; }
  tpl.set(r.name, (await createRoutine(ctx, body)).id); nr++;
}
let nc = 0;
for (const c of d.clients) {
  const [cur] = await db.select({ id: s.clients.id }).from(s.clients).where(and(eq(s.clients.gymId, ctx.gymId), eq(s.clients.name, c.name)));
  if (cur) { if (c.reassign) { await assignRoutine(ctx, { clientId: cur.id, routineId: tpl.get(c.routine)!, startDate: c.start, weeks: c.weeks, trainerNotes: "" }); nc++; } continue; }
  const { client } = await createClient(ctx, { name: c.name, goals: c.goals, notes: c.notes, experience: "intermediate", restrictions: "" });
  await assignRoutine(ctx, { clientId: client.id, routineId: tpl.get(c.routine)!, startDate: c.start, weeks: c.weeks, trainerNotes: "" });
  nc++;
}
console.log(`[import] propietario renombrado; ejercicios nuevos: ${newEx}; rutinas: ${nr}; clientes: ${nc}`);
await pool.end();
