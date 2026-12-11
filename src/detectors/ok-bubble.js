// 觸發器：吹泡泡——比 OK（拇指尖碰食指尖，中間圍出一個洞）＝洞裡出現泡泡膜；
// 嘴巴靠近圈圈、鼓嘴吹氣 → 泡泡越吹越大（吹越久越大）；嘴巴離開圈圈、圈圈合起來或手放開 → 泡泡放出去（info.release）。
//   OK：拇指尖 4 ↔ 食指尖 8 ≤ 0.25 手掌長滿分（0.45 為 0）；洞＝點 3,4,8,7,6,5 圍起來，半徑 ≥ 0.2 手掌長滿分（0.12 為 0＝圈圈合起來）。
//       中指要伸出來（指尖離手腕比第二關節遠 1.1 倍）：握拳拇指靠食指（三檔）不算。兩隻手的拇指／食指尖互相靠近（異世界之框的起手式）不算。
//   吹氣：圈圈中心離嘴巴（13、14 中點）≤ 0.45 臉長滿分（0.75 為 0）× 鼓嘴（cheekPuff、mouthPucker、mouthFunnel 取最像的）。
//   分數：比著 OK＝OK 分數；放出泡泡後 lifeMs 內維持 1（泡泡還在飄、還能戳破，引擎不要結束效果）。
//   info.ball：每次都給（引擎才會更新 live）：ring（圈圈 x,y,r、往外的方向 dx,dy、size 0~1、blowing）、
//     release（放出去的泡泡：id、x,y、r 圈圈大小、size、dx,dy）、tips（所有手的拇指、食指、中指尖，用來戳泡泡）、mouth。
//   座標：長寬比修正過（x 乘 aspect），畫到畫布上都乘畫面高度。
// 尺：手掌長（手腕 0 → 中指根 9）、臉長（額頭 10 → 下巴 152）。
import { ramp, dist, pt } from '../lib/math.js';

const LOOP = [3, 4, 8, 7, 6, 5]; // 不含拇指根 2：真人照片上它會把洞的中心往下拉

