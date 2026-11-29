export {};
// Asigna ilustraciones a los ejercicios (global o del gimnasio) por nombre. Idempotente; no contiene datos de clientes.
const { eq, and, sql } = await import("drizzle-orm");
const { db, pool, schema: s } = await import("../src/db/client");
const { EXERCISE_IMAGE_IDS } = await import("../src/data/exercise-images");
const { existsSync } = await import("node:fs");
const { isNull } = await import("drizzle-orm");
const { EXERCISE_SEEDS } = await import("../src/data/exercises");
let n = 0;
for (const [name, id] of Object.entries(EXERCISE_IMAGE_IDS)) {
  const r = await db.update(s.exercises).set({ images: [`/ex/${id}-0.jpg`, `/ex/${id}-1.jpg`] }).where(and(eq(s.exercises.name, name), sql`not (${s.exercises.images}::text like '%/gif/%')`)).returning({ id: s.exercises.id });
  n += r.length;
}
// Animaciones 3D propias: GIF exportado + (para ejercicios del gimnasio con texto pendiente) técnica y animación de la biblioteca.
const PEND = "Pendiente de redactar por el entrenador.";
let g = 0, linked = 0;
for (const e of EXERCISE_SEEDS) {
  const gif = existsSync(`public/gif/${e.slug}.gif`) ? [`/gif/${e.slug}.gif`] : null;
  if (gif) { const r = await db.update(s.exercises).set({ images: gif }).where(and(isNull(s.exercises.gymId), eq(s.exercises.slug, e.slug))).returning({ id: s.exercises.id }); g += r.length; }
  for (const name of e.matchNames ?? []) {
    const rows = await db.select().from(s.exercises).where(eq(s.exercises.name, name));
    for (const x of rows) {
      if (x.gymId === null) continue;
      if (x.startPosition === e.startPosition) { if (gif) await db.update(s.exercises).set({ images: gif }).where(eq(s.exercises.id, x.id)); continue; } // ya enlazado: solo asegura el GIF
      if (x.startPosition !== PEND) continue; // no pisar texto que el entrenador ya redactó
      await db.update(s.exercises).set({ startPosition: e.startPosition, execution: e.execution, movementPath: e.movementPath, endPosition: e.endPosition, commonErrors: e.commonErrors, tips: e.tips, primaryMuscles: e.primaryMuscles, secondaryMuscles: e.secondaryMuscles, animation: e.animation, ...(gif ? { images: gif } : {}) }).where(eq(s.exercises.id, x.id));
      linked++;
    }
  }
}
console.log(`[gifs] GIF en biblioteca: ${g}; ejercicios del gimnasio enlazados a animación 3D: ${linked}`);
console.log(`[images] ejercicios con ilustración: ${n}`);
await pool.end();
