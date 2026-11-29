import { notFound } from "next/navigation";
import { EXERCISE_SEEDS } from "@/data/exercises";
import ExerciseViewer from "@/components/ExerciseViewer";
export const dynamic = "force-dynamic";
/** Página de captura para exportar GIFs (solo desarrollo). */
export default async function Page({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ view?: string }> }) {
  if (process.env.APP_ENV === "production") notFound();
  const { slug } = await params; const sp = await searchParams;
  const e = EXERCISE_SEEDS.find((x) => x.slug === slug); if (!e) notFound();
  const view = (["side", "front", "oblique"] as const).find((v) => v === sp.view) ?? "oblique";
  return <div style={{ position: "fixed", inset: 0, background: "#160708" }}><ExerciseViewer spec={e.animation} name={e.name} capture view={view} /></div>;
}
