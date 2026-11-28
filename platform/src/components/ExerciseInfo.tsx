export type ExInfo = { name: string; muscleGroup: string; primaryMuscles: string[]; secondaryMuscles: string[]; equipment: string; startPosition: string; execution: string; movementPath: string; endPosition: string; commonErrors: string[]; tips: string[] };
export default function ExerciseInfo({ e }: { e: ExInfo }) {
  return (<div>
    <div className="pill-row" style={{ marginBottom: ".8rem" }}><span className="badge">{e.muscleGroup}</span><span className="badge">{e.equipment}</span></div>
    <p className="small"><b>Principales:</b> {e.primaryMuscles.join(", ")} · <b>Secundarios:</b> {e.secondaryMuscles.join(", ")}</p>
    <h3>Posición inicial</h3><p>{e.startPosition}</p><h3>Ejecución correcta</h3><p>{e.execution}</p><h3>Trayectoria</h3><p>{e.movementPath}</p><h3>Posición final</h3><p>{e.endPosition}</p>
    <h3>Errores frecuentes</h3><ul>{e.commonErrors.map((x) => <li key={x}>{x}</li>)}</ul><h3>Recomendaciones</h3><ul>{e.tips.map((x) => <li key={x}>{x}</li>)}</ul></div>);
}
