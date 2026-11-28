"use client";
import { useActionState } from "react";
import { saveSettingsAction } from "@/app/actions";
export default function SettingsForm({ s, owner }: { s: { inactivityDays: number; expiringDays: number; defaultGraceMinutes: number; notifyOnSet: boolean }; owner: boolean }) {
  const [st, act, pending] = useActionState(saveSettingsAction, {} as { error?: string; saved?: boolean });
  return (<form action={act} className="glass card">
    {st.error && <div className="notice err" role="alert">{st.error}</div>}{st.saved && <div className="notice ok" role="status">Configuración guardada</div>}
    <div className="form-grid">
      <div className="field"><label htmlFor="i">Alerta de inactividad (días sin entrenar)</label><input id="i" name="inactivityDays" type="number" min={1} max={60} defaultValue={s.inactivityDays} disabled={!owner} /></div>
      <div className="field"><label htmlFor="e">Aviso de vencimiento (días antes)</label><input id="e" name="expiringDays" type="number" min={1} max={30} defaultValue={s.expiringDays} disabled={!owner} /></div>
      <div className="field"><label htmlFor="g">Tolerancia por defecto de asistencia (min)</label><input id="g" name="defaultGraceMinutes" type="number" min={15} max={600} defaultValue={s.defaultGraceMinutes} disabled={!owner} /></div></div>
    <label style={{ display: "flex", gap: ".6rem", alignItems: "center", color: "var(--text)" }}><input type="checkbox" name="notifyOnSet" defaultChecked={s.notifyOnSet} disabled={!owner} style={{ width: 22, minHeight: 22 }} />Notificar cada serie completada (genera mucho volumen)</label>
    <div style={{ marginTop: "1rem" }}><button className="btn" disabled={pending || !owner}>Guardar</button></div></form>);
}
