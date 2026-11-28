import { describe, expect, it } from "vitest";
import { EXERCISE_SEEDS } from "@/data/exercises";
import { animationSchema, poseAt, L } from "@/domain/animation";
import { validateAnimation } from "@/domain/biomech";

describe("biblioteca de ejercicios", () => {
  it("slugs únicos y campos técnicos completos", () => {
    expect(new Set(EXERCISE_SEEDS.map((e) => e.slug)).size).toBe(EXERCISE_SEEDS.length);
    for (const e of EXERCISE_SEEDS) {
      for (const f of [e.startPosition, e.execution, e.movementPath, e.endPosition]) expect(f.length).toBeGreaterThan(30);
      expect(e.commonErrors.length).toBeGreaterThanOrEqual(3); expect(e.tips.length).toBeGreaterThanOrEqual(2);
      expect(e.primaryMuscles.length).toBeGreaterThan(0);
    }
  });
  for (const e of EXERCISE_SEEDS) {
    it(`${e.slug}: animación válida y biomecánicamente coherente`, () => {
      animationSchema.parse(e.animation);
      expect(e.animation.durationMs).toBeGreaterThanOrEqual(3000); expect(e.animation.durationMs).toBeLessThanOrEqual(5000);
      expect(validateAnimation(e.animation)).toEqual([]);
    });
    it(`${e.slug}: los huesos conservan su longitud en todo el bucle`, () => {
      for (let i = 0; i < 40; i++) {
        const p = poseAt(e.animation, i / 40);
        const d = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
        expect(d(p.ankle, p.knee)).toBeCloseTo(L.shank, 6); expect(d(p.knee, p.hip)).toBeCloseTo(L.thigh, 6);
        expect(d(p.hip, p.shoulder)).toBeCloseTo(L.trunk, 6); expect(d(p.shoulder, p.elbow)).toBeCloseTo(L.ua, 6);
      }
    });
    it(`${e.slug}: el bucle es continuo (t=0 ≈ t=1)`, () => {
      const a = poseAt(e.animation, 0), b = poseAt(e.animation, 0.9999);
      expect(Math.hypot(a.wrist.x - b.wrist.x, a.wrist.y - b.wrist.y)).toBeLessThan(0.02);
    });
  }
  it("el validador detecta un error real (rodilla hiperflexionada y pies flotando)", () => {
    const bad = structuredClone(EXERCISE_SEEDS[0]!.animation); bad.anchor.y = 0.5;
    expect(validateAnimation(bad).map((i) => i.code)).toContain("feet_float");
    for (const k of bad.keyframes) { k.shank = 60; k.thigh = -110; }
    expect(validateAnimation(bad).map((i) => i.code)).toContain("knee_rom");
  });
});
