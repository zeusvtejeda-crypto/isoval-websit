import Link from "next/link";
import { requireUser } from "@/lib/session";
import { listExercises } from "@/server/services/exercises";
import ExerciseViewer from "@/components/ExerciseViewer";
import ExerciseImages from "@/components/ExerciseImages";
import type { AnimationSpec } from "@/domain/animation";
export const metadata = { title: "Ejercicios" };
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; g?: string }> }) {
  const ctx = await requireUser(); const sp = await searchParams;
  const all = await listExercises(ctx); const rows = await listExercises(ctx, { q: sp.q?.slice(0, 60), group: sp.g });
  const groups = [...new Set(all.map((e) => e.muscleGroup))];
  return (<><h1>Biblioteca de ejercicios</h1><p className="muted">Animaciones 3D paramétricas con revisión técnica por entrenador.</p>
    <form className="row" style={{ margin: "1rem 0" }}><input name="q" defaultValue={sp.q} placeholder="Buscar ejercicio" style={{ maxWidth: 300 }} aria-label="Buscar" /><select name="g" defaultValue={sp.g ?? ""} style={{ maxWidth: 180 }} aria-label="Grupo"><option value="">Todos los grupos</option>{groups.map((g) => <option key={g}>{g}</option>)}</select><button className="btn ghost">Filtrar</button></form>
    <div className="grid g2">{rows.map((e) => (<div key={e.id} className="glass ex-card">
      {e.animation ? <ExerciseViewer spec={e.animation as AnimationSpec} name={e.name} compact /> : e.images.length ? <div style={{ padding: ".6rem" }}><ExerciseImages images={e.images} name={e.name} /></div> : <div className="viewer-fallback">Sin ilustración todavía</div>}
      <Link href={`/exercises/${e.slug}`} className="body" style={{ display: "block", color: "inherit" }}><h3>{e.name}</h3><div className="pill-row"><span className="badge">{e.muscleGroup}</span><span className="badge">{e.equipment}</span><span className={`badge ${e.reviewStatus === "reviewed" ? "ok" : "warn"}`}>{e.reviewStatus === "reviewed" ? "Revisado" : "Pendiente de revisión"}</span></div></Link></div>))}</div></>);
}