export default {
  name: 'okBubble',
  needs: 'hands',
  fastHands: true, // 泡泡膜要跟著手
  description: '吹泡泡：比 OK＝圈圈裡出現泡泡膜；嘴巴靠近鼓嘴吹氣＝泡泡變大；嘴巴離開／圈圈合起來＝放出去（info.release）',
  params: {
    growMs: '吹多久泡泡長到最大（毫秒），預設 3000',
    lifeMs: '泡泡放出去後最多飄多久（毫秒），預設 9000；這段時間內效果不會結束（才戳得破）',
    minBlow: '至少吹多久才會放出泡泡（毫秒），預設 250',
  },
  create(params = {}) {
    const growMs = params.growMs ?? 3000, lifeMs = params.lifeMs ?? 9000, minBlow = params.minBlow ?? 250;
    let size = 0, blowMs = 0, lastT = null, ring = null, ringAt = -Infinity, relId = 0, release = null, lastRelAt = -Infinity;
    return {
      reset() { size = 0; blowMs = 0; lastT = null; ring = null; ringAt = -Infinity; release = null; lastRelAt = -Infinity; },
      update(frame, now = performance.now()) {
        const dt = lastT == null ? 0 : Math.min(200, now - lastT); lastT = now;
        const a = frame.aspect || 1, f = frame.face;
        const hands = (frame.hands || []).map((h) => {
          const P = (i) => pt(h.pts, i, a);
          return { P, palm: dist(P(0), P(9)) || 1e-6 };
        });
        const tips = [];
        for (const h of hands) for (const i of [4, 8, 12]) tips.push(h.P(i));
        // 每隻手的 OK 圈圈
        let best = null;
        hands.forEach((h, k) => {
          const pinch = dist(h.P(4), h.P(8)) / h.palm;
          let cx = 0, cy = 0; for (const i of LOOP) { const q = h.P(i); cx += q[0]; cy += q[1]; }
          const c = [cx / LOOP.length, cy / LOOP.length];
          let r = 0; for (const i of LOOP) r += dist(h.P(i), c); r /= LOOP.length;
          const hole = r / h.palm;
          let frameish = 0; // 兩手指尖互碰（異世界之框）不算
          hands.forEach((o, j) => { if (j !== k) for (const i of [4, 8]) for (const q of [4, 8]) frameish = Math.max(frameish, ramp(dist(h.P(i), o.P(q)) / h.palm, 0.7, 0.4)); });
          // 中指要伸出來（OK 手勢；握拳把拇指靠在食指上＝三檔，不算）
          const w = h.P(0), mid = dist(h.P(12), w) / (dist(h.P(10), w) || 1e-6);
          const ok = Math.min(ramp(pinch, 0.45, 0.25), ramp(hole, 0.12, 0.2), ramp(mid, 0.95, 1.1)) * (1 - frameish);
          if (!best || ok > best.ok) best = { ok, c, r, pinch, hole };
        });
        // 嘴巴與鼓嘴
        let near = 0, blow = 0, m = null, fh = 1, raw = '';
        if (f) {
          const F = (i) => pt(f.pts, i, a);
          fh = dist(F(10), F(152)) || 1;
          m = [(F(13)[0] + F(14)[0]) / 2, (F(13)[1] + F(14)[1]) / 2];
          const b = f.blend || {};
          const puff = b.cheekPuff || 0, pucker = b.mouthPucker || 0, funnel = b.mouthFunnel || 0;
          blow = Math.max(ramp(puff, 0.08, 0.3), ramp(pucker, 0.3, 0.55), ramp(funnel, 0.12, 0.35));
          raw = `鼓${puff.toFixed(2)} 嘟${pucker.toFixed(2)} 圓${funnel.toFixed(2)}`;
          if (best) near = ramp(dist(best.c, m) / fh, 0.75, 0.45);
        }
        const okNow = best && best.ok >= 0.5;
        const blowing = okNow && near >= 0.5 && blow >= 0.5;
        // release 一直留著最後一顆（效果用 id 判斷是不是新的），免得兩次偵測之間沒畫到就漏掉
        const doRelease = (rg) => {
          relId++; lastRelAt = now;
          release = { id: relId, x: rg.x, y: rg.y, r: rg.r, size, dx: rg.dx, dy: rg.dy };
          size = 0; blowMs = 0;
        };
        if (okNow) {
          let dx = 0, dy = -1;
          if (m) { const v = [best.c[0] - m[0], best.c[1] - m[1]], l = Math.hypot(v[0], v[1]); if (l > 1e-6) { dx = v[0] / l; dy = v[1] / l; } }
          ring = { x: best.c[0], y: best.c[1], r: best.r, dx, dy, ok: best.ok };
          ringAt = now;
          if (blowing) { size = Math.min(1, size + dt / growMs); blowMs += dt; }
          else if (blowMs >= minBlow && near < 0.15) doRelease(ring); // 嘴巴離開圈圈
        } else if (ring && blowMs >= minBlow && now - ringAt < 400) {
          doRelease(ring); // 圈圈合起來或手放開
        }
        if (!okNow && now - ringAt > 400) { size = 0; blowMs = 0; }
        const alive = now - lastRelAt < lifeMs;
        const score = Math.max(best ? best.ok : 0, alive ? 1 : 0);
        const showRing = okNow ? { ...ring, size, blowing } : null;
        const text = `吹泡泡 OK ${best ? best.ok.toFixed(2) : '—'}${best ? `（捏${best.pinch.toFixed(2)} 洞${best.hole.toFixed(2)}）` : ''}`
          + `${f ? ` · 嘴邊${near.toFixed(2)} 吹${blow.toFixed(2)}（${raw}）` : '（沒看到臉）'}${size ? ` · 大小${size.toFixed(2)}` : ''}${lastRelAt === now ? ' · 放出去！' : ''}`;
        return { score, info: { text, ball: { ring: showRing, release, tips, mouth: m, fh, t: now }, ring: showRing, release, tips, mouth: m } };
      },
    };
  },
};
