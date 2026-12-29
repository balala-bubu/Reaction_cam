// 自訂動作（0.12.0）：把一格偵測結果變成「特徵」，錄好的樣本做成「模板」，之後拿來比對。
// 只做靜態姿勢（比讚、比 YA、摀嘴…）。三組特徵，錄製時自動判斷哪幾組重要：
//   手：每隻手 21 點（以手腕為原點、手掌長為單位）＋手掌中心相對臉的位置（臉長為單位）
//   臉：幾個表情係數（張嘴、笑、挑眉、閉眼、嘟嘴…），只用「跟平常差很多」的那幾個
//   身體：手腕、手肘相對兩肩中點（肩寬為單位），只在跟平常差很多時才用
// 門檻自動算：錄的樣本離模板多遠（dIn）vs 平常亂動時離模板多遠（dOut）。

const FACE_KEYS = ['jawOpen', 'mouthSmileLeft', 'mouthSmileRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight',
  'eyeBlinkLeft', 'eyeBlinkRight', 'eyeWideLeft', 'eyeWideRight', 'mouthPucker', 'mouthFunnel', 'cheekPuff',
  'mouthFrownLeft', 'mouthFrownRight', 'tongueOut', 'mouthRollLower', 'mouthPressLeft'];
const POSE_IDX = [13, 14, 15, 16]; // 左右手肘、左右手腕

// 一格偵測結果 → 特徵（拿不到的部分是 null）
export function extract(frame) {
  const a = frame.aspect || 1;
  let faceC = null, faceL = 0, face = null;
  if (frame.face?.pts) {
    const P = frame.face.pts, q = (i) => [P[i * 3] * a, P[i * 3 + 1]];
    const top = q(10), chin = q(152);
    faceC = q(1);
    faceL = Math.hypot(top[0] - chin[0], top[1] - chin[1]) || 0;
    const b = frame.face.blend || {};
    face = FACE_KEYS.map((k) => b[k] ?? 0);
  }
  const hands = [];
  for (const hd of frame.hands || []) {
    const P = hd.pts, q = (i) => [P[i * 3] * a, P[i * 3 + 1]];
    const w = q(0), m = q(9);
    const L = Math.hypot(m[0] - w[0], m[1] - w[1]);
    if (!(L > 1e-4)) continue;
    // 轉正：手腕→中指根朝上（手形不受歪頭歪手影響）；原本的方向另外記在 ang
    const ang = Math.atan2(m[0] - w[0], -(m[1] - w[1]));
    const c = Math.cos(-ang), sn = Math.sin(-ang);
    const shape = new Array(42);
    for (let i = 0; i < 21; i++) {
      const p = q(i), dx = (p[0] - w[0]) / L, dy = (p[1] - w[1]) / L;
      shape[i * 2] = dx * c - dy * sn; shape[i * 2 + 1] = dx * sn + dy * c;
    }
    let cx = 0, cy = 0; for (const i of [0, 5, 9, 13, 17]) { const p = q(i); cx += p[0] / 5; cy += p[1] / 5; }
    const pos = faceC && faceL ? [(cx - faceC[0]) / faceL, (cy - faceC[1]) / faceL] : null;
    hands.push({ shape, pos, cx, ang });
  }
  hands.sort((x, y) => x.cx - y.cx); // 兩隻手：照畫面左右排（左右手標籤不可靠）
  let pose = null;
  const PP = frame.pose?.pts;
  if (PP) {
    const q = (i) => [PP[i * 4] * a, PP[i * 4 + 1]];
    const ls = q(11), rs = q(12), S = Math.hypot(ls[0] - rs[0], ls[1] - rs[1]);
    const vis = Math.min(...POSE_IDX.map((i) => PP[i * 4 + 3]));
    if (S > 1e-3 && vis >= 0.5) {
      const mx = (ls[0] + rs[0]) / 2, my = (ls[1] + rs[1]) / 2;
      pose = POSE_IDX.flatMap((i) => { const p = q(i); return [(p[0] - mx) / S, (p[1] - my) / S]; });
    }
  }
  return { hands, face, pose };
}

const mean = (rows) => rows[0].map((_, j) => rows.reduce((s, r) => s + r[j], 0) / rows.length);
const pct = (arr, p) => { if (!arr.length) return Infinity; const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };

