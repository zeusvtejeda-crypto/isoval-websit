"use client";
import { useState } from "react";
export default function CheckIn({ token, done }: { token: string; done: boolean }) {
  const [ok, setOk] = useState(done); const [err, setErr] = useState("");
  if (ok) return <span className="badge ok">✓ Asistencia registrada hoy</span>;
  return (<div><button className="btn ghost sm" onClick={async () => { const r = await fetch(`/api/c/${token}/checkin`, { method: "POST" }); if (r.ok) setOk(true); else setErr("No se pudo registrar"); }}>Registrar mi asistencia de hoy</button>{err && <span className="small" style={{ color: "var(--bad)", marginLeft: 8 }}>{err}</span>}</div>);
}
