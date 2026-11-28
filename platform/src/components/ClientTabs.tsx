"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
export default function ClientTabs({ base }: { base: string }) {
  const p = usePathname();
  const tabs = [{ href: base, i: "◎", l: "Hoy" }, { href: `${base}/history`, i: "☰", l: "Historial" }, { href: `${base}/progress`, i: "↗", l: "Progreso" }, { href: `${base}/messages`, i: "✉", l: "Mensajes" }];
  return <nav className="tabbar glass" aria-label="Secciones">{tabs.map((t) => <Link key={t.href} href={t.href} aria-current={p === t.href ? "page" : undefined}><span aria-hidden>{t.i}</span>{t.l}</Link>)}</nav>;
}