// 手指：拇指 1-4、食指 5-8、中指 9-12、無名指 13-16、小指 17-20。指尖權重大一點。
const FINGERS = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const FW = [0.5, 0.7, 1, 1.4];
function handDist(h, t) {
  if (t.pos && !h.pos) return Infinity; // 無法驗證模板要求的位置
  // 每根手指各自算差多少，再取「平均＋最大」：只差一根手指（比讚 vs 食指朝上）也要分得出來
  let sum = 0, mx = 0;
  for (const f of FINGERS) {
    let d = 0, wsum = 0;
    f.forEach((i, k) => { d += FW[k] * Math.hypot(h.shape[i * 2] - t.shape[i * 2], h.shape[i * 2 + 1] - t.shape[i * 2 + 1]); wsum += FW[k]; });
    d /= wsum; sum += d; mx = Math.max(mx, d);
  }
  let d = 0.4 * (sum / 5) + 0.6 * mx;
  // 手的方向（比讚 vs 倒讚）：差 25 度以內不扣
  if (t.ang != null && h.ang != null) { let da = Math.abs(h.ang - t.ang); if (da > Math.PI) da = 2 * Math.PI - da; d += 0.5 * Math.max(0, da - 0.45); }
  if (t.pos && h.pos) d += 0.4 * Math.hypot(h.pos[0] - t.pos[0], h.pos[1] - t.pos[1]);
  return d;
}

// 各組的距離（模板 tpl 只含有用到的組）；拿不到資料＝Infinity
function groupDists(tpl, f) {
  const out = {};
  if (tpl.hands) {
    const n = tpl.hands.length;
    if (f.hands.length < n) out.hands = Infinity; // 錄的是兩隻手，只看到一隻＝不算
    else if (n === 1) out.hands = Math.min(...f.hands.map((h) => handDist(h, tpl.hands[0])));
    else {
      // 兩隻手：照左右順序比，也試試交換（手交叉時順序會反）
      const [a, b] = f.hands.length === 2 ? f.hands : [f.hands[0], f.hands[f.hands.length - 1]];
      out.hands = Math.min(handDist(a, tpl.hands[0]) + handDist(b, tpl.hands[1]), handDist(b, tpl.hands[0]) + handDist(a, tpl.hands[1])) / 2;
    }
  }
  if (tpl.face) {
    if (!f.face) out.face = Infinity;
    else { let d = 0; for (const [j, v] of tpl.face.dims) d += Math.abs(f.face[j] - v); out.face = d / tpl.face.dims.length; }
  }
  if (tpl.pose) {
    if (!f.pose) out.pose = Infinity;
    else { let d = 0; for (let i = 0; i < 4; i++) d += Math.hypot(f.pose[i * 2] - tpl.pose.v[i * 2], f.pose[i * 2 + 1] - tpl.pose.v[i * 2 + 1]); out.pose = d / 4; }
  }
  return out;
}

// 手的門檻另外放在 tpl.handsRange（0.23.0）。以前掛在 tpl.hands 這個陣列的屬性上，chrome.storage／JSON 存檔時會丟掉
// → 擴充版用手的自訂動作存檔後分數變 NaN、永遠不觸發。門檻已經丟掉的舊模板用一般值補。
const HANDS_FALLBACK = { near: 0.24, far: 0.48 };
export const handsRange = (tpl) => tpl.handsRange || (Number.isFinite(tpl.hands?.near) && Number.isFinite(tpl.hands?.far) ? { near: tpl.hands.near, far: tpl.hands.far } : HANDS_FALLBACK);

const ramp = (v, fail, pass) => Math.max(0, Math.min(1, (v - fail) / (pass - fail)));

// 比對：回傳 0～1 分數（每一組都要像，取最低）＋說明文字
export function match(tpl, f) {
  const d = groupDists(tpl, f);
  let score = 1; const txt = [];
  for (const k of Object.keys(d)) {
    const g = k === 'hands' ? handsRange(tpl) : tpl[k];
    const s = d[k] === Infinity ? 0 : ramp(d[k], g.far, g.near);
    score = Math.min(score, s);
    txt.push(`${{ hands: '手', face: '臉', pose: '身體' }[k]} ${s.toFixed(2)}`);
  }
  return { score, text: txt.join(' · ') };
}

