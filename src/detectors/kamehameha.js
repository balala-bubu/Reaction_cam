// 觸發器：龜派氣功（位置不限，不看臉）
//   集氣姿勢（分數 score）：一手在上掌心朝下、一手在下掌心朝上，像捧著一顆球——
//     兩個掌心上下分開（中間有空間放能量球）、左右差不多對齊、兩手腕分得開、手指沒握拳。
//   發射姿勢（info.push）：兩手腕靠攏、掌心相對成碗狀往前推（0.7.0 一開始誤當成集氣的那個動作）。
//     集氣後 window 毫秒內，一看到發射姿勢（就算只有一點點：分數 0.35）就發射；發射後仍持續回報 ball、aim（特效跟著手）。
//   info.aim：發射方向（兩手腕中點 → 指尖中點）。{dx, dy 單位向量, k}：k 0＝往螢幕推（手指朝鏡頭、看起來很短）、1＝明顯朝某個方向。
//     長短用集氣時的手掌大小當尺（往鏡頭推時手掌本身也會被壓扁，不能拿當下的手掌比）。
//   往鏡頭打開（實測照片）：兩隻手腕疊在一起、手掌整個張開朝鏡頭（一隻手指朝上、一隻朝下）。兩隻手重疊，
//     手部模型常常只抓到一隻 → 集氣後只看到「一隻手五指全張、掌心朝鏡頭、比集氣時大」也算發射，方向＝往鏡頭（k 0）。
//     兩隻手都看到時：兩隻手的指向相反（一上一下）→ 也是往鏡頭。
//   info.ball：能量球位置與最大半徑（長寬比修正過的座標：畫到畫布上 x、y、r 都乘畫面高度）。
// 尺：手掌長（手腕 0 → 中指根 9）。
import { ramp, dist, pt } from '../lib/math.js';

const arrow = (a) => '→↘↓↙←↖↑↗'[(Math.round(Math.atan2(a.dy, a.dx) / (Math.PI / 4)) + 8) % 8];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

