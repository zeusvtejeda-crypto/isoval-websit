/**
 * Modelo de animación de ejercicios (v1): cinemática en el plano sagital.
 *
 * - Los ángulos son ABSOLUTOS, en grados, medidos desde la vertical hacia arriba y positivos hacia
 *   adelante (+x). dir(φ) = (sin φ, cos φ).  φ=0 arriba, 90 adelante, 180 abajo, -90 atrás.
 *     shank : tobillo → rodilla      thigh : rodilla → cadera
 *     trunk : cadera  → hombro       arm.ua: hombro → codo      arm.fa: codo → muñeca
 * - Las longitudes de segmento son fijas (cuerpo de ~1.75 m) => ningún hueso "se estira".
 * - Las manos pueden darse como destino (hand) y el brazo se resuelve por IK de 2 huesos: así la trayectoria
 *   de la barra queda explícita y revisable.
 * - El render 3D (Three.js) solo duplica las extremidades en z (izq/der) para que cualquier vista sea 3D real.
 *
 * Limitación v1: movimientos en el plano frontal (elevaciones laterales, aperturas) requieren un
 * modelo frontal y quedan fuera hasta la v2 (ver docs/EXERCISE_LIBRARY.md).
 */
import { z } from "zod";

export const L = { shank: 0.43, thigh: 0.43, trunk: 0.5, ua: 0.31, fa: 0.35, head: 0.2, heel: 0.07, toe: 0.2, ankleH: 0.08 } as const;

export type V2 = { x: number; y: number };
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
export const dir = (phi: number): V2 => ({ x: Math.sin(rad(phi)), y: Math.cos(rad(phi)) });
const add = (a: V2, b: V2, k = 1): V2 => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const sub = (a: V2, b: V2): V2 => ({ x: a.x - b.x, y: a.y - b.y });
const len = (a: V2) => Math.hypot(a.x, a.y);
const phiOf = (v: V2) => deg(Math.atan2(v.x, v.y));

const v2 = z.object({ x: z.number(), y: z.number() });
export const keyframeSchema = z.object({
  t: z.number().min(0).max(1),
  shank: z.number(), thigh: z.number(), trunk: z.number(),
  arm: z.object({ ua: z.number(), fa: z.number() }).optional(),
  /** Destino de la mano (mundo). side: lado hacia el que se dobla el codo (+1 adelante/arriba, -1 atrás/abajo). */
  hand: v2.extend({ side: z.union([z.literal(1), z.literal(-1)]).default(1) }).optional(),
  /** Solo anchor=wrist: posición del hombro (mundo); el brazo se resuelve por IK desde la mano fija. */
  shoulder: v2.optional(),
});
export const propSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("barbell"), plates: z.number().default(1) }), // sujeta a las manos
  z.object({ type: z.literal("dumbbell") }), // una por mano
  z.object({ type: z.literal("bench"), x: z.number(), y: z.number(), length: z.number().default(1.2), tilt: z.number().default(0) }),
  z.object({ type: z.literal("pullbar"), x: z.number(), y: z.number() }),
  z.object({ type: z.literal("cable"), x: z.number(), y: z.number() }), // línea fija -> manos
  z.object({ type: z.literal("seat"), x: z.number(), y: z.number() }),
]);
export const animationSchema = z.object({
  version: z.literal(1),
  durationMs: z.number().min(3000).max(5000),
  anchor: z.object({ joint: z.enum(["ankle", "hip", "wrist"]), x: z.number(), y: z.number() }),
  keyframes: z.array(keyframeSchema).min(3),
  props: z.array(propSchema).default([]),
  views: z.array(z.enum(["side", "front", "oblique"])).min(1),
  /** Reglas de revisión biomecánica a aplicar (ver biomech.ts). */
  checks: z.object({
    feetGrounded: z.boolean().default(true),
    barOverMidfoot: z.boolean().default(false),
    /** Brazos abducidos (p. ej. sentadilla trasera): la flexión de codo proyectada al plano sagital no es la real. */
    skipElbowRom: z.boolean().default(false),
  }).default({ feetGrounded: true, barOverMidfoot: false, skipElbowRom: false }),
});
export type Keyframe = z.infer<typeof keyframeSchema>;
export type AnimationSpec = z.infer<typeof animationSchema>;

export type Pose = {
  ankle: V2; knee: V2; hip: V2; shoulder: V2; elbow: V2; wrist: V2; head: V2; toe: V2; heel: V2;
  /** Distancia que faltó para alcanzar el destino de la mano (m). 0 = alcanzable. */
  reachGap: number;
};

/** IK de 2 huesos en el plano: devuelve el codo para ir de s a h. */
function ik2(s: V2, h: V2, l1: number, l2: number, side: 1 | -1) {
  const d0 = len(sub(h, s));
  const d = Math.min(Math.max(d0, Math.abs(l1 - l2) + 1e-4), l1 + l2 - 1e-4);
  const a = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const base = phiOf(sub(h, s));
  const ua = base + side * deg(a);
  const elbow = add(s, dir(ua), l1);
  return { elbow, gap: Math.max(0, d0 - (l1 + l2)) };
}

