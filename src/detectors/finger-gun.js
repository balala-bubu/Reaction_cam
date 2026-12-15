// 同手穩定 L 形 → 抬起 → 第二次觀測確認 → 回到起始角度。
import { ramp, dist, pt } from '../lib/math.js';
import { spiderPose } from './spider-web.js';

const WIN = 350;       // 看最近多久的角度變化（毫秒）
const SPIDER_MEMO = 600; // 0.9.7：這段時間內看過蜘蛛人手勢（小指翹起）就不開槍（翹的那一下小指會糊）

// 回傳 { pose, from, tip }：pose＝手勢分數；from→tip＝槍管（已乘 aspect）
// 不用「指尖／關節離手腕的比例」：這個姿勢手部模型常把彎的手指算成伸直（實測截圖中指比例 2.06），
// 改用離手掌中心的距離：槍管指尖要夠遠，其他三根指尖要明顯比槍管近。
const palmC = (P) => { let x = 0, y = 0; for (const i of [0, 5, 9, 13, 17]) { const q = P(i); x += q[0]; y += q[1]; } return [x / 5, y / 5]; };
export function gunPose(h, a = 1) {
  const P = (i) => pt(h.pts, i, a);
  const size = dist(P(0), P(9)) || 1;
  const c = palmC(P);
  const d = (i) => dist(P(i), c);
  // 槍管：食指／拇指指尖中離掌心較遠的那根（翹的那一下食指朝鏡頭，模型會把豎起的手指當拇指）
  const useIndex = d(8) >= d(4);
  const barrel = Math.max(d(8), d(4));
  const others = Math.max(d(12), d(16), d(20));
  const from = useIndex ? P(5) : P(2), tip = useIndex ? P(8) : P(4);
  const out = ramp(barrel / size, 0.95, 1.2);          // 槍管伸出去
  const curled = ramp(others / barrel, 0.9, 0.72);     // 中指、無名指、小指比槍管近
  // 跟蜘蛛人分開（0.9.6–0.9.7）：小指只要有點翹起來就不算手槍
  const pinkyIn = Math.min(ramp(d(20) / barrel, 0.6, 0.52), Math.max(ramp(d(20) / (d(16) || 1e-6), 1.35, 1.15), ramp(d(20) / size, 0.55, 0.42)),
    1 - ramp(spiderPose(h, a), 0.3, 0.55));
  const loose = Math.min(out, curled, pinkyIn);
  // 0.9.9（使用者：只伸兩根手指也會開槍）：真正的手槍手勢＝食指伸直＋拇指往旁邊翹起（L 形）。
  // 拇指：指尖離食指根部要夠遠（實測手槍 0.63 掌長；兩指併攏、拇指收著 0.27），而且伸出去（離掌心 ≥ 0.95 掌長，實測 1.19）。
  const index = ramp(d(8) / size, 0.95, 1.2);
  const thumb = Math.min(ramp(dist(P(4), P(5)) / size, 0.35, 0.5), ramp(d(4) / size, 0.75, 0.95));
  // 拇指、食指需分開，排除兩指平行與一般指向。
  const separation = ramp(dist(P(4), P(8)) / size, 0.32, 0.56);
  const pose = Math.min(loose, index, thumb, separation);
  // 只供已完成預備的同一隻手短暫追蹤。兩指併攏本身不得進入預備。
  const twoUp = Math.min(index, ramp(d(12) / size, 0.85, 1.1),
    ramp(dist(P(8), P(12)) / size, 0.5, 0.35),
    ramp(Math.max(d(16), d(20)) / (d(8) || 1e-6), 0.9, 0.72), pinkyIn);
  return { pose, loose, from, tip, track: Math.max(loose, twoUp), twoUp };
}
const elev = (from, tip) => (Math.atan2(from[1] - tip[1], Math.abs(tip[0] - from[0])) * 180) / Math.PI;