export default {
  name: 'kamehameha',
  needs: 'hands',
  description: '龜派氣功：一手在上、一手在下捧球＝集氣；兩手腕靠攏掌心相對往前推＝發射（info.push）',
  params: {
    window: '集氣姿勢放掉後多久內換成發射姿勢還算（毫秒），預設 1500',
  },
  create(params = {}) {
    const win = params.window ?? 1500;
    let lastCharge = -Infinity, fireRun = 0, ball = null, chargePalm = null;
    return {
      reset() { lastCharge = -Infinity; fireRun = 0; ball = null; chargePalm = null; },
      update(frame, now = performance.now()) {
        const a = frame.aspect || 1;
        const hs = frame.hands || [];
        const meas = hs.map((h) => {
          const P = (i) => pt(h.pts, i, a);
          const w = P(0), palm = dist(w, P(9)) || 1e-6;
          const reach = (tip, pip) => dist(P(tip), w) / (dist(P(pip), w) || 1e-6);
          const open = Math.min(ramp(reach(8, 6), 0.75, 0.95), ramp(reach(12, 10), 0.75, 0.95));
          const c = [(w[0] + P(5)[0] + P(9)[0] + P(17)[0]) / 4, (w[1] + P(5)[1] + P(9)[1] + P(17)[1]) / 4];
          const all = Math.min(open, ramp(reach(16, 14), 0.9, 1.05), ramp(reach(20, 18), 0.9, 1.05));
          const front = Math.min(all, ramp(dist(P(5), P(17)) / palm, 0.45, 0.62)); // 五指全張、掌心朝鏡頭
          const tip = mid(P(8), P(12)), d = [tip[0] - w[0], tip[1] - w[1]], dl = Math.hypot(d[0], d[1]) || 1e-6;
          return { w, palm, open, c, tip, front, dir: [d[0] / dl, d[1] / dl] };
        });
        let charge = 0, fire = 0, cBall = null, fBall = null, cPalm = 0, fVec = null, fDot = 1;
        for (let i = 0; i < meas.length; i++) for (let j = i + 1; j < meas.length; j++) {
          const A = meas[i], B = meas[j];
          const palm = (A.palm + B.palm) / 2;
          const wrist = dist(A.w, B.w) / palm;
          const open = Math.min(A.open, B.open);
          // 集氣：掌心上下分開、左右對齊、手腕分得開。
          // 尺用比較大的那隻手掌：下面那隻掌心朝上會被透視壓扁（實測照片只有上面那隻的 0.36 倍）
          const pm = Math.max(A.palm, B.palm);
          const dy = Math.abs(A.c[1] - B.c[1]) / pm, dx = Math.abs(A.c[0] - B.c[0]) / pm;
          const stack = Math.min(ramp(dy, 0.5, 0.9), ramp(dy, 3.2, 2.4), ramp(dx, 1.6, 0.9), ramp(dy - dx, 0, 0.5));
          const sc = Math.min(stack, open, ramp(dist(A.w, B.w) / pm, 1.0, 1.6));
          if (sc > charge) { charge = sc; cPalm = pm; const c = mid(A.c, B.c); cBall = { x: c[0], y: c[1], r: Math.max(dist(A.c, B.c) / 2 - pm * 0.15, pm * 0.25) }; }
          // 發射：兩手腕靠近、指尖比手腕開（碗口）、掌心之間有空間
          // 尺用比較大的手掌（另一隻可能被透視壓扁）；放寬：手剛打開一點點就要算
          const wp = dist(A.w, B.w) / pm;
          const bowl = ramp(dist(A.tip, B.tip) / pm - wp, 0.05, 0.35);
          const gap = dist(A.c, B.c) / pm;
          const room = Math.min(ramp(gap, 0.15, 0.4), ramp(gap, 2.6, 1.8));
          const sf = Math.min(ramp(wp, 1.4, 0.8), open, bowl, room);
          if (sf > fire) { fire = sf; fDot = A.dir[0] * B.dir[0] + A.dir[1] * B.dir[1]; fVec = [(A.tip[0] + B.tip[0] - A.w[0] - B.w[0]) / 2, (A.tip[1] + B.tip[1] - A.w[1] - B.w[1]) / 2]; const c = mid(A.c, B.c); fBall = { x: c[0], y: c[1], r: Math.max(dist(A.c, B.c) / 2, palm * 0.25) }; }
        }
        // 一隻手張開朝鏡頭（另一隻被擋住）：集氣後、現在不是集氣姿勢、手掌沒有比集氣時小 → 往鏡頭發射
        let toCam = false;
        // 只看到一隻手才算（兩隻都看到又分開＝放掉，要取消）；手掌要比集氣時大（往前推靠近鏡頭，實測 1.27 倍）
        if (meas.length === 1 && charge < 0.4 && now - lastCharge <= win) {
          const m = meas[0];
          if (m.front >= 0.6 && chargePalm && m.palm >= chargePalm * 1.1) {
            toCam = true; fire = Math.max(fire, m.front); fVec = null;
            fBall = { x: m.c[0], y: m.c[1], r: m.palm * 0.5 };
          }
        }
        if (charge >= 0.4) { lastCharge = now; ball = cBall; chargePalm = chargePalm ? chargePalm * 0.7 + cPalm * 0.3 : cPalm; }
        fireRun = fire >= 0.35 && now - lastCharge <= win ? fireRun + 1 : 0;
        if (fire >= 0.3 && fBall) ball = fBall; // 發射姿勢（含發射後）：球跟著手
        const push = fireRun >= 1;
        let aim = null;
        if (toCam) aim = { dx: 0, dy: -1, k: 0 };
        else if (fVec && chargePalm && fire >= 0.3) {
          const len = Math.hypot(fVec[0], fVec[1]) || 1e-6;
          aim = { dx: fVec[0] / len, dy: fVec[1] / len, k: ramp(len / chargePalm, 0.7, 1.2) * ramp(fDot, -0.5, 0.1) }; // 兩手指向相反（一上一下張開）＝往鏡頭
        }
        if (push) { lastCharge = -Infinity; fireRun = 0; }
        const text = `集氣 ${charge.toFixed(2)} · 發射姿勢 ${fire.toFixed(2)}${aim ? ` · 方向 ${aim.k < 0.5 ? '往螢幕' : arrow(aim)}` : ''}${push ? ' · 發射！' : ''}${hs.length < 2 ? `（看到 ${hs.length} 隻手）` : ''}`;
        return { score: charge, info: { text, ball, push, aim } };
      },
    };
  },
};
