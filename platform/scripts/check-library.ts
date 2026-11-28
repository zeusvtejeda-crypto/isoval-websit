import { EXERCISE_SEEDS } from "../src/data/exercises";
import { animationSchema, flexion, poseAt } from "../src/domain/animation";
import { validateAnimation } from "../src/domain/biomech";
let bad = 0;
for (const e of EXERCISE_SEEDS) {
  animationSchema.parse(e.animation);
  const issues = validateAnimation(e.animation);
  const f = (t: number) => { const p = poseAt(e.animation, t); return `kneeFlex=${flexion(p.knee, p.ankle, p.hip).toFixed(0)} hipFlex=${flexion(p.hip, p.shoulder, p.knee).toFixed(0)} elbowFlex=${flexion(p.elbow, p.shoulder, p.wrist).toFixed(0)} wrist=(${p.wrist.x.toFixed(2)},${p.wrist.y.toFixed(2)}) hip=(${p.hip.x.toFixed(2)},${p.hip.y.toFixed(2)}) ankleY=${p.ankle.y.toFixed(2)}`; };
  console.log(`\n${e.slug}: ${issues.length ? "FALLA" : "ok"}`);
  for (const t of [0, 0.25, 0.45, 0.6]) console.log("  t=" + t, f(t));
  for (const i of issues) console.log("   !", i.code, i.t.toFixed(2), i.message);
  bad += issues.length;
}
process.exit(bad ? 1 : 0);