// 錄好的樣本 → 模板。act＝做動作時的特徵（三次加起來），base＝平常亂動時的特徵。
// 回傳 { tpl, warn[] } 或 { error }
export function buildTemplate(act, base) {
  if (act.length < 10) return { error: '樣本太少：請確定臉和手都在畫面裡，再錄一次' };
  const tpl = {}; const warn = [];
  // 手：錄的時候大部分格子都有看到手才用；手的數量取最常見的
  const counts = [0, 0, 0];
  for (const f of act) counts[Math.min(2, f.hands.length)]++;
  const n = counts[2] >= counts[1] && counts[2] >= counts[0] * 0.5 ? 2 : counts[1] + counts[2] >= act.length * 0.5 ? 1 : 0;
  if (n) {
    const rows = act.filter((f) => f.hands.length >= n);
    const hands = [];
    for (let k = 0; k < n; k++) {
      const hs = rows.map((f) => (n === 1 ? f.hands[0] : f.hands[k]));
      const positions = hs.map((h) => h.pos).filter(Boolean);
      const pos = positions.length >= hs.length * 0.8 ? mean(positions) : null;
      const ang = Math.atan2(hs.reduce((a, h) => a + Math.sin(h.ang), 0), hs.reduce((a, h) => a + Math.cos(h.ang), 0));
      hands.push({ shape: mean(hs.map((h) => h.shape)), pos, ang });
    }
    tpl.hands = hands;
  }
  // 臉：跟平常差 ≥ 0.18 而且錄的時候穩定的表情係數
  const fa = act.filter((f) => f.face).map((f) => f.face), fb = base.filter((f) => f.face).map((f) => f.face);
  if (fa.length >= act.length * 0.5) {
    const ma = mean(fa), mb = fb.length ? mean(fb) : ma.map(() => 0.1);
    const dims = [];
    for (let j = 0; j < ma.length; j++) {
      const sd = Math.sqrt(fa.reduce((s, r) => s + (r[j] - ma[j]) ** 2, 0) / fa.length);
      if (Math.abs(ma[j] - mb[j]) >= 0.18 && sd < 0.2) dims.push([j, ma[j]]);
    }
    if (dims.length) tpl.face = { dims };
  }
  // 身體：有錄到才考慮，後面看跟平常差多少再決定要不要用
  const pa = act.filter((f) => f.pose).map((f) => f.pose);
  if (pa.length >= act.length * 0.6) tpl.pose = { v: mean(pa) };
  if (!tpl.hands && !tpl.face && !tpl.pose) return { error: '看不出這個動作跟平常有什麼不同：手要在畫面裡，或表情做大一點' };

  // 每一組的距離門檻：near＝錄的樣本 90% 都在裡面；far＝往平常的距離靠 60%
  for (const k of ['hands', 'face', 'pose']) {
    if (!tpl[k]) continue;
    const only = { [k]: tpl[k] };
    const dIn = Math.max(k === 'face' ? 0.06 : 0.12, pct(act.map((f) => groupDists(only, f)[k]).filter(Number.isFinite), 0.9));
    const dOut = pct(base.map((f) => groupDists(only, f)[k]), 0.1);
    let far = Number.isFinite(dOut) ? dIn + 0.6 * (dOut - dIn) : dIn * 2.5;
    far = Math.min(dIn * 3, dIn + (k === 'face' ? 0.25 : 0.3), Math.max(dIn * 1.6, far));
    tpl[k].near = dIn * 1.1; tpl[k].far = far * 1.1; tpl[k].sep = Number.isFinite(dOut) ? dOut / dIn : 99;
  }
  // 身體只在「跟平常明顯不同」時才用（不然只是雜訊）；有手的話也不靠身體
  if (tpl.pose && (tpl.pose.sep < 1.8 || (tpl.hands && tpl.hands[0].pos))) delete tpl.pose;
  if (!tpl.hands && !tpl.face && !tpl.pose) return { error: '看不出這個動作跟平常有什麼不同：手要在畫面裡，或表情做大一點' };
  const sep = Math.min(...['hands', 'face', 'pose'].filter((k) => tpl[k]).map((k) => tpl[k].sep));
  // 平常亂動時有沒有誤觸：用模板直接比一次
  const falseHits = base.filter((f) => match(tpl, f).score >= 0.5).length;
  if (falseHits > base.length * 0.1 || sep < 1.3) warn.push('這個動作跟你平常的樣子很像，可能會誤觸；可以把靈敏度門檻調高，或換一個更明顯的動作');
  if (tpl.hands) { tpl.handsRange = handsRange(tpl); tpl.hands = [...tpl.hands]; }
  tpl.handCount = tpl.hands?.length || 0;
  tpl.uses = ['hands', 'face', 'pose'].filter((k) => tpl[k]);
  return { tpl, warn, quality: Math.min(1, sep / 3) };
}
