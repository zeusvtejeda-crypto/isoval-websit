import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { getRoutine } from "@/server/services/routines";
import { listExercises } from "@/server/services/exercises";
import RoutineBuilder from "@/components/RoutineBuilder";
import { AppError } from "@/lib/errors";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const ctx = await requireUser();
  let r; try { r = await getRoutine(ctx, id); } catch (e) { if (e instanceof AppError) notFound(); throw e; }
  if (r.kind !== "template") notFound();
  const lib = await listExercises(ctx);
  return (<><h1>{r.name}</h1><p className="muted small">Editar una plantilla no cambia las rutinas ya asignadas (son copias congeladas).</p>
    <RoutineBuilder routineId={id} clients={[]} library={lib.map((e) => ({ id: e.id, slug: e.slug, name: e.name, muscleGroup: e.muscleGroup }))}
      initial={{ name: r.name, description: r.description, days: r.days.map((d) => ({ name: d.name, note: d.note, exercises: d.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: e.sets, repsMin: e.repsMin, repsMax: e.repsMax, restSec: e.restSec, tempo: e.tempo, notes: e.notes })) })) }} /></>);
}
