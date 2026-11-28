"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addMeasurementAction, assignAction, assignmentNotesAction, rotateTokenAction, sendMessageAction, setAttendanceAction, setScheduleAction, setStatusAction } from "@/app/actions";

type R = { ok: boolean; error?: string };
function useRun() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [pending, start] = useTransition(); const router = useRouter();
  const run = (fn: () => Promise<R>, okText = "Guardado") => start(async () => { const r = await fn(); setMsg(r.ok ? { ok: true, text: okText } : { ok: false, text: r.error ?? "Error" }); if (r.ok) router.refresh(); });
  return { msg, pending, run };
}
const Msg = ({ m }: { m: { ok: boolean; text: string } | null }) => m ? <div className={`notice ${m.ok ? "ok" : "err"}`} role={m.ok ? "status" : "alert"} style={{ marginTop: ".6rem" }}>{m.text}</div> : null;
const today = () => new Date().toISOString().slice(0, 10);

export function AssignForm({ clientId, templates }: { clientId: string; templates: { id: string; name: string }[] }) {
  const { msg, pending, run } = useRun();
  const [f, setF] = useState({ routineId: templates[0]?.id ?? "", startDate: today(), weeks: 8, notes: "" });
  if (!templates.length) return <p className="muted">Primero crea una plantilla en <a href="/routines/new">Rutinas</a>.</p>;
  return (<div>
    <div className="form-grid">
      <div className="field"><label htmlFor="rt">Plantilla</label><select id="rt" value={f.routineId} onChange={(e) => setF({ ...f, routineId: e.target.value })}>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
      <div className="field"><label htmlFor="sd">Inicio</label><input id="sd" type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></div>
      <div className="field"><label htmlFor="wk">Vigencia (semanas)</label><input id="wk" type="number" min={1} max={52} value={f.weeks} onChange={(e) => setF({ ...f, weeks: Number(e.target.value) })} /></div>
    </div>
    <div className="field"><label htmlFor="an">Notas generales para el cliente</label><textarea id="an" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
    <button className="btn" disabled={pending} onClick={() => { if (confirm("Esto reemplaza la rutina activa del cliente. ¿Asignar?")) run(() => assignAction({ clientId, routineId: f.routineId, startDate: f.startDate, weeks: f.weeks, trainerNotes: f.notes }), "Rutina asignada"); }}>Asignar rutina</button>
    <Msg m={msg} /></div>);
}
export function AssignmentNotes({ clientId, id, initial }: { clientId: string; id: string; initial: string }) {
  const { msg, pending, run } = useRun(); const [v, setV] = useState(initial);
  return (<div><label htmlFor="notes-a">Notas del entrenador (visibles para el cliente)</label><textarea id="notes-a" value={v} onChange={(e) => setV(e.target.value)} />
    <div className="row" style={{ marginTop: ".5rem" }}><button className="btn sm" disabled={pending} onClick={() => run(() => assignmentNotesAction(clientId, id, v))}>Guardar notas</button></div><Msg m={msg} /></div>);
}
const DAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
export function ScheduleEditor({ clientId, initial }: { clientId: string; initial: { weekday: number; startTime: string; graceMinutes: number }[] }) {
  const { msg, pending, run } = useRun();
  const [slots, setSlots] = useState(initial.map((s) => ({ ...s, startTime: s.startTime.slice(0, 5) })));
  return (<div>
    <p className="small muted">Solo se declara inasistencia en los horarios que configures aquí, después de la tolerancia.</p>
    {slots.map((s, i) => (<div className="row" key={i} style={{ marginBottom: ".4rem" }}>
      <select aria-label="Día" value={s.weekday} onChange={(e) => setSlots(slots.map((x, j) => j === i ? { ...x, weekday: Number(e.target.value) } : x))} style={{ width: 90 }}>{DAYS.map((d, k) => <option key={k} value={k}>{d}</option>)}</select>
      <input aria-label="Hora" type="time" value={s.startTime} onChange={(e) => setSlots(slots.map((x, j) => j === i ? { ...x, startTime: e.target.value } : x))} style={{ width: 120 }} />
      <input aria-label="Tolerancia (min)" type="number" min={15} max={600} value={s.graceMinutes} onChange={(e) => setSlots(slots.map((x, j) => j === i ? { ...x, graceMinutes: Number(e.target.value) } : x))} style={{ width: 90 }} /><span className="small muted">min tolerancia</span>
      <button className="btn ghost sm" onClick={() => setSlots(slots.filter((_, j) => j !== i))} aria-label="Quitar horario">✕</button></div>))}
    <div className="row"><button className="btn ghost sm" onClick={() => setSlots([...slots, { weekday: 1, startTime: "18:00", graceMinutes: 90 }])}>+ Horario</button>
      <button className="btn sm" disabled={pending} onClick={() => run(() => setScheduleAction(clientId, slots))}>Guardar horarios</button></div><Msg m={msg} /></div>);
}
export function AttendanceFix({ clientId, rows }: { clientId: string; rows: { day: string; status: string; source: string; note: string }[] }) {
  const { msg, pending, run } = useRun(); const [d, setD] = useState(today()); const [st, setSt] = useState<"present" | "absent" | "excused">("present"); const [note, setNote] = useState("");
  const L: Record<string, string> = { present: "Asistió", absent: "Faltó", excused: "Justificada" }; const S: Record<string, string> = { client: "cliente", trainer: "entrenador", workout: "entrenamiento", auto: "automática" };
  return (<div>
    {rows.length === 0 ? <p className="muted">Sin registros de asistencia.</p> : <div className="table-wrap"><table><thead><tr><th>Día</th><th>Estado</th><th>Origen</th><th>Nota</th></tr></thead><tbody>{rows.map((r) => (<tr key={r.day}><td>{r.day}</td><td><span className={`badge ${r.status === "present" ? "ok" : r.status === "absent" ? "bad" : "warn"}`}>{L[r.status]}</span></td><td className="muted">{S[r.source]}</td><td className="muted">{r.note}</td></tr>))}</tbody></table></div>}
    <h3 style={{ marginTop: "1rem" }}>Registrar / corregir</h3>
    <div className="row"><input type="date" value={d} onChange={(e) => setD(e.target.value)} style={{ width: 160 }} aria-label="Día" />
      <select value={st} onChange={(e) => setSt(e.target.value as typeof st)} style={{ width: 150 }} aria-label="Estado"><option value="present">Asistió</option><option value="absent">Faltó</option><option value="excused">Justificada</option></select>
      <input placeholder="Nota (opcional)" value={note} onChange={(e) => setNote(e.target.value)} style={{ flex: 1, minWidth: 160 }} /><button className="btn sm" disabled={pending} onClick={() => run(() => setAttendanceAction(clientId, d, st, note))}>Guardar</button></div><Msg m={msg} /></div>);
}
export function MeasurementForm({ clientId }: { clientId: string }) {
  const { msg, pending, run } = useRun(); const [d, setD] = useState(today()); const [w, setW] = useState(""); const [bf, setBf] = useState("");
  return (<div><div className="row"><input type="date" value={d} onChange={(e) => setD(e.target.value)} style={{ width: 160 }} aria-label="Fecha" /><input placeholder="Peso (kg)" inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} style={{ width: 120 }} aria-label="Peso" /><input placeholder="% grasa" inputMode="decimal" value={bf} onChange={(e) => setBf(e.target.value)} style={{ width: 110 }} aria-label="Porcentaje de grasa" />
    <button className="btn sm" disabled={pending} onClick={() => run(() => addMeasurementAction(clientId, { measuredOn: d, weightKg: w ? Number(w) : undefined, bodyFatPct: bf ? Number(bf) : undefined }))}>Agregar</button></div><Msg m={msg} /></div>);
}
export function MessageBox({ clientId, thread }: { clientId: string; thread: { id: string; sender: string; body: string }[] }) {
  const { msg, pending, run } = useRun(); const [b, setB] = useState("");
  return (<div>
    <div style={{ maxHeight: 280, overflowY: "auto", display: "flex", flexDirection: "column" }}>{thread.length === 0 && <p className="muted">Sin mensajes.</p>}{thread.map((m) => <div key={m.id} className={`msg ${m.sender === "trainer" ? "me" : ""}`}>{m.body}</div>)}</div>
    <div className="row" style={{ marginTop: ".6rem" }}><input value={b} onChange={(e) => setB(e.target.value)} placeholder="Escribe un mensaje" maxLength={2000} style={{ flex: 1 }} aria-label="Mensaje" />
      <button className="btn sm" disabled={pending || !b.trim()} onClick={() => run(async () => { const r = await sendMessageAction(clientId, b); if (r.ok) setB(""); return r; }, "Enviado")}>Enviar</button></div><Msg m={msg} /></div>);
}
export function AccessLink({ clientId, status }: { clientId: string; status: string }) {
  const { msg, pending, run } = useRun(); const [link, setLink] = useState("");
  return (<div>
    <p className="small muted">El enlace privado no se puede volver a mostrar (solo se guarda su huella). Si el cliente lo pierde o sospechas que se filtró, genera uno nuevo: el anterior deja de funcionar.</p>
    <div className="row"><button className="btn ghost sm" disabled={pending} onClick={() => { if (confirm("El enlace actual dejará de funcionar. ¿Continuar?")) run(async () => { const r = await rotateTokenAction(clientId); if (r.ok) setLink(window.location.origin + r.data); return r; }, "Enlace nuevo generado"); }}>Generar nuevo enlace</button>
      <button className="btn ghost sm" disabled={pending} onClick={() => run(() => setStatusAction(clientId, status === "active" ? "paused" : "active"), "Estado actualizado")}>{status === "active" ? "Pausar cliente" : "Reactivar"}</button>
      {status !== "archived" && <button className="btn ghost sm" disabled={pending} onClick={() => { if (confirm("El cliente perderá el acceso. ¿Archivar?")) run(() => setStatusAction(clientId, "archived"), "Archivado"); }}>Archivar</button>}</div>
    {link && <div className="notice ok" style={{ marginTop: ".6rem" }}>Nuevo enlace: <code style={{ wordBreak: "break-all" }}>{link}</code></div>}<Msg m={msg} /></div>);
}
