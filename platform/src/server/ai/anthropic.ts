import { proposalSchema, type AIProvider } from "./types";

/**
 * Proveedor Anthropic (Messages API). Solo se activa si AI_PROVIDER=anthropic y hay ANTHROPIC_API_KEY.
 * La clave nunca se registra. La salida se valida con zod y los slugs se verifican contra la biblioteca.
 */
export const anthropicProvider = (): AIProvider => ({
  id: "anthropic", isModel: true,
  async generate({ prompt, catalog, client }) {
    const key = process.env.ANTHROPIC_API_KEY; const model = process.env.AI_MODEL;
    if (!key || !model) throw new Error("Falta ANTHROPIC_API_KEY o AI_MODEL");
    const system = [
      "Eres un asistente de programación de entrenamiento para entrenadores personales.",
      "Responde SOLO con un objeto JSON válido (sin texto adicional) con la forma:",
      '{"name":string,"description":string,"rationale":string,"warnings":string[],"days":[{"name":string,"exercises":[{"slug":string,"sets":int,"repsMin":int,"repsMax":int,"restSec":int,"notes":string}]}]}',
      "Usa EXCLUSIVAMENTE ejercicios del catálogo (campo slug). No inventes ejercicios. Respeta restricciones y objetivos.",
      "Es una propuesta que un entrenador revisará: señala en warnings cualquier duda.",
    ].join("\n");
    const user = JSON.stringify({ solicitud: prompt, cliente: client, catalogo: catalog });
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, max_tokens: 4000, system, messages: [{ role: "user", content: user }] }),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) throw new Error(`Proveedor de IA respondió ${res.status}`);
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    const text = data.content?.find((c) => c.type === "text")?.text ?? "";
    const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
    return proposalSchema.parse(JSON.parse(json));
  },
});
