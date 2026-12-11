// 觸發器：手槍手勢開槍——食指（和／或拇指）伸直、中指＋無名指＋小指彎起來，手往上一翹（後座力）＝開一槍。
// 配合持續型效果 fingerGun（continuous）：
//   - 只比手勢、沒翹：分數＝手勢 × 0.45（低於門檻，不會觸發；但高於門檻一半，開過槍之後維持「手槍模式」可以連發）
//   - 往上翹（手勢在 0.6 秒內看過，槍管的仰角在 0.35 秒內往上抬超過 flick 度）：分數＝1，latch 300ms，info.shot＝這一槍
// 槍管＝食指伸直時用食指（根部 5 → 指尖 8）；食指朝鏡頭被縮短、看起來像彎的時候改用拇指（2 → 4）。
//   0.9.9：一定要比出手槍手勢（食指＋拇指 L 形、其他三指彎）才算；0.9.6 的「食指＋中指併攏兩指槍」拿掉（使用者：只伸兩根手指也會開槍）。
//  子彈打到翹之前（0.7 秒內仰角最低時）指的位置。
//   使用者實測截圖（0.9.5）：預備姿勢模型看到食指＋拇指伸直；往上翹那一下食指朝鏡頭，模型把豎起來的手指當成拇指，所以兩根都要能當槍管。
// 仰角不分左右（用 |dx|），往畫面上方＝90°。
// 座標慣例跟其他觸發器一樣：x 乘過 aspect、單位是畫面高度（像素＝值 × 畫面高）。
import { ramp, dist, pt } from '../lib/math.js';
import { spiderPose } from './spider-web.js';

const WIN = 350;       // 看最近多久的角度變化（毫秒）
const POSE_MEMO = 600; // 手勢在這段時間內看過就算（翹的時候會糊）
const SPIDER_MEMO = 600; // 0.9.7：這段時間內看過蜘蛛人手勢（小指翹起）就不開槍（翹的那一下小指會糊）
const AIM = 700;       // 子彈打到「翹之前指的地方」：往回找這段時間內仰角最低的那一刻（0.9.6）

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
  const pinkyIn = Math.min(ramp(d(20) / barrel, 0.6, 0.52), ramp(d(20) / (d(16) || 1e-6), 1.35, 1.15),
    1 - ramp(spiderPose(h, a), 0.3, 0.55));
  const loose = Math.min(out, curled, pinkyIn);
  // 0.9.9（使用者：只伸兩根手指也會開槍）：真正的手槍手勢＝食指伸直＋拇指往旁邊翹起（L 形）。
  // 拇指：指尖離食指根部要夠遠（實測手槍 0.63 掌長；兩指併攏、拇指收著 0.27），而且伸出去（離掌心 ≥ 0.95 掌長，實測 1.19）。
  const index = ramp(d(8) / size, 0.95, 1.2);
  const thumb = Math.min(ramp(dist(P(4), P(5)) / size, 0.35, 0.5), ramp(d(4) / size, 0.75, 0.95));
  const pose = Math.min(loose, index, thumb);
  // 0.9.11（使用者 Meet 截圖）：往上翹的那一下，中指常跟著食指一起伸直、拇指縮進去 → loose 掉到 0、這一槍斷掉。
  // track＝只拿來「翹的途中追角度」（前 0.6 秒內一定要先比過完整 L 形手槍），所以不會讓兩指直接開槍。
  // 兩指併攏：食指、中指都伸出去、兩個指尖靠在一起，無名指、小指比食指近。
  const twoUp = Math.min(index, ramp(d(12) / size, 0.85, 1.1), ramp(dist(P(8), P(12)) / size, 0.5, 0.35),
    ramp(Math.max(d(16), d(20)) / (d(8) || 1e-6), 0.9, 0.72), pinkyIn);
  const track = Math.max(loose, twoUp);
  const tFrom = loose >= twoUp ? from : P(5), tTip = loose >= twoUp ? tip : P(8);
  return { pose, loose, track, from, tip, tFrom, tTip };
}

const elev = (from, tip) => (Math.atan2(from[1] - tip[1], Math.abs(tip[0] - from[0])) * 180) / Math.PI;

