"use client";
import { useActionState } from "react";
import { loginAction } from "../actions";

export default function Login() {
  const [state, action, pending] = useActionState(loginAction, {} as { error?: string });
  return (
    <main className="login">
      <form action={action} className="glass">
        <div className="brand" style={{ padding: 0, fontSize: "1.8rem" }}>Forma</div>
        <p className="muted" style={{ marginTop: 0 }}>Panel del entrenador</p>
        {state.error && <div className="notice err" role="alert">{state.error}</div>}
        <div className="field"><label htmlFor="email">Correo</label><input id="email" name="email" type="email" autoComplete="username" required /></div>
        <div className="field"><label htmlFor="password">Contraseña</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
        <button className="btn" style={{ width: "100%" }} disabled={pending}>{pending ? "Entrando…" : "Entrar"}</button>
      </form>
    </main>
  );
}
