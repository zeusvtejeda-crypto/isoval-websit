import { notFound } from "next/navigation";
import { clientByToken } from "@/server/services/clients";
import { thread } from "@/server/services/messages";
import ClientMessages from "@/components/ClientMessages";
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params; const c = await clientByToken(token); if (!c) notFound();
  return <><h1>Mensajes</h1><ClientMessages token={token} thread={await thread(c.gymId, c.id, "client")} /></>;
}
