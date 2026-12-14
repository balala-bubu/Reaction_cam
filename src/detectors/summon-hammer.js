// 觸發器：召喚雷神之鎚——手臂伸出去、手掌張開，停住 hold 毫秒（預設 2 秒）＝鎚子飛過來；之後鎚子一直握在這隻手上。
// 配合持續型效果 mjolnir（continuous）：
//   - 等待中：分數＝0.5 × 進度（一定低於門檻，面板看得到在累積），進度滿了才變 1 → 引擎開始 charge＝鎚子飛過來、握在手上。
//     維持時間在觸發器裡自己算（引擎的全域維持時間使用者調得很短，不能拿來等 2 秒）。
//   - 握著：用位置追同一隻手（不看左右標籤），分數一直 1；手不見超過 lostMs → 0（引擎 grace 後 cancel＝鎚子掉下去）。
//   - 放開：握著之後看過握拳，再把手張開停住 releaseMs → info.push（引擎 _release → fire＝鎚子掉下去）。
//   - 雷擊：握著時同一隻手 0.35 秒內往下 ≥ swing 個手掌長（往下 > 左右 1.2 倍）→ info.strike＝{id, dx, dy}（效果看 id 有沒有變）。
//     揮太快手會糊掉抓不到：不見前已經往下 ≥ 0.6 swing 也算。
// 伸出去的手（使用者照片：手臂打直往旁邊或往鏡頭，手掌或手背朝鏡頭，五指張開）：
//   四指伸直（指尖離手腕 / 指節離手腕 ≥ 1.2）至少三隻；手離臉 ≥ 0.9 個臉長（排除手放耳朵、摸臉、抱頭）；
//   兩隻手都張開伸出去（Absolute Cinema、元氣彈）不算。
// 座標慣例跟其他觸發器一樣：x 乘過 aspect、單位是畫面高度。info.ball＝手掌中心，info.hands＝追到的那隻手（效果用來握鎚子）。
import { ramp, dist, pt } from '../lib/math.js';

function measure(h, a) {
  const P = (i) => pt(h.pts, i, a);
  const w = P(0), palm = dist(w, P(9)) || 1e-6;
  const reach = (tip, pip) => dist(P(tip), w) / (dist(P(pip), w) || 1e-6);
  const fs = [[8, 6], [12, 10], [16, 14], [20, 18]].map(([t, p]) => reach(t, p));
  const ext = fs.map((r) => ramp(r, 1.02, 1.2)).sort((x, y) => y - x);
  const open = (ext[0] + ext[1] + ext[2]) / 3;          // 最好的三隻手指
  const fist = fs.filter((r) => r < 1.0).length >= 3 ? 1 : 0; // 至少三隻手指彎起來
  const c = [(w[0] + P(5)[0] + P(9)[0] + P(17)[0]) / 4, (w[1] + P(5)[1] + P(9)[1] + P(17)[1]) / 4];
  return { open, fist, c, palm };
}

