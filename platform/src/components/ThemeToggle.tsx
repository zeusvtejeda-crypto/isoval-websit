"use client";
export default function ThemeToggle() {
  const toggle = () => {
    const el = document.documentElement;
    const cur = el.getAttribute("data-theme") ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const next = cur === "dark" ? "light" : "dark";
    el.setAttribute("data-theme", next);
    try { localStorage.setItem("forma-theme", next); } catch { /* modo privado */ }
  };
  return <button className="btn ghost sm" onClick={toggle} aria-label="Cambiar entre modo claro y oscuro">◐ Tema</button>;
}
