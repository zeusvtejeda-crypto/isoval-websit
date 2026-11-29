"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ExerciseViewer from "./ExerciseViewer";
import ExerciseImages from "./ExerciseImages";
import ExerciseInfo, { type ExInfo } from "./ExerciseInfo";
import type { AnimationSpec } from "@/domain/animation";

export type PEx = { id: string; sets: number; repsMin: number; repsMax: number; restSec: number; notes: string; tempo: string; exercise: ExInfo & { animation: AnimationSpec | null; images: string[] }; last: { weightKg: number; reps: number } | null };
type SetVal = { weightKg: string; reps: string; done: boolean };
type Init = { sessionId: string | null; sets: { routineExerciseId: string; setNumber: number; weightKg: number; reps: number }[]; done: string[] };

export default function WorkoutPlayer({ token, dayId, dayName, dayNote = "", exercises, init }: { token: string; dayId: string; dayName: string; dayNote?: string; exercises: PEx[]; init: Init }) {
  const router = useRouter();
  const [sid, setSid] = useState<string | null>(init.sessionId);
  const [vals, setVals] = useState<Record<string, SetVal[]>>(() => Object.fromEntries(exercises.map((e) => [e.id, Array.from({ length: e.sets }, (_, i) => {
    const logged = init.sets.find((s) => s.routineExerciseId === e.id && s.setNumber === i + 1);
    return logged ? { weightKg: String(logged.weightKg), reps: String(logged.reps), done: true } : { weightKg: e.last ? String(e.last.weightKg) : "", reps: e.last ? String(e.last.reps) : String(e.repsMax), done: false };
  })])));
  const [exDone, setExDone] = useState<Set<string>>(new Set(init.done));
  const [open, setOpen] = useState<string | null>(null);
  const [banner, setBanner] = useState(""); const [err, setErr] = useState(""); const [finished, setFinished] = useState(false);
  const [rest, setRest] = useState<{ left: number; total: number } | null>(null);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);

  const api = async (action: string, body: object) => {
    const r = await fetch(`/api/c/${token}/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? "Error de red"); return j;
  };
  const ensure = async () => { if (sid) return sid; const j = await api("start", { dayId }); setSid(j.session.id); return j.session.id as string; };

  const KEY = `forma-rest-${dayId}`;
  const startRest = (sec: number, endAt?: number) => {
    if (tick.current) clearInterval(tick.current); if (sec <= 0) { setRest(null); return; }
    const end = endAt ?? Date.now() + sec * 1000; setRest({ left: Math.max(0, Math.round((end - Date.now()) / 1000)), total: sec });
    try { localStorage.setItem(KEY, JSON.stringify({ end, sec })); } catch { /* modo privado */ }
    tick.current = setInterval(() => { const left = Math.max(0, Math.round((end - Date.now()) / 1000)); setRest({ left, total: sec });
      if (left === 0) { clearInterval(tick.current!); try { localStorage.removeItem(KEY); } catch { /* */ } try { navigator.vibrate?.([200, 100, 200]); const a = new AudioContext(); const o = a.createOscillator(); o.connect(a.destination); o.frequency.value = 880; o.start(); o.stop(a.currentTime + 0.25); } catch { /* sin audio */ } setTimeout(() => setRest(null), 2500); } }, 500);
  };
  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (s && s.end > Date.now()) startRest(s.sec, s.end); else localStorage.removeItem(KEY); } catch { /* */ }
    return () => { if (tick.current) clearInterval(tick.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleSet = async (e: PEx, i: number) => {
    setErr(""); const cur = vals[e.id]![i]!;
    try {
      const id = await ensure();
      if (cur.done) { await api("delset", { sessionId: id, routineExerciseId: e.id, setNumber: i + 1 }); setVals({ ...vals, [e.id]: vals[e.id]!.map((v, j) => j === i ? { ...v, done: false } : v) }); return; }
      if (!cur.weightKg.trim()) { setErr("Indica el peso (0 si es peso corporal)"); return; }
      const w = Number(cur.weightKg.replace(",", ".")), r = Number(cur.reps);
      if (!Number.isFinite(w) || w < 0 || !Number.isInteger(r) || r < 0) { setErr("Revisa peso y repeticiones"); return; }
      const res = await api("set", { sessionId: id, routineExerciseId: e.id, setNumber: i + 1, weightKg: w, reps: r });
      if (res.record) { setBanner(`🏆 ¡Nueva marca en ${e.exercise.name}! ${w} kg × ${r}`); try { navigator.vibrate?.(120); } catch { /* */ } setTimeout(() => setBanner(""), 5000); }
      const next = vals[e.id]!.map((v, j) => j === i ? { ...v, done: true } : v); setVals({ ...vals, [e.id]: next });
      if (next.every((v) => v.done)) { await api("done", { sessionId: id, routineExerciseId: e.id, done: true }); setExDone(new Set([...exDone, e.id])); } else startRest(e.restSec);
    } catch (x) { setErr((x as Error).message); }
  };
  const finish = async () => { try { const id = await ensure(); await api("finish", { sessionId: id }); setFinished(true); } catch (x) { setErr((x as Error).message); } };
  const total = exercises.reduce((n, e) => n + e.sets, 0); const doneN = Object.values(vals).flat().filter((v) => v.done).length;

  if (finished) return (<div className="glass card" style={{ textAlign: "center", padding: "2rem 1rem" }}><div style={{ fontSize: "3rem" }}>🏁</div><h1>¡Entrenamiento terminado!</h1><p className="muted">{doneN} series registradas. Tu entrenador ya puede verlo.</p><button className="btn" onClick={() => router.push(`/c/${token}`)}>Volver al inicio</button></div>);
  return (<>
    <div className="row between"><h1>{dayName}</h1><span className="badge">{doneN}/{total} series</span></div>
    <div className="bar" style={{ margin: ".5rem 0 1rem" }}><i style={{ width: `${(doneN / Math.max(1, total)) * 100}%` }} /></div>
    {dayNote && <section className="glass card"><h3>Nota del entrenador</h3><p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{dayNote}</p></section>}
    {banner && <div className="notice ok" role="status" style={{ position: "sticky", top: ".5rem", zIndex: 25, fontWeight: 700 }}>{banner}</div>}
    {err && <div className="notice err" role="alert">{err}</div>}
    {exercises.map((e) => (<section key={e.id} className="glass card">
      <div className="row between"><h2 style={{ margin: 0 }}>{e.exercise.name}</h2>{exDone.has(e.id) && <span className="badge ok">✓ Completo</span>}</div>
      <div className="small muted">{e.sets} series · {e.repsMin === e.repsMax ? e.repsMin : `${e.repsMin}-${e.repsMax}`} reps · descanso {e.restSec}s{e.tempo ? ` · tempo ${e.tempo}` : ""}{e.last ? ` · última vez ${e.last.weightKg} kg × ${e.last.reps}` : ""}</div>
      {e.notes && <div className="notice" style={{ margin: ".6rem 0 0" }}>📝 {e.notes}</div>}
      {e.exercise.images.length > 0 && <div style={{ maxWidth: 260, margin: ".7rem 0 0" }}><ExerciseImages images={e.exercise.images} name={e.exercise.name} /></div>}
      <div style={{ margin: ".8rem 0 .3rem" }} className="small muted set-row"><span /><span>Peso (kg)</span><span>Reps</span><span /></div>
      {vals[e.id]!.map((v, i) => (<div key={i} className={`set-row ${v.done ? "done" : ""}`}><span className="n">{i + 1}</span>
        <input aria-label={`Peso serie ${i + 1}`} inputMode="decimal" value={v.weightKg} disabled={v.done} onChange={(x) => setVals({ ...vals, [e.id]: vals[e.id]!.map((s, j) => j === i ? { ...s, weightKg: x.target.value } : s) })} />
        <input aria-label={`Repeticiones serie ${i + 1}`} inputMode="numeric" value={v.reps} disabled={v.done} onChange={(x) => setVals({ ...vals, [e.id]: vals[e.id]!.map((s, j) => j === i ? { ...s, reps: x.target.value } : s) })} />
        <button className={`chk ${v.done ? "on" : ""}`} aria-label={v.done ? `Deshacer serie ${i + 1}` : `Completar serie ${i + 1}`} aria-pressed={v.done} onClick={() => toggleSet(e, i)}>✓</button></div>))}
      <div className="row" style={{ marginTop: ".6rem" }}><button className="btn ghost sm" onClick={() => setOpen(open === e.id ? null : e.id)}>{open === e.id ? "Ocultar técnica" : e.exercise.animation ? "Ver técnica 3D" : "Ver técnica"}</button>
        <button className="btn ghost sm" onClick={() => startRest(e.restSec)}>⏱ Descanso {e.restSec}s</button></div>
      {open === e.id && <div style={{ marginTop: ".8rem" }}>{e.exercise.animation ? <ExerciseViewer spec={e.exercise.animation} name={e.exercise.name} /> : <ExerciseImages images={e.exercise.images} name={e.exercise.name} />}<div style={{ marginTop: ".8rem" }}><ExerciseInfo e={e.exercise} /></div></div>}
    </section>))}
    <button className="btn" style={{ width: "100%", marginTop: "1rem" }} onClick={() => { if (doneN < total && !confirm(`Te faltan ${total - doneN} series. ¿Terminar de todos modos?`)) return; void finish(); }}>Terminar entrenamiento</button>
    {rest && <div className="timer glass" role="timer" aria-live="off"><span>⏱ {String(Math.floor(rest.left / 60)).padStart(2, "0")}:{String(rest.left % 60).padStart(2, "0")}</span><button className="btn ghost sm" onClick={() => startRest(rest.left + 15)}>+15s</button><button className="btn ghost sm" onClick={() => { if (tick.current) clearInterval(tick.current); try { localStorage.removeItem(KEY); } catch { /* */ } setRest(null); }}>Saltar</button></div>}
  </>);
}
