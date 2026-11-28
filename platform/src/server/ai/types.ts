import { z } from "zod";
export const proposalSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(2000).default(""),
  rationale: z.string().max(3000).default(""),
  warnings: z.array(z.string().max(300)).max(10).default([]),
  days: z.array(z.object({
    name: z.string().min(1).max(80),
    exercises: z.array(z.object({
      slug: z.string().min(1),
      sets: z.number().int().min(1).max(12),
      repsMin: z.number().int().min(1).max(100),
      repsMax: z.number().int().min(1).max(100),
      restSec: z.number().int().min(0).max(600),
      notes: z.string().max(500).default(""),
    })).min(1).max(12),
  })).min(1).max(7),
});
export type Proposal = z.infer<typeof proposalSchema>;

export type CatalogItem = { slug: string; name: string; muscleGroup: string; primaryMuscles: string[]; equipment: string };
/** Solo datos no identificables: nunca nombre, correo ni teléfono del cliente. */
export type ClientContext = { experience: "beginner" | "intermediate" | "advanced"; goals: string; restrictions: string } | null;
export interface AIProvider {
  readonly id: string;
  /** true si el resultado proviene de un modelo de IA (false = generador local por reglas). */
  readonly isModel: boolean;
  generate(input: { prompt: string; catalog: CatalogItem[]; client: ClientContext }): Promise<Proposal>;
}
