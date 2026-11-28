/**
 * Canales externos. Cada canal declara si está configurado; si no, no se encola nada
 * y las notificaciones siguen disponibles en el panel. No se inventan proveedores:
 * ver docs/NOTIFICATIONS.md para conectar Resend/SMTP y Web Push (VAPID).
 */
export type DeliveryPayload = { title: string; body: string; notificationId: string };
export interface Channel {
  name: "push" | "email";
  isConfigured(): boolean;
  send(p: DeliveryPayload): Promise<void>;
}

const emailChannel: Channel = {
  name: "email",
  isConfigured: () => !!(process.env.EMAIL_PROVIDER && process.env.EMAIL_API_KEY && process.env.EMAIL_FROM),
  async send() { throw new Error("Proveedor de correo aún no implementado: ver docs/NOTIFICATIONS.md"); },
};
const pushChannel: Channel = {
  name: "push",
  isConfigured: () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT),
  async send() { throw new Error("Web Push aún no implementado: ver docs/NOTIFICATIONS.md"); },
};
export const channels: Channel[] = [emailChannel, pushChannel];
