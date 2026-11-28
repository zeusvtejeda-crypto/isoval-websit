import ClientForm from "@/components/ClientForm";
import { createClientAction } from "@/app/actions";
export const metadata = { title: "Nuevo cliente" };
export default function Page() { return (<><h1>Nuevo cliente</h1><p className="muted">Al crearlo se genera su enlace privado de acceso.</p><ClientForm action={createClientAction} submitLabel="Crear cliente" /></>); }
