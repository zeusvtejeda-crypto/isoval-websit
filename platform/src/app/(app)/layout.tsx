import Link from "next/link";
import { requireUser } from "@/lib/session";
import { unreadCount } from "@/server/services/notifications";
import { logoutAction } from "../actions";
import ThemeToggle from "@/components/ThemeToggle";
import NavLink from "@/components/NavLink";

export const dynamic = "force-dynamic";
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireUser();
  const unread = await unreadCount(ctx);
  return (
    <div className="shell">
      <aside className="side glass">
        <Link href="/dashboard" className="brand" style={{ textDecoration: "none" }}>Forma</Link>
        <nav className="nav" aria-label="Principal">
          <NavLink href="/dashboard" icon="◎">Panel</NavLink>
          <NavLink href="/clients" icon="☺">Clientes</NavLink>
          <NavLink href="/routines" icon="☰">Rutinas</NavLink>
          <NavLink href="/exercises" icon="⬡">Ejercicios</NavLink>
          <NavLink href="/attendance" icon="✓">Asistencia</NavLink>
          <NavLink href="/notifications" icon="◔" badge={unread}>Alertas</NavLink>
          <NavLink href="/settings" icon="⚙">Ajustes</NavLink>
        </nav>
        <div className="side-foot">
          <div className="small muted" style={{ padding: "0 .6rem .5rem" }}>{ctx.name}</div>
          <div className="row"><ThemeToggle /><form action={logoutAction}><button className="btn ghost sm">Salir</button></form></div>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
