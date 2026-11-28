import { requireUser } from "@/lib/session";
import { dashboard } from "@/server/services/reports";
import LiveDashboard from "@/components/LiveDashboard";
export const metadata = { title: "Panel" };
export default async function Page() {
  const ctx = await requireUser();
  const d = JSON.parse(JSON.stringify(await dashboard(ctx)));
  return <LiveDashboard initial={d} />;
}
