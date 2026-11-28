import type { AIProvider, CatalogItem, Proposal } from "./types";

const NUM: Record<string, number> = { un: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 };
const GROUP_KEYS: Record<string, string> = { espalda: "Espalda", hombro: "Hombros", hombros: "Hombros", pecho: "Pecho", pierna: "Piernas", piernas: "Piernas", brazo: "Brazos", brazos: "Brazos", biceps: "Brazos", bíceps: "Brazos" };

/**
 * Generador local por reglas (NO es IA). Sirve como respaldo cuando no hay proveedor configurado y como
 * referencia en pruebas. Interpreta días/semana, objetivo, nivel y grupos prioritarios del texto.
 */
export const rulesProvider: AIProvider = {
  id: "rules", isModel: false,
  async generate({ prompt, catalog, client }): Promise<Proposal> {
    const p = prompt.toLowerCase();
    const dm = p.match(/(\d)\s*d[ií]as?/) ?? p.match(/(un|uno|dos|tres|cuatro|cinco|seis)\s+d[ií]as?/);
    const days = Math.min(6, Math.max(2, dm ? (NUM[dm[1]!] ?? Number(dm[1])) : 3));
    const strength = /fuerza/.test(p); const hyper = /hipertrofia|masa|volumen/.test(p) || !strength;
    const level = /principiante|novato/.test(p) ? "beginner" : /avanzad/.test(p) ? "advanced" : /intermedi/.test(p) ? "intermediate" : client?.experience ?? "beginner";
    const prio = [...new Set(Object.entries(GROUP_KEYS).filter(([k]) => p.includes(k)).map(([, g]) => g))];
    const byGroup = (g: string) => catalog.filter((c) => c.muscleGroup === g);
    const pick = (g: string, i: number) => { const l = byGroup(g); return l.length ? l[i % l.length] : undefined; };
    const volume = level === "beginner" ? 2 : level === "intermediate" ? 3 : 4;
    const [repsMin, repsMax, rest] = strength ? [3, 6, 150] : [8, 12, 90];
    const templates: string[][] = [["Pecho", "Hombros", "Brazos"], ["Piernas", "Espalda"], ["Espalda", "Hombros", "Brazos"], ["Piernas", "Pecho"], ["Espalda", "Hombros"], ["Piernas", "Brazos"]];
    const warnings: string[] = [];
    const out = Array.from({ length: days }, (_, d) => {
      const groups = [...templates[d % templates.length]!];
      for (const g of prio) if (!groups.includes(g)) groups.push(g); // refuerza grupos prioritarios
      const ex: Proposal["days"][number]["exercises"] = [];
      for (const g of groups) {
        const n = prio.includes(g) ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const c = pick(g, d + i);
          if (c && !ex.some((e) => e.slug === c.slug)) ex.push({ slug: c.slug, sets: prio.includes(g) ? volume + 1 : volume, repsMin, repsMax, restSec: rest, notes: "" });
        }
      }
      return { name: `Día ${d + 1} · ${groups.slice(0, 2).join(" + ")}`, exercises: ex.length ? ex : [{ slug: catalog[0]!.slug, sets: volume, repsMin, repsMax, restSec: rest, notes: "" }] };
    });
    if (client?.restrictions) warnings.push(`Revisa las restricciones del cliente antes de asignar: "${client.restrictions.slice(0, 120)}"`);
    warnings.push("Generado por reglas locales (sin modelo de IA). Revisa y ajusta cada ejercicio.");
    return {
      name: `${strength ? "Fuerza" : "Hipertrofia"} ${days} días`, description: `Rutina de ${days} días, nivel ${level}.`,
      rationale: `Distribución por grupos musculares con ${volume} series por ejercicio y ${repsMin}-${repsMax} repeticiones.${prio.length ? ` Prioridad: ${prio.join(", ")}.` : ""}`,
      warnings, days: out,
    };
  },
};
export type { CatalogItem };
