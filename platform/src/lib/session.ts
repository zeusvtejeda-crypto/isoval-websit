import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ctxFromToken } from "@/server/services/auth";
import { env } from "./env";

export const COOKIE = "forma_session";
export async function setSessionCookie(token: string, expires: Date) {
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: env.isProd, path: "/", expires });
}
export async function clearSessionCookie() { (await cookies()).delete(COOKIE); }
export async function getCtx() { return ctxFromToken((await cookies()).get(COOKIE)?.value); }
export async function requireUser() {
  const c = await getCtx();
  if (!c) redirect("/login");
  return c;
}
