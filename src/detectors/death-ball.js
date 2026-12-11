// 觸發器：死亡球（弗力札的大招）——單手食指朝上、手舉過頭＝集氣（指尖上方的能量球越來越大）；手用力一甩＝丟出去
//   集氣（score）：食指伸直朝上、中指／無名指／小指收起（拇指不看），手掌中心比額頭高（有臉用臉長當尺；沒臉看手在畫面上半）。
//   丟出去（info.push）：集氣中（或剛放掉 win 毫秒內）同一隻手 0.35 秒內移動 ≥ swing 個手掌長 → 往移動方向丟（info.aim k 1）；
//     手掌 0.35 秒內變大 ≥ grow 倍＝往鏡頭丟（k 0，飛到畫面中央變超大爆炸）。
//     甩太快手部模型常常抓不到手 → 手突然不見、不見前已經在快速移動（≥ 一半 swing）也算丟出去，方向用不見前的移動。
//   info.ball：食指尖位置（x、y 乘畫面高度就是像素）＋ r＝手掌長（效果用來決定最小的球）；info.up：食指方向。
// 跟「食指朝上＋笑 → 猴子」的分別：這裡手要舉過頭；反應 priority 比較高，手舉高時猴子不會搶。
import { ramp, dist, pt } from '../lib/math.js';

const arrow = (a) => '→↘↓↙←↖↑↗'[(Math.round(Math.atan2(a.dy, a.dx) / (Math.PI / 4)) + 8) % 8];

export default {
  name: 'deathBall',
  needs: 'hands',
  fastHands: true, // 甩的動作很快，手部模型每次都跑
  description: '死亡球：單手食指朝上舉過頭＝集氣；手用力一甩＝往甩的方向丟出去（往鏡頭推＝丟向螢幕）（info.push、info.aim）',
  params: {
    swing: '甩多遠才算丟出去（幾個手掌長，0.35 秒內），預設 1.4',
    grow: '往鏡頭丟：0.35 秒內手掌變大幾倍，預設 1.35',
    window: '食指放下後多久內甩出去還算（毫秒），預設 800',
  },
  create(params = {}) {
    const swing = params.swing ?? 1.4, grow = params.grow ?? 1.35, win = params.window ?? 800;
    let hist = [], lastCharge = -Infinity, ball = null, up = [0, -1], track = null;
    const reset = () => { hist = []; lastCharge = -Infinity; ball = null; track = null; };
    return {
      reset,
      update(frame, now = performance.now()) {
        const a = frame.aspect || 1;
        const hs = frame.hands || [];
        // 臉：額頭（10）、下巴（152）
        let forehead = null, faceL = 0;
        if (frame.face?.pts) {
          const f = pt(frame.face.pts, 10, a), c = pt(frame.face.pts, 152, a);
          forehead = f; faceL = dist(f, c) || 0;
        }
        const meas = hs.map((h) => {
          const P = (i) => pt(h.pts, i, a);
          const w = P(0), palm = dist(w, P(9)) || 1e-6;
          const reach = (tip, pip) => dist(P(tip), w) / (dist(P(pip), w) || 1e-6);
          const idx = ramp(reach(8, 6), 1.05, 1.25);
          const curled = Math.min(ramp(reach(12, 10), 1.2, 1.0), ramp(reach(16, 14), 1.2, 1.0), ramp(reach(20, 18), 1.2, 1.0));
          const t = P(8), m = P(5), fl = dist(t, m) || 1e-6;
          const dir = [(t[0] - m[0]) / fl, (t[1] - m[1]) / fl];
          const upward = ramp(-dir[1], 0.45, 0.75);
          const long = ramp(fl / palm, 0.4, 0.6);
          const c = [(w[0] + P(5)[0] + P(9)[0] + P(17)[0]) / 4, (w[1] + P(5)[1] + P(9)[1] + P(17)[1]) / 4];
          // 舉高：手掌中心比額頭高（臉長當尺）；沒有臉時看手在畫面上方
          const high = forehead && faceL > 0 ? ramp((forehead[1] - c[1]) / faceL, -0.25, 0.15) : ramp(c[1], 0.45, 0.3);
          const pose = Math.min(idx, curled, upward, long);
          return { c, palm, tip: t, dir, pose, high, score: Math.min(pose, high) };
        });
        // 選要追的那隻手：上次追的位置最近的；沒有就分數最高的
        let m = null;
        if (meas.length) {
          if (track) m = meas.reduce((b, x) => (dist(x.c, track) < dist(b.c, track) ? x : b));
          const best = meas.reduce((b, x) => (x.score > b.score ? x : b));
          if (!m || best.score > m.score + 0.3) m = best;
          if (track && dist(m.c, track) > m.palm * 6) hist = []; // 跳到很遠的另一隻手：重新算
        }
        const score = m ? m.score : 0;
        if (score >= 0.5) { lastCharge = now; ball = { x: m.tip[0], y: m.tip[1], r: m.palm }; up = m.dir; }
        let push = false, aim = null, moveTxt = '';
        if (m) {
          track = m.c;
          hist.push({ t: now, x: m.c[0], y: m.c[1], palm: m.palm });
          hist = hist.filter((p) => now - p.t <= 350);
          const o = hist[0];
          const dx = m.c[0] - o.x, dy = m.c[1] - o.y, d = Math.hypot(dx, dy);
          const ref = Math.max(o.palm, m.palm * 0.7); // 甩的時候手掌會被拉扁，用剛開始的大小
          const charged = now - lastCharge <= win && ball;
          moveTxt = ` · 甩 ${(d / ref).toFixed(1)}`;
          if (charged && m.palm >= o.palm * grow && hist.length >= 2) { push = true; aim = { dx: 0, dy: -1, k: 0 }; }
          else if (charged && d / ref >= swing) { push = true; aim = { dx: dx / d, dy: dy / d, k: 1 }; }
          if (push) ball = { ...ball, x: ball.x + dx, y: ball.y + dy };
        } else if (hist.length >= 2 && now - lastCharge <= win && ball) {
          // 甩太快手不見了：不見之前已經在快速移動 → 算丟出去
          const o = hist[0], l = hist[hist.length - 1];
          const dx = l.x - o.x, dy = l.y - o.y, d = Math.hypot(dx, dy);
          if (d / o.palm >= swing * 0.5) { push = true; aim = { dx: dx / d, dy: dy / d, k: 1 }; }
          hist = [];
        } else hist = [];
        if (push) { lastCharge = -Infinity; hist = []; }
        const text = `死亡球 ${score.toFixed(2)}${m ? `（食指 ${m.pose.toFixed(2)}・舉高 ${m.high.toFixed(2)}${moveTxt}）` : '（沒看到手）'}${push ? ` · 丟出去${aim.k < 0.5 ? '（往螢幕）' : arrow(aim)}` : ''}`;
        return { score, info: { text, ball, up, push, aim } };
      },
    };
  },
};