export default {
  name: 'fingerGun',
  needs: 'hands',
  event: true, // 翹的那一下才成立，不套維持時間
  fastHands: true, // 0.9.6：引擎讓手部模型每次偵測都跑（延遲少約 0.1 秒、快速連發才順）
  description: '手槍手勢（食指／拇指伸直、其他三指彎）往上一翹＝開槍（info.shot：槍口位置與方向）',
  params: {
    flick: '槍管往上抬幾度才算開槍（0.35 秒內），預設 12',
    gap: '兩槍之間至少隔多久（毫秒），預設 150',
  },
  create(params = {}) {
    const gap = params.gap ?? 150;
    let spiderAt = -1e9, hist = [], lastPts = null, poseAt = -1e9, pose = 0, lastShotAt = -1e9, shotId = 0, shot = null, missing = 0, ang = null;
    const reset = () => { hist = []; lastPts = null; poseAt = -1e9; pose = 0; shot = null; lastShotAt = -1e9; missing = 0; ang = null; };

    return {
      reset,
      update(frame, now = performance.now(), cfg = {}) {
        const flick = cfg.flick ?? params.flick ?? 12;
        const a = frame.aspect || 1;
        const hands = frame.hands || [];
        let pick = null, g = null;
        for (const h of hands) { const r = gunPose(h, a); if (!g || r.pose > g.pose || (r.pose === g.pose && r.track > g.track)) { g = r; pick = h; } }
        for (const h of hands) if (spiderPose(h, a) >= 0.5) spiderAt = now;
        pose = g ? g.pose : 0;
        if (pose >= 0.6) poseAt = now;
        if (pick && pick.pts !== lastPts) { // 手部模型隔一次才跑，沒更新的那次不要重複記
          lastPts = pick.pts;
          missing = 0;
          // 翹的過程手會糊、手勢不完整：0.6 秒內比過完整手槍手勢（poseAt）就用寬鬆的手勢追角度
          if (g.track >= 0.4 && now - poseAt <= POSE_MEMO) {
            ang = elev(g.tFrom, g.tTip);
            hist.push({ ang, from: g.tFrom, tip: g.tTip, t: now });
            hist = hist.filter((s) => now - s.t <= AIM);
            // 找窗口內仰角最低的那一刻（預備姿勢），跟現在比
            let low = null, aim = null;
            for (const s of hist) {
              if (now - s.t <= WIN && (!low || s.ang < low.ang)) low = s;
              if (!aim || s.ang < aim.ang) aim = s;
            }
            if (low && ang - low.ang >= flick && now - lastShotAt >= gap && now - poseAt <= POSE_MEMO && now - spiderAt > SPIDER_MEMO) {
              const len = dist(aim.from, aim.tip) || 0.05;
              const dx = (aim.tip[0] - aim.from[0]) / len, dy = (aim.tip[1] - aim.from[1]) / len;
              shot = { id: ++shotId, x: aim.tip[0], y: aim.tip[1], dx, dy, len, t: now };
              lastShotAt = now;
              hist = [hist[hist.length - 1]];
            }
          }
        } else if (!pick) {
          if (++missing > 3) { hist = []; ang = null; }
        }
        const fresh = shot && now - shot.t < 300;
        return {
          // 翹完變成兩指併攏（剛比過手槍 1.5 秒內）也維持連發模式，不要被當成手放下而取消
          score: fresh ? 1 : Math.max(pose, g && g.track >= 0.6 && now - poseAt <= 1500 ? 1 : 0) * 0.45,
          info: {
            text: `🔫 手勢 ${pose.toFixed(2)}${ang != null ? ` · 仰角 ${Math.round(ang)}°` : ''}${fresh ? ' · 砰！' : ''}${hands.length ? '' : '（沒看到手）'}`,
            // 引擎在手槍模式中只在有 ball 時更新 live（新的一槍才傳得到效果），放槍口位置
            ball: g && pose >= 0.3 ? { x: g.tip[0], y: g.tip[1], r: 0.02 } : (shot ? { x: shot.x, y: shot.y, r: 0.02 } : null),
            shot,
          },
        };
      },
    };
  },
};
