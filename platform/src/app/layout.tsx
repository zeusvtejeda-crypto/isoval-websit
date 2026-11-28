import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: { default: "Forma", template: "%s · Forma" }, description: "Plataforma de entrenamiento personal", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: [{ media: "(prefers-color-scheme: light)", color: "#eef1f6" }, { media: "(prefers-color-scheme: dark)", color: "#07090f" }] };

const themeScript = `try{var t=localStorage.getItem('forma-theme');if(t)document.documentElement.setAttribute('data-theme',t)}catch(e){}`;
export default function Root({ children }: { children: React.ReactNode }) {
  return (<html lang="es" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head><body>{children}</body></html>);
}
