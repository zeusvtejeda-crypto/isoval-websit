"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { acceptProposalAction, discardProposalAction, generateProposalAction, saveRoutineAction } from "@/app/actions";

type Ex = { id: string; slug: string; name: string; muscleGroup: string };
type Item = { exerciseId: string; sets: number; repsMin: number; repsMax: number; restSec: number; tempo: string; notes: string };
type Day = { name: string; note?: string; exercises: Item[] };
type Init = { name: string; description: string; days: Day[] };
const blank = (e: Ex): Item => ({ exerciseId: e.id, sets: 3, repsMin: 8, repsMax: 12, restSec: 90, tempo: "", notes: "" });

export default function RoutineBuilder({ library, clients, routineId, initial }: { library: Ex[]; clients: { id: string; name: string }[]; routineId: string | null; initial?: Init }) {
  const router = useRouter();
  const [r, setR] = useState<Init>(initial ?? { name: "", description: "", days: [{ name: "Día 1", exercises: [] }] });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [prompt, setPrompt] = useState(""); const [clientId, setClientId] = useState("");
  const [prov, setProv] = useState<{ id: string; provider: string; isModel: boolean; rationale: string; warnings: string[] } | null>(null);
  const [pick, setPick] = useState<Record<number, string>>({}); const [group, setGroup] = useState("");
  const groups = [...new Set(library.map((e) => e.muscleGroup))];
  const byId = new Map(library.map((e) => [e.id, e])); const bySlug = new Map(library.map((e) => [e.slug, e]));

  const upd = (di: number, ei: number, patch: Partial<Item>) => setR({ ...r, days: r.days.map((d, i) => i !== di ? d : { ...d, exercises: d.exercises.map((e, j) => j === ei ? { ...e, ...patch } : e) }) });
  const move = (di: number, ei: number, dir: -1 | 1) => setR({ ...r, days: r.days.map((d, i) => { if (i !== di) return d; const a = [...d.exercises]; const j = ei + dir; if (j < 0 || j >= a.length) return d; [a[ei], a[j]] = [a[j]!, a[ei]!]; return { ...d, exercises: a }; }) });

  const generate = () => start(async () => {
    setMsg(null); const res = await generateProposalAction({ prompt, clientId: clientId || undefined });
    if (!res.ok) { setMsg({ ok: false, text: res.error }); return; }
    const p = res.data.proposal;
    setR({ name: p.name, description: p.description, days: p.days.map((d) => ({ name: d.name, note: "", exercises: d.exercises.map((e) => ({ exerciseId: bySlug.get(e.slug)?.id ?? "", sets: e.sets, repsMin: e.repsMin, repsMax: e.repsMax, restSec: e.restSec, tempo: "", notes: e.notes })).filter((e) => e.exerciseId) })) });
    setProv({ id: res.data.id, provider: res.data.provider, isModel: res.data.isModel, rationale: p.rationale, warnings: p.warnings });
  });
  const save = () => start(async () => {
    setMsg(null);
    if (prov) {
      const edited = { name: r.name, description: r.description, rationale: prov.rationale, warnings: prov.warnings, days: r.days.map((d) => ({ name: d.name, exercises: d.exercises.map((e) => ({ slug: byId.get(e.exerciseId)?.slug ?? "", sets: e.sets, repsMin: e.repsMin, repsMax: e.repsMax, restSec: e.restSec, notes: e.notes })) })) };
      const a = await acceptProposalAction(prov.id, edited);
      if (!a.ok) { setMsg({ ok: false, text: a.error }); return; }
      router.push(`/routines/${a.data}`); return;
    }
    const s = await saveRoutineAction(routineId, r);
    if (!s.ok) { setMsg({ ok: false, text: s.error }); return; }
    setMsg({ ok: true, text: "Rutina guardada" }); if (!routineId) router.push(`/routines/${s.data}`); else router.refresh();
  });
  const discard = () => start(async () => { if (prov) await discardProposalAction(prov.id); setProv(null); setR({ name: "", description: "", days: [{ name: "Día 1", exercises: [] }] }); });

  return (<div className="grid">
    {!routineId && <section className="glass card"><h2>✦ Generar con IA</h2>
      <p className="small muted">La propuesta es un borrador: puedes editar todo y <b>nada se asigna a ningún cliente</b> sin que tú lo confirmes.</p>
      <div className="field"><textarea aria-label="Instrucciones" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Ej.: Crea una rutina de hipertrofia de cuatro días para un cliente con experiencia intermedia, priorizando espalda y hombros" /></div>
      <div className="row"><select aria-label="Cliente (opcional)" value={clientId} onChange={(e) => setClientId(e.target.value)} style={{ maxWidth: 260 }}><option value="">Sin cliente específico</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <button className="btn" disabled={pending || prompt.trim().length < 10} onClick={generate}>{pending ? "Generando…" : "Generar propuesta"}</button></div>
      {prov && <div className="notice" style={{ marginTop: ".8rem" }}><b>{prov.isModel ? `Propuesta de IA (${prov.provider})` : "Propuesta del generador local por reglas (sin modelo de IA)"}</b> — revisa y edita antes de guardar.<div className="small">{prov.rationale}</div>{prov.warnings.map((w, i) => <div key={i} className="small">⚠ {w}</div>)}<button className="btn ghost sm" style={{ marginTop: ".5rem" }} onClick={discard}>Descartar propuesta</button></div>}
    </section>}
    <section className="glass card">
      <div className="form-grid"><div className="field"><label htmlFor="rn">Nombre de la rutina</label><input id="rn" value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} /></div>
        <div className="field"><label htmlFor="rd">Descripción</label><input id="rd" value={r.description} onChange={(e) => setR({ ...r, description: e.target.value })} /></div></div>
      {r.days.map((d, di) => (<div key={di} className="glass card" style={{ background: "var(--glass-strong)" }}>
        <div className="row between"><input aria-label="Nombre del día" value={d.name} onChange={(e) => setR({ ...r, days: r.days.map((x, i) => i === di ? { ...x, name: e.target.value } : x) })} style={{ maxWidth: 320, fontWeight: 700 }} />
          <button className="btn ghost sm" onClick={() => setR({ ...r, days: r.days.filter((_, i) => i !== di) })} disabled={r.days.length === 1}>Quitar día</button></div>
        <div className="field" style={{ marginTop: ".6rem" }}><label>Nota del día (la ve el cliente)</label><textarea value={d.note ?? ""} maxLength={2000} onChange={(e) => setR({ ...r, days: r.days.map((x, i) => i === di ? { ...x, note: e.target.value } : x) })} /></div>
        {d.exercises.map((e, ei) => (<div key={ei} style={{ padding: ".7rem 0", borderTop: "1px solid var(--line)" }}>
          <div className="row between"><b>{byId.get(e.exerciseId)?.name ?? "?"}</b><span className="row"><button className="icon-btn" aria-label="Subir" onClick={() => move(di, ei, -1)}>↑</button><button className="icon-btn" aria-label="Bajar" onClick={() => move(di, ei, 1)}>↓</button><button className="icon-btn" aria-label="Quitar ejercicio" onClick={() => setR({ ...r, days: r.days.map((x, i) => i === di ? { ...x, exercises: x.exercises.filter((_, j) => j !== ei) } : x) })}>✕</button></span></div>
          <div className="row" style={{ marginTop: ".4rem" }}>
            <label className="small">Series<input type="number" min={1} max={12} value={e.sets} onChange={(x) => upd(di, ei, { sets: Number(x.target.value) })} style={{ width: 80 }} /></label>
            <label className="small">Reps mín<input type="number" min={1} value={e.repsMin} onChange={(x) => upd(di, ei, { repsMin: Number(x.target.value) })} style={{ width: 80 }} /></label>
            <label className="small">Reps máx<input type="number" min={1} value={e.repsMax} onChange={(x) => upd(di, ei, { repsMax: Number(x.target.value) })} style={{ width: 80 }} /></label>
            <label className="small">Descanso (s)<input type="number" min={0} max={600} step={15} value={e.restSec} onChange={(x) => upd(di, ei, { restSec: Number(x.target.value) })} style={{ width: 100 }} /></label>
            <label className="small" style={{ flex: 1, minWidth: 180 }}>Nota del ejercicio<input value={e.notes} onChange={(x) => upd(di, ei, { notes: x.target.value })} maxLength={1000} /></label></div></div>))}
        <div className="row" style={{ marginTop: ".6rem" }}>
          <select aria-label="Filtrar grupo" value={group} onChange={(e) => setGroup(e.target.value)} style={{ width: 140 }}><option value="">Todos</option>{groups.map((g) => <option key={g}>{g}</option>)}</select>
          <select aria-label="Ejercicio a agregar" value={pick[di] ?? ""} onChange={(e) => setPick({ ...pick, [di]: e.target.value })} style={{ flex: 1, minWidth: 200 }}><option value="">Elegir ejercicio…</option>{library.filter((x) => !group || x.muscleGroup === group).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <button className="btn sm" disabled={!pick[di]} onClick={() => { const ex = byId.get(pick[di]!); if (!ex) return; setR({ ...r, days: r.days.map((x, i) => i === di ? { ...x, exercises: [...x.exercises, blank(ex)] } : x) }); setPick({ ...pick, [di]: "" }); }}>Agregar</button></div></div>))}
      <div className="row"><button className="btn ghost" disabled={r.days.length >= 7} onClick={() => setR({ ...r, days: [...r.days, { name: `Día ${r.days.length + 1}`, exercises: [] }] })}>+ Día</button>
        <button className="btn" disabled={pending || r.name.trim().length < 2 || r.days.some((d) => d.exercises.length === 0)} onClick={save}>{pending ? "Guardando…" : prov ? "Aprobar y guardar plantilla" : "Guardar plantilla"}</button></div>
      {msg && <div className={`notice ${msg.ok ? "ok" : "err"}`} style={{ marginTop: ".8rem" }} role="status">{msg.text}</div>}
    </section></div>);
}
