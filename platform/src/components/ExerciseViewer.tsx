"use client";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createHumanRig } from "./humanRig";
import { poseAt, type AnimationSpec, type Pose, type V2 } from "@/domain/animation";

type View = "side" | "front" | "oblique";
const LABEL: Record<View, string> = { side: "Lateral", front: "Frontal", oblique: "Oblicua" };

function bounds(spec: AnimationSpec) {
  let minX = 9, maxX = -9, minY = 9, maxY = -9;
  for (let i = 0; i < 24; i++) {
    const p = poseAt(spec, i / 24);
    for (const q of [p.ankle, p.knee, p.hip, p.shoulder, p.elbow, p.wrist, p.head, p.toe]) { minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y); }
  }
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, r: Math.max(maxX - minX, maxY - minY) / 2 + 0.35 };
}

export default function ExerciseViewer({ spec, name, compact = false, capture = false, view: forced }: { spec: AnimationSpec; name: string; compact?: boolean; capture?: boolean; view?: View }) {
  const host = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(forced ?? spec.views[0] ?? "side");
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [ok, setOk] = useState(true);
  const state = useRef({ view, playing, speed });
  state.current = { view, playing, speed };

  useEffect(() => {
    const el = host.current; if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: capture }); } catch { setOk(false); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = "width:100%;height:100%;display:block;border-radius:inherit";
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x445066, 1.05));
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(2, 4, 3); scene.add(key);
    const css = getComputedStyle(document.documentElement);
    const col = (v: string, d: string) => new THREE.Color(css.getPropertyValue(v).trim() || d);
    const bodyMat = new THREE.MeshStandardMaterial({ color: col("--accent", "#d7141f"), roughness: 0.55, metalness: 0.05 }); // camiseta
    const limbMat = new THREE.MeshStandardMaterial({ color: 0xd2996f, roughness: 0.62, metalness: 0 }); // piel
    const shortsMat = new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.7 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf1f1f1, roughness: 0.6 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x2b1b13, roughness: 0.8 });
    const propMat = new THREE.MeshStandardMaterial({ color: 0x8e8e93, roughness: 0.4, metalness: 0.7 });
    const plateMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3c, roughness: 0.6, metalness: 0.3, transparent: true, opacity: 0.38 });
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3c, roughness: 0.8 });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.2, 64), new THREE.MeshStandardMaterial({ color: col("--floor", "#dfe6ee"), roughness: 0.9, transparent: true, opacity: 0.55 }));
    floor.rotation.x = -Math.PI / 2; scene.add(floor);
    const b = bounds(spec); floor.position.x = b.cx;

    const geo = new THREE.CylinderGeometry(1, 1, 1, 16); const sph = new THREE.SphereGeometry(1, 20, 14); const box = new THREE.BoxGeometry(1, 1, 1);
    const extra: THREE.BufferGeometry[] = [];
    const limbs: THREE.Mesh[] = []; const joints: THREE.Mesh[] = [];
    const tap = (mat: THREE.Material, rTop: number, rBot: number) => { const g = new THREE.CylinderGeometry(rTop, rBot, 1, 22); extra.push(g); const m = new THREE.Mesh(g, mat); scene.add(m); limbs.push(m); return m; };
    const jnt = (mat: THREE.Material, r: number, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(sph, mat); m.scale.set(r * sx, r * sy, r * sz); scene.add(m); joints.push(m); return m; };
    // cuerpo con proporciones: miembros cónicos, torso aplanado, cuello, cabeza con cabello y nariz (marca el frente), manos y zapatos
    const shank = [0, 1].map(() => tap(limbMat, 0.058, 0.038)), thigh = [0, 1].map(() => tap(limbMat, 0.088, 0.06));
    const upper = [0, 1].map(() => tap(limbMat, 0.04, 0.052)), fore = [0, 1].map(() => tap(limbMat, 0.03, 0.04));
    const torso = tap(bodyMat, 0.105, 0.088); const neck = tap(limbMat, 0.042, 0.048);
    const pelvis = jnt(shortsMat, 0.1, 1.1, 1, 1.75);
    const knees = [0, 1].map(() => jnt(limbMat, 0.062)), elbows = [0, 1].map(() => jnt(limbMat, 0.043)), hands = [0, 1].map(() => jnt(limbMat, 0.04));
    const delts = [0, 1].map(() => jnt(bodyMat, 0.066)); const hipJ = [0, 1].map(() => jnt(shortsMat, 0.092));
    const shoes = [0, 1].map(() => { const m = new THREE.Mesh(box, shoeMat); m.scale.set(0.27, 0.085, 0.1); scene.add(m); return m; });
    const head = jnt(limbMat, 0.105, 1.05, 1.18, 0.95); const hair = jnt(hairMat, 0.108, 1.0, 1.0, 0.98); const nose = jnt(limbMat, 0.02);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.5, 12), propMat); bar.rotation.x = Math.PI / 2; scene.add(bar);
    const plates = [-1, 1].map((s) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 28), plateMat); m.rotation.x = Math.PI / 2; m.userData.s = s; scene.add(m); return m; });
    const dbs = [-1, 1].map((s) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 12), plateMat); m.rotation.x = Math.PI / 2; m.userData.s = s; scene.add(m); return m; });
    const hasBar = spec.props.some((p) => p.type === "barbell"), hasDb = spec.props.some((p) => p.type === "dumbbell");
    bar.visible = hasBar; plates.forEach((p) => (p.visible = hasBar)); dbs.forEach((d) => (d.visible = hasDb));
    for (const p of spec.props) {
      if (p.type === "bench") { const m = new THREE.Mesh(new THREE.BoxGeometry(p.length, 0.1, 0.3), benchMat); m.position.set(p.x + p.length / 2 - 0.2, p.y - 0.05, 0); scene.add(m); const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, p.y - 0.1, 0.28), benchMat); leg.position.set(p.x + p.length / 2 - 0.2, (p.y - 0.1) / 2, 0); scene.add(leg); }
      if (p.type === "pullbar") { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.3, 12), propMat); m.rotation.x = Math.PI / 2; m.position.set(p.x, p.y, 0); scene.add(m); [-0.65, 0.65].forEach((z) => { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, p.y + 0.2, 8), propMat); post.position.set(p.x - 0.0, (p.y + 0.2) / 2 - 0.1, z); scene.add(post); }); }
    }
    const set = (m: THREE.Mesh, a: THREE.Vector3, c: THREE.Vector3, sx = 1, sz = 1) => {
      const d = c.clone().sub(a); const l = Math.max(d.length(), 1e-4);
      m.position.copy(a).addScaledVector(d, 0.5); m.scale.set(sx, l, sz); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    };
    const V = (q: V2, z: number) => new THREE.Vector3(q.x, q.y, z);
    const draw = (p: Pose) => {
      const hz = 0.09, sz = 0.2, fz = 0.1, gz = hasBar ? 0.27 : 0.2;
      [-1, 1].forEach((s, k) => {
        const ank = V(p.ankle, s * fz), kn = V(p.knee, s * (fz * 0.8 + hz * 0.2)), hp = V(p.hip, s * hz);
        set(shank[k]!, ank, kn); set(thigh[k]!, kn, hp); knees[k]!.position.copy(kn); hipJ[k]!.position.copy(hp);
        shoes[k]!.position.set(p.ankle.x + 0.065, p.ankle.y - 0.045, s * fz);
        const sh = V(p.shoulder, s * sz), el = V(p.elbow, s * (sz + 0.03)), wr = V(p.wrist, s * gz);
        set(upper[k]!, sh, el); set(fore[k]!, el, wr); elbows[k]!.position.copy(el); hands[k]!.position.copy(wr); delts[k]!.position.copy(sh);
      });
      set(torso, V(p.hip, 0), V(p.shoulder, 0), 0.78, 1.55);
      pelvis.position.set(p.hip.x, p.hip.y, 0);
      set(neck, V(p.shoulder, 0), V(p.head, 0));
      head.position.set(p.head.x, p.head.y, 0);
      const tr = new THREE.Vector2(p.head.x - p.shoulder.x, p.head.y - p.shoulder.y).normalize(); // dirección del cuello
      const fwd = new THREE.Vector2(tr.y, -tr.x); // perpendicular: hacia donde mira (+x en postura de pie)
      hair.position.set(p.head.x - fwd.x * 0.028 + tr.x * 0.018, p.head.y - fwd.y * 0.028 + tr.y * 0.018, 0);
      nose.position.set(p.head.x + fwd.x * 0.105, p.head.y + fwd.y * 0.105 - 0.005, 0);
      bar.position.set(p.wrist.x, p.wrist.y, 0); plates.forEach((pl) => pl.position.set(p.wrist.x, p.wrist.y, (pl.userData.s as number) * 0.62));
      dbs.forEach((d) => d.position.set(p.wrist.x, p.wrist.y, (d.userData.s as number) * gz));
    };

    // Humanoide realista (si carga); mientras tanto o si falla, queda el cuerpo procedural.
    let rig: ReturnType<typeof createHumanRig> | null = null; let alive = true; let lastPose: Pose | null = null;
    new GLTFLoader().loadAsync("/models/humanoid.glb").then((g) => {
      if (!alive) return;
      rig = createHumanRig(g); scene.add(rig.root);
      [...limbs, ...joints, ...shoes].forEach((m) => { m.visible = false; });
      (window as unknown as { __ready?: boolean }).__ready = true;
      if (lastPose) { rig.apply(lastPose, hasBar ? 0.27 : 0.2); renderer.render(scene, cam); }
    }).catch(() => { (window as unknown as { __ready?: boolean }).__ready = true; });
    const poseHuman = (p: Pose) => { lastPose = p; rig?.apply(p, hasBar ? 0.27 : 0.2); };

    const place = () => {
      const v = state.current.view; const dist = b.r / Math.tan((cam.fov * Math.PI) / 360) * 1.05;
      const ang = v === "side" ? 0 : v === "front" ? Math.PI / 2 : Math.PI / 4;
      cam.position.set(b.cx + Math.sin(ang) * dist, b.cy + b.r * 0.15, Math.cos(ang) * dist); cam.lookAt(b.cx, b.cy, 0);
    };
    const resize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); place(); };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();

    let raf = 0, t = 0, last = performance.now(), visible = true;
    const io = new IntersectionObserver((e) => { visible = !!e[0]?.isIntersecting; }, { threshold: 0.01 }); io.observe(el);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) state.current.playing = false;
    let lastView = state.current.view;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = now - last; last = now;
      if (!visible || document.hidden) return;
      if (state.current.playing) t = (t + (dt * state.current.speed) / spec.durationMs) % 1;
      if (lastView !== state.current.view) { lastView = state.current.view; place(); }
      { const pz = poseAt(spec, t); draw(pz); poseHuman(pz); renderer.render(scene, cam); }
    };
    raf = requestAnimationFrame(loop);
    (el as HTMLElement & { __seek?: (u: number) => void }).__seek = (u) => { t = u; };
    if (capture) { state.current.playing = false; (window as unknown as { __setT: (u: number) => void }).__setT = (u) => { t = u; const pz = poseAt(spec, t); draw(pz); poseHuman(pz); renderer.render(scene, cam); }; }
    return () => {
      alive = false; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); renderer.dispose();
      [geo, sph, box, ...extra, bodyMat, limbMat, shortsMat, shoeMat, hairMat, propMat, plateMat, benchMat].forEach((x) => x.dispose());
      scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry && m.geometry !== geo && m.geometry !== sph) m.geometry.dispose(); });
      renderer.domElement.remove();
    };
  }, [spec]);

  if (!ok) return <div className="viewer-fallback">Tu dispositivo no admite gráficos 3D (WebGL). Consulta las instrucciones técnicas.</div>;
  if (capture) return <div ref={host} id="capture" style={{ width: "100%", height: "100%" }} />;
  return (
    <div className={`viewer ${compact ? "viewer-compact" : ""}`}>
      <div ref={host} className="viewer-canvas" role="img" aria-label={`Animación 3D en bucle: ${name}`} />
      <div className="viewer-controls">
        <div className="seg" role="group" aria-label="Vista">
          {spec.views.map((v) => <button key={v} className={view === v ? "on" : ""} onClick={() => setView(v)}>{LABEL[v]}</button>)}
        </div>
        <button className="icon-btn" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pausar" : "Reproducir"}>{playing ? "❚❚" : "▶"}</button>
        {!compact && <div className="seg" role="group" aria-label="Velocidad">{[0.5, 1].map((s) => <button key={s} className={speed === s ? "on" : ""} onClick={() => setSpeed(s)}>{s}×</button>)}</div>}
      </div>
    </div>
  );
}
