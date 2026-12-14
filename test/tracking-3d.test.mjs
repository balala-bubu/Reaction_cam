import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Tracking3D } from '../src/lib/tracking-3d.js';
import { followHand } from '../src/lib/hand-track.js';
import { snapshot, analyze } from '../src/lib/motion-clip.js';

function body(t = 0) {
  const pts = new Float32Array(132);
  for (const [i,x,y] of [[11,.65,.35],[12,.35,.35],[13,.7,.55],[14,.3,.55],[15,.75,.7],[16,.25,.7],[23,.61,.82],[24,.39,.82]]) pts.set([x,y,0,1],4*i);
  return { pts, sampleAt: t };
}
function head() {
  const pts = new Float32Array(478*3);
  for (const [i,x,y] of [[234,.4,.18],[454,.6,.18],[10,.5,.05],[152,.5,.3]]) pts.set([x,y,0],3*i);
  return { pts };
}
function hand(x, t) {
  const pts = new Float32Array(63);
  pts.set([x,.7,0]);
  for (let j=0;j<5;j++) for (let k=0;k<4;k++) pts.set([x+(2-j)*.017,.6-.022*k,-.003*k],3*(1+j*4+k));
  return { pts, sampleAt: t, side: x > .5 ? 'Right':'Left' };
}
const full = t => ({ aspect: 16/9, face: { ...head(), sampleAt: t }, pose: body(t), hands: [hand(.75,t),hand(.25,t)] });

test('22 anchors use aspect-correct coordinates, normalized rotations and finite transforms', () => {
  const all = new Tracking3D().update(full(0),0);
  assert.equal(Object.keys(all).length,22);
  for (const a of Object.values(all)) {
    assert.ok(Math.abs(a.quaternion.length()-1)<1e-6);
    assert.ok(a.matrix.elements.every(Number.isFinite));
    assert.ok(a.matrix.determinant()>0);
  }
  assert.ok(Math.abs(all.head.position.x-8/9)<1e-6);
  assert.ok(all.leftShoulder.position.x>all.rightShoulder.position.x);
});
test('pose wrists resolve reordered hands and erroneous side labels', () => {
  const t = new Tracking3D();
  t.update(full(0),0);
  const f = full(33); f.hands.reverse();
  for (const h of f.hands) h.side = h.side === 'Left' ? 'Right':'Left';
  const a = t.update(f,33);
  assert.ok(a.leftPalm.position.x>1 && a.rightPalm.position.x<.6);
  const s = {};
  followHand(s, f.hands[0], 60);
  assert.equal(s.tr.seen,33);
});
test('reused samples do not refresh anchors, occlusion fades and expires', () => {
  const t = new Tracking3D(), f = full(0);
  t.update(f,0);
  const a = t.update(f,150);
  assert.equal(a.leftForearm.ageMs,150);
  assert.equal(a.rightPalm.ageMs,150);
  assert.ok(a.leftForearm.opacity>0 && a.leftForearm.opacity<1);
  assert.deepEqual(t.update({aspect:f.aspect},241),{});
});
test('low visibility, malformed joints and reset leave no invalid transforms', () => {
  const t = new Tracking3D(), f = full(0);
  f.pose.pts[15*4+3] = .1; f.face.pts[30] = NaN;
  const a = t.update(f,0);
  assert.ok(!a.leftWrist && !a.head && a.rightForearm);
  t.reset(); assert.deepEqual(t.update({},5),{});
});
test('replay reproduces live arm and palm transforms without storing a face', () => {
  const frames = [full(0),full(50)];
  const t = new Tracking3D();
  const live = frames.map((f,i)=>t.update(f,50*i));
  const replay = analyze(frames.map((f,i)=>snapshot(f,50*i,0)));
  assert.ok(!replay[0].anchors.head);
  for (const key of ['chest','leftPalm','rightForearm']) assert.deepEqual(replay[1].anchors[key].matrix.elements,live[1][key].matrix.elements);
});

import { attachmentMatrix } from '../src/lib/tracking-3d.js';
test('orthographic attachment preserves handedness and centers the head', () => {
  const f = full(0), a = new Tracking3D().update(f,0).head;
  const m = attachmentMatrix(a, f.aspect);
  assert.ok(m.determinant()>0 && Math.abs(m.elements[12])<1e-6 && m.elements[13]>0);
  assert.equal(attachmentMatrix(null, f.aspect), null);
});
