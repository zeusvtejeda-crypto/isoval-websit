import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { clientByToken } from "@/server/services/clients";
import ClientTabs from "@/components/ClientTabs";
import ThemeToggle from "@/components/ThemeToggle";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Mi entrenamiento", robots: { index: false, follow: false } };
export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ token: string }> }) {
  const { token } = await params; const c = await clientByToken(token); if (!c) notFound();
  return (<div className="capp"><div className="row between" style={{ marginBottom: "1rem" }}><div className="brand" style={{ padding: 0 }}>Forma</div><ThemeToggle /></div>{children}<ClientTabs base={`/c/${token}`} /></div>);
}
