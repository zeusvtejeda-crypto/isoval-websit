"use client";
import { useActionState } from "react";
import { changePasswordAction } from "@/app/actions";
export default function PasswordForm() {
  const [st, act, pending] = useActionState(changePasswordAction, {} as { error?: string });
  return (<form action={act} className="glass card">{st.error && <div className="notice err" role="alert">{st.error}</div>}
    <div className="form-grid"><div className="field"><label htmlFor="cp">Contraseña actual</label><input id="cp" name="current" type="password" autoComplete="current-password" required /></div>
      <div className="field"><label htmlFor="np">Nueva (mín. 12 caracteres)</label><input id="np" name="next" type="password" autoComplete="new-password" minLength={12} required /></div>
      <div className="field"><label htmlFor="cf">Confirmar</label><input id="cf" name="confirm" type="password" autoComplete="new-password" minLength={12} required /></div></div>
    <button className="btn" disabled={pending}>Cambiar contraseña</button><p className="small muted" style={{ marginBottom: 0 }}>Se cerrarán todas tus sesiones.</p></form>);
}
