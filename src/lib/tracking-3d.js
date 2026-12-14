// Units: frame heights. X right, Y down, Z away. Depth is local to each model.
import { Vector3, Quaternion, Matrix4 } from 'three';
import { prepareHand } from './hand-track.js';

const sides = ['left', 'right'];
const delta = (a, b) => a.clone().sub(b);
const mid = (a, b) => a.clone().lerp(b, 0.5);
const mix = (ms, tau) => 1 - Math.exp(-ms / tau);
const read = (p, stride, aspect) => i => {
  const k = i * stride;
  if (!p || (stride === 4 && !(p[k + 3] >= 0.5))) return null;
  const v = new Vector3(p[k] * aspect, p[k + 1], p[k + 2] * aspect);
  return Number.isFinite(v.lengthSq()) ? v : null;
};

// Build a right-handed basis. The Y axis follows the limb, X fixes the roll.
function rotation(across, along) {
  const y = along.clone().normalize();
  const z = across.clone().normalize().cross(y);
  if (z.lengthSq() < 0.005) return null;
  z.normalize();
  const x = y.clone().cross(z);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
}

export class Tracking3D {
  constructor() { this.reset(); }
  reset() {
    this.cache = new Map();
    this.stamps = new Map();
    this.palms = [{}, {}];
    this.time = null;
  }

  observe(key, source, stamp, position, across, along, scale) {
    if (!position || !(scale > 0.004) || !Number.isFinite(scale)) return;
    const prev = this.cache.get(key);
    if (!Number.isFinite(stamp) || stamp <= (this.stamps.get(key) ?? -Infinity)) return;
    const q = rotation(across, along);
    if (!q) return;
    const dt = prev ? this.time - prev.seen : Infinity;
    if (dt < 240) {
      const speed = Math.min(1, position.distanceTo(prev.position) / (scale * 0.22));
      position = prev.position.clone().lerp(position, mix(dt, 65 - 48 * speed));
      const angle = prev.quaternion.angleTo(q);
      const k = Math.min(mix(dt, 80 - 55 * Math.min(1, angle)), dt * 0.012 / Math.max(0.001, angle));
      q.copy(prev.quaternion.clone().slerp(q, k));
      scale = prev.scale + (scale - prev.scale) * mix(dt, 95);
    }
    this.stamps.set(key, stamp);
    this.cache.set(key, { position, quaternion: q, scale, source, stamp, seen: this.time });
  }

  update(frame, now) {
    const a = frame.aspect || 1;
    if (this.time != null && (now < this.time || now - this.time > 350 || Math.abs(a - this.aspect) > 0.02)) this.reset();
    this.aspect = a;
    this.time = now;
    const face = read(frame.face?.pts, 3, a);
    const [l, r, top, chin] = [234, 454, 10, 152].map(face);
    if (l && r && top && chin) {
      this.observe('head', 'face', frame.face.sampleAt ?? now, mid(l, r), delta(r, l), delta(chin, top), l.distanceTo(r));
    }

    const p = read(frame.pose?.pts, 4, a);
    const stamp = frame.pose?.sampleAt ?? now;
    const left = p(11), right = p(12);
    const across = left && right ? delta(left, right) : null;
    if (across && across.length() > 0.04) {
      const center = mid(left, right);
      const down = p(23) && p(24) ? delta(mid(p(23), p(24)), center) : new Vector3(-across.y, across.x, 0);
      if (down.lengthSq() < 1e-6) down.set(0, 1, 0);
      const size = across.length();
      this.observe('chest', 'pose', stamp, center.addScaledVector(down.clone().normalize(), size * 0.32), across, down, size);
      sides.forEach((side, i) => this.observe(side+'Shoulder', 'pose', stamp, p(11+i), across, down, size));
    }
    sides.forEach((side, i) => {
      const shoulder = p(11+i), elbow = p(13+i), wrist = p(15+i);
      for (const [name, u, v] of [['UpperArm', shoulder, elbow], ['Forearm', elbow, wrist]]) {
        if (!u || !v) continue;
        const axis = delta(v, u), basis = new Vector3(axis.y, -axis.x, 0);
        if (basis.length() < 0.015) basis.copy(across || new Vector3(1, 0, 0));
        this.observe(side+name, 'pose', stamp, mid(u, v), basis, axis, axis.length());
        if (name === 'Forearm') this.observe(side+'Wrist', 'pose', stamp, v, basis, axis, axis.length());
      }
    });

    // Raw input is not mirrored. Prefer anatomical pose wrists, then recent position,
    // then the inverted selfie label. Assign both hands jointly to avoid order swaps.
    const hands = (frame.hands || []).filter(h => h.pts?.length === 63 && h.pts.every(Number.isFinite)).slice(0, 2);
    const cost = (h, i) => {
      const w = read(h.pts, 3, a)(0);
      const ref = p(15+i);
      const last = this.palms[i];
      const distance = v => Math.hypot(v.x-w.x, v.y-w.y);
      const bias = h.side && h.side !== (i ? 'Left' : 'Right') ? 0.06 : 0;
      return bias + (ref ? distance(ref) : 0) + (last.w && now-last.t < 220 ? distance(last.w) * (ref ? 0.35 : 1) : 0);
    };
    if (hands.length) {
      const score = i => cost(hands[0], i) + (hands[1] ? cost(hands[1], 1-i) : 0);
      const first = score(0) <= score(1) ? 0 : 1;
      hands.forEach((hand, j) => {
        const i = j ? 1-first : first, side = sides[i], state = this.palms[i];
        const tr = prepareHand(state, hand, now);
        if (!tr) return;
        const point = read(tr.tgt, 3, a);
        const w = point(0), index = point(5), middle = point(9), pinky = point(17);
        state.w = w; state.t = tr.seen;
        const x = delta(index, pinky).multiplyScalar(i ? -1 : 1);
        const y = delta(w, middle);
        this.observe(side+'Palm', side+'Hand', tr.sampleAt, mid(w, middle), x, y, y.length());
        ['Thumb','Index','Middle','Ring','Pinky'].forEach((name, n) => {
          const tip = point(4*n+4), base = point(4*n+2);
          this.observe(side+name+'Tip', side+'Hand', tr.sampleAt, tip, x, delta(base, tip), base.distanceTo(tip));
        });
      });
    }

    const out = {};
    for (const [key, value] of this.cache) {
      const ageMs = now - value.seen;
      if (ageMs >= 240) { this.cache.delete(key); continue; }
      out[key] = { ...value, ageMs, opacity: Math.min(1, (240-ageMs)/140),
        matrix: new Matrix4().compose(value.position, value.quaternion, new Vector3().setScalar(value.scale)) };
    }
    return out;
  }
}

// 正交相機中心在原點，視野寬 aspect、高 1，朝 -Z。depth 由各特效指定。
// Y、Z 同時反轉才能保留右手座標系；可用 local 校正模型原點與原始尺寸。
export function attachmentMatrix(anchor, aspect, depth = 0, local = null) {
  if (!anchor) return null;
  const camera = new Matrix4().makeScale(1, -1, -1);
  camera.setPosition(-aspect / 2, 0.5, depth);
  camera.multiply(anchor.matrix);
  return local ? camera.multiply(local) : camera;
}