export default {
  name: 'summonHammer',
  needs: 'hands',
  fastHands: true, // 往下揮很快，手部模型每次都跑
  description: '召喚雷神之鎚：手臂伸出去、手掌張開停住 hold 毫秒＝鎚子飛過來握在手上；握著時用力往下揮＝雷擊（info.strike）；握拳後再張開手＝放開（info.push）',
  params: {
    hold: '手掌張開要停多久才召喚（毫秒），預設 2000',
    swing: '雷擊：0.35 秒內往下揮多遠（幾個手掌長），預設 1.3',
    gap: '兩次雷擊之間至少隔多久（毫秒），預設 900',
    lostMs: '握著時手不見多久就算放掉（毫秒），預設 600',
    releaseMs: '握拳之後張開手停多久算放開（毫秒），預設 450',
  },
  create(params = {}) {
    let held = false, since = null, lastOk = -1e9, track = null, seen = -1e9, hist = [], sawFist = false, openSince = null;
    let strikeId = 0, strikeAt = -1e9, strike = null, pushAt = -1e9, prog = 0;
    const reset = () => { held = false; since = null; lastOk = -1e9; track = null; seen = -1e9; hist = []; sawFist = false; openSince = null; strike = null; pushAt = -1e9; prog = 0; };
    return {
      reset,
      update(frame, now = performance.now(), cfg = {}) {
        const a = frame.aspect || 1;
        const hs = frame.hands || [];
        const holdMs = cfg.hold ?? params.hold ?? 2000;
        const swing = cfg.swing ?? params.swing ?? 1.3;
        const lostMs = params.lostMs ?? 600;
        const ms = hs.map((h) => ({ h, ...measure(h, a) }));
        let text;

        if (!held) {
          let face = null, faceL = 0;
          if (frame.face?.pts) { const f = pt(frame.face.pts, 10, a), c = pt(frame.face.pts, 152, a); face = [(f[0] + c[0]) / 2, (f[1] + c[1]) / 2]; faceL = dist(f, c); }
          const cand = ms.map((m) => {
            const away = face && faceL > 0 ? ramp(dist(m.c, face) / faceL, 0.75, 1.0) : 1;
            return { ...m, q: Math.min(m.open, away) };
          });
          const ok = cand.filter((m) => m.q >= 0.6);
          const best = cand.sort((x, y) => y.q - x.q)[0];
          // 兩隻手都張開伸出去＝別的動作（Absolute Cinema、元氣彈），不算
          if (ok.length === 1) {
            if (track && dist(ok[0].c, track.c) > ok[0].palm * 2.5) since = null; // 換了一隻手／跳很遠＝重新算
            since ??= now; lastOk = now; track = ok[0];
          } else if (now - lastOk > 300) { since = null; track = null; }
          prog = since != null ? Math.min(1, (now - since) / holdMs) : 0;
          if (prog >= 1 && track) {
            held = true; seen = now; hist = [{ t: now, c: track.c, s: track.palm }]; sawFist = false; openSince = null; strike = null;
          }
          text = `⚡ 伸手張開 ${(best?.q ?? 0).toFixed(2)} · 召喚 ${Math.round(prog * 100)}%${ok.length > 1 ? '（兩隻手都伸出來了）' : ''}${hs.length ? '' : '（沒看到手）'}`;
          if (!held) {
            const t0 = track || best;
            return { score: 0.5 * prog, info: { text, ball: t0 ? { x: t0.c[0], y: t0.c[1], r: t0.palm } : null, hands: t0 ? [t0.h] : [], aspect: a } };
          }
        }

        // ---- 握著鎚子 ----
        let cur = null;
        if (track) {
          let bd = Infinity;
          for (const m of ms) { const d = dist(m.c, track.c); if (d < bd && d < Math.max(0.25, track.palm * 3)) { bd = d; cur = m; } }
        }
        if (cur) {
          track = cur; seen = now;
          hist.push({ t: now, c: cur.c, s: cur.palm });
          hist = hist.filter((p) => now - p.t <= 450);
          if (cur.fist) sawFist = true;
          // 雷擊：0.35 秒內往下揮 ≥ swing 個手掌長
          if (now - strikeAt > (params.gap ?? 900)) {
            for (const p of hist) {
              if (now - p.t > 350) continue;
              const dy = cur.c[1] - p.c[1], dx = cur.c[0] - p.c[0], s = Math.max(p.s, cur.palm);
              if (dy >= swing * s && dy > Math.abs(dx) * 1.2) { strikeAt = now; strike = { id: ++strikeId, dx, dy, t: now }; hist = [hist[hist.length - 1]]; break; }
            }
          }
          // 放開：看過握拳 → 張開停住 releaseMs
          if (sawFist && cur.open >= 0.8 && !cur.fist) { openSince ??= now; if (now - openSince >= (params.releaseMs ?? 450)) { pushAt = now; held = false; } }
          else openSince = null;
        } else if (track && now - seen < 250 && now - strikeAt > (params.gap ?? 900) && hist.length > 1) {
          // 揮太快抓不到：不見前已經往下 ≥ 0.6 swing
          const last = hist[hist.length - 1];
          for (const p of hist) {
            const dy = last.c[1] - p.c[1], dx = last.c[0] - p.c[0];
            if (last.t - p.t <= 350 && dy >= swing * 0.6 * last.s && dy > Math.abs(dx) * 1.2) { strikeAt = now; strike = { id: ++strikeId, dx, dy, t: now }; hist = []; break; }
          }
        }
        if (held && now - seen > lostMs) held = false;
        const push = now - pushAt < 300;
        if (!held) { since = null; track = push ? track : null; prog = 0; }
        text = `⚡ 握著雷神之鎚${cur ? (cur.fist ? '（握拳）' : '（手張開）') : '（沒看到手）'}${now - strikeAt < 600 ? ' · 雷擊！' : ''}${push ? ' · 放開' : ''}`;
        const t0 = cur || track;
        return {
          score: held ? 1 : 0,
          info: { text, push, strike, ball: t0 ? { x: t0.c[0], y: t0.c[1], r: t0.palm } : null, hands: cur ? [cur.h] : [], aspect: a },
        };
      },
    };
  },
};
