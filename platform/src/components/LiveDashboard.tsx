"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

type D = { activeClients: number; workoutsToday: number; inProgress: number; unread: number; expiring: number;
  live: { id: string; clientId: string; name: string; startedAt: string; day: string; sets: number }[];
  feed: { id: string; title: string; body: string; severity: string; createdAt: string; clientId: string | null }[] };
const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 1 ? "ahora" : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };

export default function LiveDashboard({ initial }: { initial: D }) {
  const [d, setD] = useState<D>(initial); const [err, setErr] = useState(false);
  useEffect(() => {
    let stop = false;
    const tick = async () => { if (document.hidden) return; try { const r = await fetch("/api/dashboard", { cache: "no-store" }); if (r.ok) { setD(await r.json()); setErr(false); } else setErr(true); } catch { setErr(true); } };
    const id = setInterval(() => { if (!stop) void tick(); }, 10000);
    const vis = () => { if (!document.hidden) void tick(); }; document.addEventListener("visibilitychange", vis);
    return () => { stop = true; clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, []);
  return (
    <>
      <div className="row between"><h1>Panel</h1><span className="small muted"><span className="live" /> {err ? "Reconectando…" : "En vivo · actualiza cada 10 s"}</span></div>
      <div className="grid g3" style={{ margin: "1rem 0" }}>
        <div className="glass stat"><b>{d.activeClients}</b><span>Clientes activos</span></div>
        <div className="glass stat"><b>{d.inProgress}</b><span>Entrenando ahora</span></div>
        <div className="glass stat"><b>{d.workoutsToday}</b><span>Entrenamientos hoy</span></div>
        <div className="glass stat"><b>{d.expiring}</b><span>Rutinas por vencer (7 d)</span></div>
      </div>
      <div className="grid g2">
        <section className="glass card"><h2>Entrenando ahora</h2>
          {d.live.length === 0 ? <p className="muted">Nadie está entrenando en este momento.</p> :
            <ul className="feed">{d.live.map((l) => (<li key={l.id}><span className="sev success" style={{ marginTop: 7 }} /><div><Link href={`/clients/${l.clientId}`}><b>{l.name}</b></Link><div className="small muted">{l.day} · {l.sets} series · inició {ago(l.startedAt)}</div></div></li>))}</ul>}
        </section>
        <section className="glass card"><div className="row between"><h2>Actividad reciente</h2><Link href="/notifications" className="small">Ver todo</Link></div>
          {d.feed.length === 0 ? <p className="muted">Sin actividad todavía.</p> :
            <ul className="feed">{d.feed.map((n) => (<li key={n.id}><span className={`sev ${n.severity}`} style={{ marginTop: 7 }} /><div><div>{n.title}</div><div className="small muted">{n.body ? n.body + " · " : ""}{ago(n.createdAt)}</div></div></li>))}</ul>}
        </section>
      </div>
    </>
  );
}
