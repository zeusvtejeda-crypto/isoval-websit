export {};
// Asigna ilustraciones a los ejercicios (global o del gimnasio) por nombre. Idempotente; no contiene datos de clientes.
const { eq } = await import("drizzle-orm");
const { db, pool, schema: s } = await import("../src/db/client");
const { EXERCISE_IMAGE_IDS } = await import("../src/data/exercise-images");
let n = 0;
for (const [name, id] of Object.entries(EXERCISE_IMAGE_IDS)) {
  const r = await db.update(s.exercises).set({ images: [`/ex/${id}-0.jpg`, `/ex/${id}-1.jpg`] }).where(eq(s.exercises.name, name)).returning({ id: s.exercises.id });
  n += r.length;
}
console.log(`[images] ejercicios con ilustración: ${n}`);
await pool.end();
