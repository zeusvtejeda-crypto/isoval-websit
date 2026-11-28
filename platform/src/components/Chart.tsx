export default function Chart({ points, unit = "", label }: { points: { x: string; y: number }[]; unit?: string; label: string }) {
  if (points.length < 2) return <p className="muted small">Se necesitan al menos 2 registros para graficar.</p>;
  const W = 300, H = 120, p = 8; const ys = points.map((q) => q.y); const min = Math.min(...ys), max = Math.max(...ys); const span = max - min || 1;
  const xy = points.map((q, i) => [p + (i * (W - 2 * p)) / (points.length - 1), H - p - ((q.y - min) / span) * (H - 2 * p)] as const);
  return (<figure style={{ margin: 0 }}><svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: de ${points[0]!.y}${unit} a ${points.at(-1)!.y}${unit}`} preserveAspectRatio="none"><path d={xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} />{xy.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={3} />)}</svg>
    <figcaption className="small muted row between"><span>{points[0]!.x}</span><span><b style={{ color: "var(--text)" }}>{points.at(-1)!.y}{unit}</b> ({max}{unit} máx.)</span><span>{points.at(-1)!.x}</span></figcaption></figure>);
}