/** Pose para un conjunto de ángulos/destinos ya interpolados. */
export function solvePose(anchor: AnimationSpec["anchor"], k: Omit<Keyframe, "t">): Pose {
  const A: V2 = { x: anchor.x, y: anchor.y };
  let ankle: V2, knee: V2, hip: V2, shoulder: V2, elbow: V2, wrist: V2, gap = 0;
  const armFrom = (s: V2) => {
    if (k.hand) { const r = ik2(s, k.hand, L.ua, L.fa, k.hand.side ?? 1); gap = r.gap; return { elbow: r.elbow, wrist: add(r.elbow, dir(phiOf(sub(k.hand, r.elbow))), L.fa) }; }
    const ua = k.arm?.ua ?? 180, fa = k.arm?.fa ?? 180;
    const e = add(s, dir(ua), L.ua);
    return { elbow: e, wrist: add(e, dir(fa), L.fa) };
  };
  if (anchor.joint === "ankle") {
    ankle = A; knee = add(ankle, dir(k.shank), L.shank); hip = add(knee, dir(k.thigh), L.thigh); shoulder = add(hip, dir(k.trunk), L.trunk);
    ({ elbow, wrist } = armFrom(shoulder));
  } else if (anchor.joint === "hip") {
    hip = A; knee = sub(hip, { x: dir(k.thigh).x * L.thigh, y: dir(k.thigh).y * L.thigh }); ankle = sub(knee, { x: dir(k.shank).x * L.shank, y: dir(k.shank).y * L.shank });
    shoulder = add(hip, dir(k.trunk), L.trunk);
    ({ elbow, wrist } = armFrom(shoulder));
  } else {
    // wrist anchor: mano fija en la barra; hombro dado; codo por IK; el cuerpo cuelga del hombro.
    wrist = A; shoulder = k.shoulder ?? { x: A.x, y: A.y - L.ua - L.fa };
    const r = ik2(shoulder, wrist, L.ua, L.fa, k.hand?.side ?? -1); elbow = r.elbow; gap = r.gap;
    hip = sub(shoulder, { x: dir(k.trunk).x * L.trunk, y: dir(k.trunk).y * L.trunk });
    knee = sub(hip, { x: dir(k.thigh).x * L.thigh, y: dir(k.thigh).y * L.thigh });
    ankle = sub(knee, { x: dir(k.shank).x * L.shank, y: dir(k.shank).y * L.shank });
  }
  const head = add(shoulder, dir(k.trunk), L.head + 0.08);
  // pie: se orienta hacia adelante (+x); en dorsiflexión sigue la tibia solo si el pie está apoyado (aprox.)
  const toe = add(ankle, { x: L.toe, y: -L.ankleH + 0.0 });
  const heel = add(ankle, { x: -L.heel, y: -L.ankleH });
  return { ankle, knee, hip, shoulder, elbow, wrist, head, toe, heel, reachGap: gap };
}

const ease = (u: number) => (1 - Math.cos(Math.PI * u)) / 2;
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/** Interpola de forma cíclica (t en [0,1)); el último keyframe vuelve al primero. */
export function interpolate(keys: Keyframe[], t: number): Omit<Keyframe, "t"> {
  const ks = [...keys].sort((a, b) => a.t - b.t);
  const tt = ((t % 1) + 1) % 1;
  let i = ks.findIndex((k) => k.t > tt) - 1;
  if (i < -1) i = ks.length - 1; // tt después del último
  if (i < 0) i = ks.length - 1;
  const a = ks[i]!; const b = ks[(i + 1) % ks.length]!;
  const span = ((b.t - a.t) + 1) % 1 || 1;
  const u = ease((((tt - a.t) + 1) % 1) / span);
  const out: Omit<Keyframe, "t"> = { shank: lerp(a.shank, b.shank, u), thigh: lerp(a.thigh, b.thigh, u), trunk: lerp(a.trunk, b.trunk, u) };
  if (a.arm && b.arm) out.arm = { ua: lerp(a.arm.ua, b.arm.ua, u), fa: lerp(a.arm.fa, b.arm.fa, u) };
  if (a.hand && b.hand) out.hand = { x: lerp(a.hand.x, b.hand.x, u), y: lerp(a.hand.y, b.hand.y, u), side: a.hand.side };
  if (a.shoulder && b.shoulder) out.shoulder = { x: lerp(a.shoulder.x, b.shoulder.x, u), y: lerp(a.shoulder.y, b.shoulder.y, u) };
  return out;
}
export const poseAt = (spec: AnimationSpec, t: number) => solvePose(spec.anchor, interpolate(spec.keyframes, t));

/** Ángulo interior de flexión (0 = extendido) entre dos segmentos que parten de la articulación j. */
export const flexion = (j: V2, a: V2, b: V2) => {
  const va = sub(a, j), vb = sub(b, j);
  const c = (va.x * vb.x + va.y * vb.y) / (len(va) * len(vb));
  return 180 - deg(Math.acos(Math.min(1, Math.max(-1, c))));
};
