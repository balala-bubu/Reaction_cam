// 現成手勢（0.23.0）：自訂動作不用錄，直接挑一個。看「哪幾根手指伸直」，不用模板比對，換人也能用。
// 模板寫成 tpl = { preset: 'thumbUp', uses: ['hands'], handCount: 1 }，存檔、特效包、引擎都跟錄的一樣處理。
import { extract } from './pose-features.js';
import { ramp } from './math.js';

export const PRESETS = [
  { id: 'thumbUp', icon: '👍', label: '比讚', hold: 400 },
  { id: 'thumbDown', icon: '👎', label: '倒讚', hold: 400 },
  { id: 'victory', icon: '✌️', label: '比 YA', hold: 400 },
  { id: 'three', icon: '3️⃣', label: '比三', hold: 400 },
  { id: 'open', icon: '✋', label: '張開手掌', hold: 700, note: '講話時手一張開就可能觸發；停 2 秒也會召喚雷神之鎚，不要的話把其中一個關掉' },
  { id: 'fist', icon: '✊', label: '握拳', hold: 700, note: '金屬爪、三檔也會用到握拳，會互搶的話把其中一個關掉' },
];
export const presetOf = (tpl) => PRESETS.find((p) => p.id === tpl?.preset) || null;
export const presetTpl = (id) => ({ preset: id, uses: ['hands'], handCount: 1 });

// 一隻手（extract 轉正後：手腕在原點、手掌長＝1、手指朝上＝-y）→ 每個手勢的分數
function read(hand) {
  const s = hand.shape, p = (i) => [s[i * 2], s[i * 2 + 1]];
  const len = (i) => Math.hypot(...p(i)), d = (a, b) => Math.hypot(p(a)[0] - p(b)[0], p(a)[1] - p(b)[1]);
  // 指尖比第二關節離手腕遠多少：伸直約 1.3 以上，彎曲在 1 以下
  const r = [5, 9, 13, 17].map((k) => len(k + 3) / Math.max(1e-3, len(k + 1)));
  const up = r.map((v) => ramp(v, 1.08, 1.2)), down = r.map((v) => ramp(v, 1.12, 1));
  // 拇指有沒有離開手掌、朝哪邊（轉回畫面上的方向；y 往下是正的）
  const c = Math.cos(hand.ang), sn = Math.sin(hand.ang);
  const y = (i) => p(i)[0] * sn + p(i)[1] * c, x = (i) => p(i)[0] * c - p(i)[1] * sn;
  const others = [0, 5, 6, 8, 9, 10, 12, 13, 14, 16, 17, 18, 20].map(y);
  const vy = y(4) - y(2), vx = Math.abs(x(4) - x(2));
  const vertical = ramp(Math.abs(vy) / (vx + 1e-3), 0.9, 1.5);
  const curled = Math.min(...down);
  return {
    thumbUp: Math.min(curled, vertical, vy < 0 ? 1 : 0, ramp(Math.min(...others) - y(4), 0.08, 0.25)),
    thumbDown: Math.min(curled, vertical, vy > 0 ? 1 : 0, ramp(y(4) - Math.max(...others), 0.08, 0.25)),
    victory: Math.min(up[0], up[1], down[2], down[3], ramp(d(8, 12), 0.2, 0.34)),
    three: Math.min(up[0], up[1], up[2], down[3]),
    open: Math.min(...up, ramp(d(4, 5), 0.4, 0.6), ramp(d(8, 20), 0.6, 0.85)),
    // 握拳：四指彎、拇指收著（不能是比讚、倒讚）
    fist: Math.min(curled, ramp(Math.min(d(4, 6), d(4, 10), d(4, 14)), 0.72, 0.52)),
  };
}

const cache = new WeakMap(); // 同一格特徵只算一次（好幾個自訂動作共用）
export function matchPreset(id, f) {
  let hs = cache.get(f);
  if (!hs) { hs = f.hands.map(read); cache.set(f, hs); }
  const v = hs.map((s) => s[id] ?? 0);
  let score = v.length ? Math.max(...v) : 0;
  // 兩手都比 YA 是「放煙火」，一手兩指＋另一手畫圈是「極光之門」 → 只有一隻手入鏡才算
  if (id === 'victory' && v.length >= 2) score = 0;
  return { score, text: `手 ${score.toFixed(2)}` };
}
export const presetScore = (id, frame) => matchPreset(id, extract(frame)).score;
