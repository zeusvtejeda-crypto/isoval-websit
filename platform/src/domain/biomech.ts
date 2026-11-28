/**
 * Revisión biomecánica automática de una animación. NO sustituye la revisión de un entrenador
 * (reviewStatus='reviewed'), pero evita errores objetivos: articulaciones fuera de rango, pies
 * flotando, barra fuera del centro del pie, destinos de mano inalcanzables.
 */
import { AnimationSpec, L, flexion, poseAt } from "./animation";

export const ROM = { knee: [-3, 150], hip: [-10, 140], elbow: [-3, 160] } as const;
export type Issue = { t: number; code: string; message: string };

export function validateAnimation(spec: AnimationSpec, samples = 60): Issue[] {
  const issues: Issue[] = [];
  const seen = new Set<string>();
  const push = (t: number, code: string, message: string) => { if (!seen.has(code)) { seen.add(code); issues.push({ t, code, message }); } };
  const midfootX = spec.anchor.joint === "ankle" ? spec.anchor.x + (L.toe - L.heel) / 2 : null;
  const hasBar = spec.props.some((p) => p.type === "barbell");
  for (let i = 0; i < samples; i++) {
    const t = i / samples;
    const p = poseAt(spec, t);
    const knee = flexion(p.knee, p.ankle, p.hip);
    const hip = flexion(p.hip, p.shoulder, p.knee);
    const elbow = flexion(p.elbow, p.shoulder, p.wrist);
    if (knee < ROM.knee[0] || knee > ROM.knee[1]) push(t, "knee_rom", `Flexión de rodilla ${knee.toFixed(0)}° fuera de rango`);
    if (hip < ROM.hip[0] || hip > ROM.hip[1]) push(t, "hip_rom", `Flexión de cadera ${hip.toFixed(0)}° fuera de rango`);
    if (!spec.checks.skipElbowRom && (elbow < ROM.elbow[0] || elbow > ROM.elbow[1])) push(t, "elbow_rom", `Flexión de codo ${elbow.toFixed(0)}° fuera de rango`);
    if (p.reachGap > 0.01) push(t, "reach", `La mano no alcanza su destino (${(p.reachGap * 100).toFixed(0)} cm)`);
    if (spec.checks.feetGrounded) {
      const floor = L.ankleH;
      if (Math.abs(p.ankle.y - floor) > 0.035) push(t, "feet_float", `Tobillo a ${(p.ankle.y * 100).toFixed(0)} cm del piso (esperado ${(floor * 100).toFixed(0)})`);
    }
    if (p.ankle.y - L.ankleH < -0.01 || p.knee.y < 0 || p.hip.y < 0.1) push(t, "below_floor", "El cuerpo atraviesa el piso");
    if (spec.checks.barOverMidfoot && hasBar && midfootX != null) {
      if (Math.abs(p.wrist.x - midfootX) > 0.09) push(t, "bar_balance", `Barra a ${(Math.abs(p.wrist.x - midfootX) * 100).toFixed(0)} cm del medio pie`);
    }
  }
  return issues;
}