export default {
  name: 'fingerGun',
  needs: 'hands',
  event: true, // 翹的那一下才成立，不套維持時間
  fastHands: true, // 0.9.6：引擎讓手部模型每次偵測都跑（延遲少約 0.1 秒、快速連發才順）
  description: '手槍手勢（食指／拇指伸直、其他三指彎）往上一翹＝開槍（info.shot：槍口位置與方向）',
  params: {
    prepareMs: 'L 形預備時間（毫秒），預設 140',
    flick: '槍管往上抬幾度才算開槍（0.35 秒內），預設 12',
    gap: '兩槍之間至少隔多久（毫秒），預設 150',
  },
  create(params = {}) {
    const gap = params.gap ?? 150;
    let shotId = 0, shot, spiderAt, lastShotAt, history, last, ready, peak, returnTo;
    function clear() { history = []; ready = peak = last = returnTo = null; }
    function reset() { clear(); shot = null; spiderAt = lastShotAt = -Infinity; }
    reset();
    return {
      reset,
      update(frame, now = performance.now(), cfg = {}) {
        const a = frame.aspect || 1;
        const flick = cfg.flick ?? params.flick ?? 12;
        const hold = cfg.prepareMs ?? 140;
        const hands = frame.hands || [];
        if (hands.some(h => spiderPose(h, a) >= 0.5)) spiderAt = now;
        const candidates = hands.map(h => {
          const g = gunPose(h, a), P = i => pt(h.pts, i, a);
          const from = P(5), tip = P(8);
          return { h, pose: g.pose, twoUp: g.twoUp, c: palmC(P), size: dist(P(0), P(9)), from, tip,
            ang: elev(from, tip), t: h.sampleAt ?? now };
        }).sort((x, y) => y.pose - x.pose);
        const valid = x => x.pose >= (cfg.threshold ?? 0.6) && x.size > 0.02 &&
          dist(x.from, x.tip) >= x.size * 0.42;
        const same = x => last && (!x.h.side || !last.h.side || x.h.side === last.h.side) &&
          dist(x.c, last.c) < Math.max(x.size, last.size) * 1.15;
        const continuation = x => ready && same(x) && x.twoUp >= 0.6 &&
          x.t - ready.t <= WIN && x.ang - ready.ang >= flick;
        const cur = candidates.find(x => valid(x) && same(x)) || candidates.find(valid) ||
          candidates.find(continuation);
        if (!cur || now - spiderAt < SPIDER_MEMO) clear();
        else if (cur.t !== last?.t) {
          if (!same(cur) || cur.t - last.t > 180 || cur.t < last.t) clear();
          last = cur;
          if (returnTo != null && cur.ang <= returnTo + flick * 0.4) returnTo = null;
          if (ready && cur.t - ready.t > WIN) ready = peak = null;
          if (returnTo == null) {
            if (ready && cur.ang - ready.ang >= flick) {
              // 連續兩個不同樣本才確認，避免單幀關節跳動。
              if (peak && now - lastShotAt >= gap) {
                const { from, tip } = ready, len = dist(from, tip);
                shot = { id: ++shotId, x: tip[0], y: tip[1], dx: (tip[0]-from[0])/len, dy: (tip[1]-from[1])/len, len, t: now };
                lastShotAt = now;
                returnTo = ready.ang;
                history = []; ready = peak = null;
              } else peak = cur;
            } else {
              peak = null;
              history.push(cur);
              history = history.filter(x => cur.t - x.t <= hold + 160);
              const stable = history.filter(x => Math.abs(x.ang - cur.ang) <= 5);
              if (stable.length === history.length && stable.length >= 3 && cur.t - stable[0].t >= (now - lastShotAt < 500 ? Math.min(hold, 90) : hold)) ready = cur;
            }
          }
        }
        const fresh = shot && now - shot.t < 250;
        const pose = candidates[0]?.pose ?? 0;
        const state = fresh ? '已觸發' : returnTo != null ? '回到起始角度' : ready ? '就緒' : cur ? '保持手形' : '等待 L 形';
        return {
          score: fresh ? 1 : pose * 0.45,
          info: {
            text: `手勢 ${pose.toFixed(2)} · ${state}${cur ? ' · 仰角 ' + Math.round(cur.ang) + '°' : ''}`,
            ball: cur ? { x: cur.tip[0], y: cur.tip[1], r: 0.02 } : (shot ? { x: shot.x, y: shot.y, r: 0.02 } : null),
            shot,
          },
        };
      },
    };
  },
};
