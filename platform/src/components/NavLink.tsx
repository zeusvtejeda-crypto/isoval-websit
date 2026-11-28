"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
export default function NavLink({ href, icon, badge, children }: { href: string; icon: string; badge?: number; children: React.ReactNode }) {
  const p = usePathname(); const on = p === href || p.startsWith(href + "/");
  return <Link href={href} aria-current={on ? "page" : undefined}><span aria-hidden>{icon}</span>{children}{badge ? <span className="dot" aria-label={`${badge} sin leer`}>{badge > 99 ? "99+" : badge}</span> : null}</Link>;
}
