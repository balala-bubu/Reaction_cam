import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, snapshot, validateClip } from '../src/lib/motion-clip.js';
function hand(ext) { // ext: { thumb, index, middle, ring, pinky } true = 伸直
  const pts = new Float32Array(21 * 3);
  const set = (i, x, y) => { pts[i * 3] = x; pts[i * 3 + 1] = y; };
  set(0, 0.5, 0.8);
  const cols = { index: [5, 0.44], middle: [9, 0.49], ring: [13, 0.54], pinky: [17, 0.58] };
  for (const [name, [mcp, x]] of Object.entries(cols)) {
    set(mcp, x, 0.62);
    set(mcp + 1, x, 0.55);
    if (ext[name]) { set(mcp + 2, x, 0.5); set(mcp + 3, x, 0.45); }
    else { set(mcp + 2, x, 0.6); set(mcp + 3, x, 0.66); } // 彎回來：指尖比第二關節更靠近手腕
  }
  set(1, 0.45, 0.75); set(2, 0.4, 0.7);
  if (ext.thumb) { set(3, 0.35, 0.66); set(4, 0.29, 0.62); } else { set(3, 0.44, 0.66); set(4, 0.47, 0.64); }
  return { pts, side: 'Right' };
}

function sample(t, ext, angle = 0, dy = 0, side = 'Right') {
  const h = hand(ext), p = h.pts;
  h.side = side;
  const a = (90-angle)*Math.PI/180;
  for (let i = 0; i < 63; i += 3) {
    const x = p[i] - 0.5, y = p[i+1] - 0.65;
    p[i] = 0.5 + x*Math.cos(a) - y*Math.sin(a);
    p[i+1] = 0.5 + x*Math.sin(a) + y*Math.cos(a) + dy;
  }
  return snapshot({ aspect: 1, hands: [h] }, t, 0);
}
const L = { thumb: true, index: true };
const sequence = angles => angles.map((a,i) => sample(i*50,L,a));
const hits = frames => analyze(frames).flatMap(x => x.events);
const flick = () => [0,0,0,0,0,0,0.09,0.2].map((y,i) => sample(i*60,{},90,y));
test('L 形停穩、抬起並保持只觸發一次', () => {
  assert.deepEqual(hits(sequence([0,0,0,0,5,19,23,35,45,50])), ['指槍']);
});
test('瞬間誤判、換手、角度突跳與舊影格不觸發', () => {
  assert.deepEqual(hits(sequence([0,22,30])), []);
  assert.deepEqual(hits(sequence([0,0,0,0,22,0,0])), []);
  const f = sequence([0,0,0,0,25,26]);
  f[4].hands[0].side = f[5].hands[0].side = 'Left';
  assert.deepEqual(hits(f), []);
  const stale = sequence([0,0,0,0,25,26]);
  stale[5].hands[0].sampleAt = stale[4].t;
  assert.deepEqual(hits(stale), []);
});
test('金屬爪需握拳停穩，有中間移動樣本', () => {
  assert.deepEqual(hits(flick()), ['金屬爪伸出']);
  const jump = flick(); jump.splice(6,1);
  assert.deepEqual(hits(jump), []);
  const loose = flick();
  for (let i=0; i<5; i++) loose[i] = sample(i*60, L, 90);
  assert.deepEqual(hits(loose), []);
});
test('回放只留關鍵點，JSON 來回不影響事件，拒絕無效資料', () => {
  const f = snapshot({ hands: [], face: {}, audio: {}, seg: {} }, 1050, 1000);
  assert.deepEqual(f, { t: 50, aspect: 1, hands: [], pose: null });
  const data = JSON.parse(JSON.stringify({ version:1, frames:flick() }));
  assert.deepEqual(hits(validateClip(data)), ['金屬爪伸出']);
  data.frames[2].hands[0].pts[4] = null;
  assert.throws(() => validateClip(data));
});
test('日常指向、小指伸直和手勢中斷不觸發', () => {
  for (const ext of [{index:true}, { ...L, pinky:true }, {}]) {
    assert.deepEqual(hits([0,0,0,0,25,26].map((a,i) => sample(i*50,ext,a))), []);
  }
  const frames = sequence([0,0,0,0,25,26]);
  frames[4].t += 500; frames[5].t += 500;
  frames[4].hands[0].sampleAt += 500; frames[5].hands[0].sampleAt += 500;
  assert.deepEqual(hits(frames), []);
});
