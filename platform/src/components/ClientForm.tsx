"use client";
import { useActionState } from "react";
import Link from "next/link";
type C = { name?: string; email?: string | null; phone?: string | null; birthDate?: string | null; sex?: string | null; heightCm?: string | null; experience?: string; goals?: string; restrictions?: string; notes?: string };
type State = { error?: string; link?: string; id?: string; saved?: boolean };
export default function ClientForm({ action, initial = {}, submitLabel, plain = false }: { action: (s: State, f: FormData) => Promise<State>; initial?: C; submitLabel: string; plain?: boolean }) {
  const [st, act, pending] = useActionState(action, {} as State);
  return (
    <form action={act} className={plain ? "" : "glass card"}>
      {st.error && <div className="notice err" role="alert">{st.error}</div>}
      {st.saved && <div className="notice ok" role="status">Cambios guardados</div>}
      {st.link && <div className="notice ok" role="status"><b>Cliente creado.</b> Enlace privado (se muestra una sola vez; guárdalo o compártelo ahora):<br /><code style={{ wordBreak: "break-all" }}>{typeof window !== "undefined" ? window.location.origin : ""}{st.link}</code><div style={{ marginTop: ".6rem" }}><Link className="btn sm" href={`/clients/${st.id}`}>Abrir expediente</Link></div></div>}
      <div className="form-grid">
        <div className="field"><label htmlFor="name">Nombre completo *</label><input id="name" name="name" required minLength={2} maxLength={120} defaultValue={initial.name} /></div>
        <div className="field"><label htmlFor="email">Correo</label><input id="email" name="email" type="email" defaultValue={initial.email ?? ""} /></div>
        <div className="field"><label htmlFor="phone">Teléfono</label><input id="phone" name="phone" type="tel" defaultValue={initial.phone ?? ""} /></div>
        <div className="field"><label htmlFor="birthDate">Nacimiento</label><input id="birthDate" name="birthDate" type="date" defaultValue={initial.birthDate ?? ""} /></div>
        <div className="field"><label htmlFor="sex">Sexo</label><select id="sex" name="sex" defaultValue={initial.sex ?? ""}><option value="">—</option><option value="f">Femenino</option><option value="m">Masculino</option><option value="x">Otro</option></select></div>
        <div className="field"><label htmlFor="heightCm">Estatura (cm)</label><input id="heightCm" name="heightCm" type="number" step="0.5" min={80} max={250} defaultValue={initial.heightCm ?? ""} /></div>
        <div className="field"><label htmlFor="experience">Experiencia</label><select id="experience" name="experience" defaultValue={initial.experience ?? "beginner"}><option value="beginner">Principiante</option><option value="intermediate">Intermedio</option><option value="advanced">Avanzado</option></select></div>
      </div>
      <div className="field"><label htmlFor="goals">Objetivos</label><textarea id="goals" name="goals" defaultValue={initial.goals} /></div>
      <div className="field"><label htmlFor="restrictions">Lesiones / restricciones</label><textarea id="restrictions" name="restrictions" defaultValue={initial.restrictions} /></div>
      <div className="field"><label htmlFor="notes">Notas generales</label><textarea id="notes" name="notes" defaultValue={initial.notes} /></div>
      <button className="btn" disabled={pending}>{pending ? "Guardando…" : submitLabel}</button>
    </form>
  );
}
