import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { L, type Pose, type V2 } from "@/domain/animation";

/**
 * Retargeting de la pose sagital (ángulos validados) sobre un humanoide con esqueleto Mixamo.
 * Cada hueso se orienta hacia la dirección que dicta la pose (técnica "aim"), así la biomecánica sigue siendo la de animation.ts.
 * El modelo (public/models/humanoid.glb) es intercambiable por cualquier humanoide con huesos Mixamo.
 */
const A = new THREE.Vector3(), B = new THREE.Vector3(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion();

export function createHumanRig(gltf: GLTF) {
  const root = gltf.scene;
  root.rotation.y = Math.PI / 2; // el modelo mira +z; nuestra figura mira +x
  const bones = new Map<string, THREE.Bone>();
  root.traverse((o) => { if ((o as THREE.Bone).isBone) bones.set(o.name.replace(/^mixamorig:?/, ""), o as THREE.Bone); });
  const need = (n: string) => { const b = bones.get(n); if (!b) throw new Error(`Falta el hueso ${n}`); return b; };
  root.updateMatrixWorld(true);
  const wp = (n: string) => need(n).getWorldPosition(new THREE.Vector3());
  const legLen = wp("LeftUpLeg").distanceTo(wp("LeftLeg")) + wp("LeftLeg").distanceTo(wp("LeftFoot"));
  root.scale.multiplyScalar((L.shank + L.thigh) / legLen); // misma longitud de pierna que el esqueleto de la pose
  const rest = new Map([...bones.values()].map((b) => [b, b.quaternion.clone()]));
  const restHips = need("Hips").position.clone();
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.frustumCulled = false; m.castShadow = false; } });

  const aim = (name: string, child: string, dir: THREE.Vector3) => {
    const bone = need(name), c = need(child);
    bone.updateWorldMatrix(true, true);
    const cur = c.getWorldPosition(B).sub(bone.getWorldPosition(A)).normalize();
    Q1.setFromUnitVectors(cur, dir);
    bone.getWorldQuaternion(Q2); Q1.multiply(Q2); // rotación mundial deseada
    bone.parent!.getWorldQuaternion(Q2).invert();
    bone.quaternion.copy(Q2.multiply(Q1));
  };
  const v = (a: V2, b: V2, za = 0, zb = 0) => new THREE.Vector3(b.x - a.x, b.y - a.y, zb - za).normalize();
  const sides = [{ n: "Left", s: -1 }, { n: "Right", s: 1 }]; // tras girar +90° en Y, la izquierda del modelo queda en -z
  const hz = 0.09, sz = 0.2, fz = 0.1;

  return {
    root,
    apply(p: Pose, gz: number) {
      for (const [b, q] of rest) b.quaternion.copy(q);
      const hips = need("Hips");
      hips.parent!.updateWorldMatrix(true, false);
      hips.position.copy(hips.parent!.worldToLocal(new THREE.Vector3(p.hip.x, p.hip.y, 0)));
      void restHips;
      const trunk = v(p.hip, p.shoulder), neck = v(p.shoulder, p.head);
      aim("Hips", "Spine", trunk); aim("Spine", "Spine1", trunk); aim("Spine1", "Spine2", trunk); aim("Spine2", "Neck", trunk);
      aim("Neck", "Head", neck); aim("Head", "HeadTop_End", neck);
      for (const { n, s } of sides) {
        const thigh = v(p.hip, p.knee, s * hz, s * (fz * 0.8 + hz * 0.2)), shank = v(p.knee, p.ankle, s * (fz * 0.8 + hz * 0.2), s * fz);
        aim(`${n}UpLeg`, `${n}Leg`, thigh); aim(`${n}Leg`, `${n}Foot`, shank);
        aim(`${n}Foot`, `${n}ToeBase`, new THREE.Vector3(1, -0.4, 0).normalize());
        const upper = v(p.shoulder, p.elbow, s * sz, s * (sz + 0.03)), fore = v(p.elbow, p.wrist, s * (sz + 0.03), s * gz);
        aim(`${n}Arm`, `${n}ForeArm`, upper); aim(`${n}ForeArm`, `${n}Hand`, fore);
        if (bones.has(`${n}HandMiddle1`)) aim(`${n}Hand`, `${n}HandMiddle1`, fore);
      }
    },
  };
}
