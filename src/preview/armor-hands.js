// 用模型自己的手：每根手指照 MediaPipe 的 21 點彎曲。權重由 scripts/armor-hand-skin.mjs 烘進模型檔。
import * as T from 'three';

const V = (x, y, z) => new T.Vector3(x, y, z);
const clamp = T.MathUtils.clamp;
// 原始骨架的關節位置（公尺，左手；右手 x 變號）：拇指、食指、中指、無名指、小指各三節
const WRIST = [.601, 1.106, -.049];
const JOINTS = [
  [.613, 1.071, .002], [.640, 1.032, .026], [.668, .992, .050],
  [.714, 1.051, -.004], [.753, 1.009, -.012], [.778, .981, -.017],
  [.715, 1.061, -.041], [.754, 1.014, -.049], [.782, .980, -.054],
  [.702, 1.060, -.079], [.739, 1.012, -.088], [.763, .981, -.094],
  [.679, 1.050, -.108], [.708, 1.012, -.118], [.726, .987, -.124],
];

// 手掌座標系：u＝手腕→中指根，v＝食指根→小指根（去掉 u 的分量），n＝兩者外積
function frame(w, index, middle, pinky) {
  const u = middle.clone().sub(w).normalize();
  const v = pinky.clone().sub(index);
  v.addScaledVector(u, -v.dot(u)).normalize();
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(u, v, u.clone().cross(v)));
}

// 回傳 16 個矩陣（模型原始座標 → 畫面座標）：0 手掌、1～15 手指。points＝21 個畫面座標
export function handMatrices(side, points) {
  const flip = (a) => V(a[0] * side, a[1], a[2]);
  const wrist = flip(WRIST), rest = JOINTS.map(flip), p = points;
  const at = (i) => rest[(i - 1) / 4 * 3]; // MediaPipe 指根編號 → 骨架指根
  const palm = frame(p[0], p[5], p[9], p[17]).multiply(frame(wrist, at(5), at(9), at(17)).invert());
  const length = p[0].distanceTo(p[9]) / wrist.distanceTo(at(9));
  const width = p[5].distanceTo(p[17]) / at(5).distanceTo(at(17));
  const size = 1.05 * (length * .6 + clamp(width, length * .75, length * 1.35) * .4);
  const matrix = (from, to, q, s = size) => new T.Matrix4().compose(to, q, V(s, s, s))
    .multiply(new T.Matrix4().makeTranslation(-from.x, -from.y, -from.z));
  const result = [matrix(wrist, p[0], palm)];
  for (let f = 0; f < 5; f++) {
    const chain = rest.slice(f * 3, f * 3 + 3), base = 1 + f * 4;
    // 從模型自己的指根接出去，只跟方向、整根等比放大到包住真的手指，才不會跟手掌脫開或變形
    const real = [0, 1, 2].reduce((a, k) => a + p[base + k].distanceTo(p[base + k + 1]), 0);
    const own = (chain[0].distanceTo(chain[1]) + 2 * chain[1].distanceTo(chain[2])) * size;
    const fit = size * clamp(real / own, .95, 1.35);
    let joint = chain[0].clone().applyMatrix4(result[0]), q = palm;
    if (f) joint.lerp(p[base], .65); // 指根往真的指根靠，手指才蓋得住
    for (let k = 0; k < 3; k++) {
      const restDir = (k < 2 ? chain[k + 1].clone().sub(chain[k]) : chain[2].clone().sub(chain[1]));
      const dir = p[base + k + 1].clone().sub(p[base + k]);
      if (dir.lengthSq() > 1e-6) {
        const now = restDir.clone().normalize().applyQuaternion(q);
        q = new T.Quaternion().setFromUnitVectors(now, dir.normalize()).multiply(q);
      }
      result.push(matrix(chain[k], joint, q, fit));
      joint = joint.clone().add(restDir.applyQuaternion(q).multiplyScalar(fit));
    }
  }
  return result;
}

// node＝模型裡的 LHand／RHand（還在原始位置時呼叫）
export function makeHand(scene, node, side) {
  const bones = Array.from({ length: 16 }, () => { const b = new T.Bone(); b.matrixWorldAutoUpdate = false; return b; });
  const skeleton = new T.Skeleton(bones, bones.map(() => new T.Matrix4()));
  node.updateWorldMatrix(true, true);
  const meshes = [];
  node.traverse((m) => {
    if (!m.isMesh || !m.geometry.attributes.skinIndex) return;
    const mesh = new T.SkinnedMesh(m.geometry, m.material);
    m.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.updateMatrixWorld(true);
    mesh.bind(skeleton, mesh.matrixWorld);
    mesh.frustumCulled = false;
    mesh.visible = false;
    meshes.push(mesh);
  });
  if (meshes.length) scene.add(...meshes);
  return {
    ok: meshes.length > 0,
    hide() { for (const m of meshes) m.visible = false; },
    draw(points) {
      handMatrices(side, points).forEach((m, i) => bones[i].matrixWorld.copy(m));
      for (const m of meshes) m.visible = true;
    },
  };
}
