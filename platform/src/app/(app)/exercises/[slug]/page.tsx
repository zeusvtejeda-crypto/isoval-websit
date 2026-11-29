import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { getExerciseBySlug } from "@/server/services/exercises";
import ExerciseViewer from "@/components/ExerciseViewer";
import ExerciseImages from "@/components/ExerciseImages";
import ExerciseInfo from "@/components/ExerciseInfo";
import ReviewButton from "@/components/ReviewButton";
import { validateAnimation } from "@/domain/biomech";
import { animationSchema } from "@/domain/animation";
import { AppError } from "@/lib/errors";
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const ctx = await requireUser();
  let e; try { e = await getExerciseBySlug(ctx, slug); } catch (x) { if (x instanceof AppError) notFound(); throw x; }
  const spec = e.animation ? animationSchema.parse(e.animation) : null;
  const issues = spec ? validateAnimation(spec) : [];
  return (<><h1>{e.name}</h1>
    <div className="grid g2" style={{ marginTop: "1rem", alignItems: "start" }}>
      <div>{spec ? <ExerciseViewer spec={spec} name={e.name} /> : e.images.length ? <ExerciseImages images={e.images} name={e.name} /> : <div className="viewer-fallback">Sin ilustración</div>}
        <div className="glass card" style={{ marginTop: "1rem" }}><div className="row between"><span className={`badge ${e.reviewStatus === "reviewed" ? "ok" : "warn"}`}>{e.reviewStatus === "reviewed" ? "Técnica revisada por un entrenador" : "Pendiente de revisión por un entrenador"}</span><ReviewButton id={e.id} status={e.reviewStatus} /></div>
          <p className="small muted" style={{ marginBottom: 0 }}>Verificación automática: {issues.length === 0 ? "rangos articulares, apoyo de pies y trayectoria de barra sin problemas." : issues.map((i) => i.message).join("; ")} No sustituye la revisión de un entrenador.</p></div></div>
      <section className="glass card"><ExerciseInfo e={e} /></section></div></>);
}
