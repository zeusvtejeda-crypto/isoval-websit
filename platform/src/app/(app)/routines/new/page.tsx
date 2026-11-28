import { requireUser } from "@/lib/session";
import { listExercises } from "@/server/services/exercises";
import { listClients } from "@/server/services/clients";
import RoutineBuilder from "@/components/RoutineBuilder";
export const metadata = { title: "Nueva rutina" };
export default async function Page() {
  const ctx = await requireUser();
  const [lib, cl] = await Promise.all([listExercises(ctx), listClients(ctx, undefined, "active")]);
  return (<><h1>Nueva rutina</h1><RoutineBuilder routineId={null} library={lib.map((e) => ({ id: e.id, slug: e.slug, name: e.name, muscleGroup: e.muscleGroup }))} clients={cl.map((c) => ({ id: c.id, name: c.name }))} /></>);
}
