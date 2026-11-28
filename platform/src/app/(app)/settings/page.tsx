import { eq } from "drizzle-orm";
import { requireUser } from "@/lib/session";
import { db, schema as s } from "@/db/client";
import { parseSettings } from "@/domain/settings";
import PasswordForm from "@/components/PasswordForm";
import SettingsForm from "@/components/SettingsForm";
import { activeProvider } from "@/server/services/ai";
import { channels } from "@/server/notify/channels";
export const metadata = { title: "Ajustes" };
export default async function Page() {
  const ctx = await requireUser(); const [g] = await db.select().from(s.gyms).where(eq(s.gyms.id, ctx.gymId));
  const p = activeProvider();
  return (<><h1>Ajustes</h1><p className="muted">{g?.name} · zona horaria {g?.timezone}</p>
    <h2 style={{ marginTop: "1.2rem" }}>Reglas de automatización</h2><SettingsForm s={parseSettings(g?.settings)} owner={ctx.role === "owner"} />
    <h2 style={{ marginTop: "1.5rem" }}>Seguridad</h2><PasswordForm />
    <h2 style={{ marginTop: "1.5rem" }}>Servicios conectados</h2>
    <div className="glass card"><div className="row between"><span>Generación de rutinas</span><span className={`badge ${p.isModel ? "ok" : "warn"}`}>{p.isModel ? `IA · ${p.id}` : "Reglas locales (sin IA)"}</span></div>
      {channels.map((c) => <div key={c.name} className="row between" style={{ marginTop: ".6rem" }}><span>{c.name === "push" ? "Notificaciones push" : "Correo electrónico"}</span><span className={`badge ${c.isConfigured() ? "ok" : "warn"}`}>{c.isConfigured() ? "Configurado" : "Pendiente de credenciales"}</span></div>)}
      <p className="small muted" style={{ marginBottom: 0 }}>Las credenciales se definen como variables de entorno en el servidor, nunca desde esta pantalla. Ver docs/ENVIRONMENT.md.</p></div></>);
}
