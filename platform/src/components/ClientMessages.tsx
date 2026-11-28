"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export default function ClientMessages({ token, thread }: { token: string; thread: { id: string; sender: string; body: string }[] }) {
  const [b, setB] = useState(""); const [err, setErr] = useState(""); const router = useRouter();
  const send = async () => { const r = await fetch(`/api/c/${token}/message`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body: b }) }); if (r.ok) { setB(""); setErr(""); router.refresh(); } else setErr((await r.json()).error ?? "Error"); };
  return (<><div style={{ display: "flex", flexDirection: "column" }}>{thread.length === 0 && <p className="muted">Escribe a tu entrenador.</p>}{thread.map((m) => <div key={m.id} className={`msg ${m.sender === "client" ? "me" : ""}`}>{m.body}</div>)}</div>
    {err && <div className="notice err">{err}</div>}<div className="row" style={{ marginTop: ".8rem" }}><input value={b} onChange={(e) => setB(e.target.value)} maxLength={2000} placeholder="Mensaje" aria-label="Mensaje" style={{ flex: 1 }} /><button className="btn" disabled={!b.trim()} onClick={send}>Enviar</button></div></>);
}
