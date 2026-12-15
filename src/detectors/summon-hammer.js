// 觸發器：召喚雷神之鎚——手臂伸出去、手掌正面張開，停住 hold 毫秒（預設 2 秒）＝鎚子飛過來；之後鎚子一直握在這隻手上。
// 配合持續型效果 mjolnir（continuous）：
//   - 等待中：分數＝0.5 × 進度（一定低於門檻，面板看得到在累積），進度滿了才變 1 → 引擎開始 charge＝鎚子飛過來、握在手上。
//     維持時間在觸發器裡自己算（引擎的全域維持時間使用者調得很短，不能拿來等 2 秒）。
//   - 握著：用位置追同一隻手（不看左右標籤），分數一直 1；手不見超過 lostMs（1.5 秒）才 0（引擎 grace 後 cancel＝鎚子掉下去）。
//     0.15.1 使用者：往下揮的時候鎚子掉下去 → 揮太快手部模型會抓不到手、手糊掉會被看成張開 → 手不見要等更久才算放開；
//     放開要「握拳過、再張開停住 releaseMs（700）而且手幾乎沒動」才算（揮動中的模糊不會誤放）。
//   - 雷擊：握著時同一隻手 0.35 秒內往下 ≥ swing 個手掌長（往下 > 左右 1.2 倍）→ info.strike＝{id, big}（效果看 id 有沒有變）。
//     揮太快手會糊掉抓不到：不見前已經往下 ≥ 0.6 swing 也算。
//   - 0.15.1 集雷：握著鎚子舉過頭頂停住 chargeHold（2 秒）→ info.charged＝true（閃電一直劈在鎚子上）；這時往下揮＝大雷擊（strike.big）。
//   - 0.15.1 甩鎚：手在頭頂附近快速畫圈（1 秒內繞超過 0.9 圈）→ info.spinning＝true（鎚子水平甩起來，越甩越快）；
//     甩著的時候手張開＝info.throw＝{id}（鎚子飛向鏡頭打一下再飛回來）。甩的時候不算雷擊、不算放開。
// 伸出去的手（使用者照片：手臂打直，手掌正面朝鏡頭，五指張開）：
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

// 1 秒內手繞著自己的中心轉了幾圈（帶正負號）、平均半徑（幾個手掌）
function spinOf(H, now) {
  const P = H.filter((p) => now - p.t <= 1000);
  if (P.length < 6) return { turns: 0, rad: 0 };
  const m = [0, 0]; for (const p of P) { m[0] += p.c[0] / P.length; m[1] += p.c[1] / P.length; }
  let sum = 0, rad = 0, prev = null;
  for (const p of P) {
    const an = Math.atan2(p.c[1] - m[1], p.c[0] - m[0]);
    rad += dist(p.c, m) / p.s / P.length;
    if (prev != null) { let d = an - prev; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; sum += d; }
    prev = an;
  }
  return { turns: sum / (2 * Math.PI), rad };
}

export default {
  name: 'summonHammer',
  needs: 'hands',
  binary: true,    // 分數只有 0／1（握著沒有），調門檻沒有用
  fastHands: true, // 往下揮、甩鎚很快，手部模型每次都跑
  description: '召喚雷神之鎚：手臂伸出去、手掌正面張開停住 hold 毫秒＝鎚子飛過來握在手上；往下揮＝雷擊（info.strike）；舉過頭停 2 秒＝集雷（info.charged），再往下揮＝大雷擊；頭頂畫圈＝甩鎚（info.spinning），甩著張手＝丟出去打鏡頭再飛回來（info.throw）；握拳後張開停住＝放開（info.push）',
  params: {
    hold: '手掌張開要停多久才召喚（毫秒），預設 2000',
    swing: '雷擊：0.45 秒內往下揮多遠（幾個手掌長），預設 0.9',
    gap: '兩次雷擊之間至少隔多久（毫秒），預設 900',
    lostMs: '握著時手不見多久就算放掉（毫秒），預設 1500',
    releaseMs: '握拳之後張開手停多久算放開（毫秒），預設 700',
    chargeHold: '舉高停多久開始集雷（毫秒），預設 1200；舉越久畫面越暗、雷越多（info.chargeMs）',
  },
  create(params = {}) {
    let held, since, lastOk, track, seen, hist, sawFist, openSince, strikeId = 0, strikeAt, strike, pushAt, prog;
    let face, faceL, raiseSince, lowSince = null, charged, spinUntil, spinOpen, throwId = 0, thr, throwAt;
    const reset = () => {
      held = false; since = null; lastOk = -1e9; track = null; seen = -1e9; hist = []; sawFist = false; openSince = null;
      strikeAt = -1e9; strike = null; pushAt = -1e9; prog = 0; face = null; faceL = 0;
      raiseSince = null; charged = false; spinUntil = -1e9; spinOpen = null; thr = null; throwAt = -1e9;
    };
    reset();
    return {
      reset,
      update(frame, now = performance.now(), cfg = {}) {
        const a = frame.aspect || 1;
        const hs = frame.hands || [];
        const holdMs = cfg.hold ?? params.hold ?? 2000;
        const swing = cfg.swing ?? params.swing ?? 0.9;
        const gap = params.gap ?? 900;
        const lostMs = params.lostMs ?? 1500;
        const ms = hs.map((h) => ({ h, ...measure(h, a) }));
        // 臉（額頭 10、下巴 152）：沒看到臉時沿用上次的
        if (frame.face?.pts) {
          const f = pt(frame.face.pts, 10, a), c = pt(frame.face.pts, 152, a);
          face = { top: f, c: [(f[0] + c[0]) / 2, (f[1] + c[1]) / 2] }; faceL = dist(f, c);
        }
        let text;

        if (!held) {
          const cand = ms.map((m) => {
            const away = face && faceL > 0 ? ramp(dist(m.c, face.c) / faceL, 0.75, 1.0) : 1;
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
            raiseSince = null; charged = false; spinUntil = -1e9; spinOpen = null; thr = null;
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
          for (const m of ms) { const d = dist(m.c, track.c); if (d < bd && d < Math.max(0.3, track.palm * 4)) { bd = d; cur = m; } }
        }
        const thrown = now - throwAt < 2600; // 丟出去、飛回來的途中：不算放開、不算雷擊
        if (cur) {
          track = cur; seen = now;
          hist.push({ t: now, c: cur.c, s: cur.palm });
          hist = hist.filter((p) => now - p.t <= 1100);
          if (cur.fist) sawFist = true;
          // 甩鎚：手在頭頂附近（比額頭低不超過 0.5 臉長）快速畫圈
          const high = face && faceL > 0 ? cur.c[1] < face.top[1] + faceL * 0.5 : cur.c[1] < 0.45;
          const sp = spinOf(hist, now);
          if (!thrown && high && Math.abs(sp.turns) >= 0.9 && sp.rad >= 0.15) spinUntil = now + 700;
          const spinning = now < spinUntil;
          // 甩著的時候手張開＝丟出去
          if (spinning && cur.open >= 0.6 && !cur.fist) {
            spinOpen ??= now;
            if (now - spinOpen >= 150) { thr = { id: ++throwId, t: now }; throwAt = now; spinUntil = -1e9; spinOpen = null; charged = false; hist = []; sawFist = false; }
          } else spinOpen = null;
          // 集雷：舉高（0.17.1 放寬：手掌中心到額頭高度就算，以前要再高 0.2 臉長，使用者說很少觸發）停住 chargeHold
          const above = face && faceL > 0 ? cur.c[1] < face.top[1] + faceL * 0.1 : cur.c[1] < 0.25;
          if (above && !spinning && !thrown) { lowSince = null; raiseSince ??= now; if (now - raiseSince >= (params.chargeHold ?? 1200)) charged = true; }
          else if (!charged) raiseSince = null;
          else { lowSince ??= now; if (now - lowSince > 1500) { charged = false; raiseSince = null; } } // 集雷後放下來沒揮：1.5 秒後雷雨散掉
          // 雷擊：0.45 秒內往下揮 ≥ swing 個手掌長（0.17.1 放寬：swing 1.3→0.9、往下 > 左右 0.8 倍）；
          // 剛才手不見（舉太高出畫面、揮太快）也拿不見之前的位置比（0.8 秒內）
          if (!spinning && !thrown && now - strikeAt > gap) {
            const back = hist.length > 1 && now - hist[hist.length - 2].t > 150 ? 800 : 450;
            // 要「直直往下」：位移 ÷ 走過的路徑 ≥ 0.8（畫圈甩鎚的半圈也會往下，但走的是弧線）
            const pathFrom = (i) => { let L = 0; for (let j = i + 1; j < hist.length; j++) L += dist(hist[j].c, hist[j - 1].c); return L; };
            for (let i = 0; i < hist.length; i++) {
              const p = hist[i];
              if (now - p.t > back) continue;
              const dy = cur.c[1] - p.c[1], dx = cur.c[0] - p.c[0], s = Math.max(p.s, cur.palm);
              if (dy >= swing * s && dy > Math.abs(dx) * 0.8 && Math.hypot(dx, dy) >= 0.8 * pathFrom(i)) { strikeAt = now; strike = { id: ++strikeId, big: charged, power: charged ? Math.min(1, (now - (raiseSince ?? now)) / 5000) : 0, t: now }; charged = false; raiseSince = null; hist = [hist[hist.length - 1]]; break; }
            }
          }
          // 放開：握拳過 → 張開停住 releaseMs，而且這段時間手幾乎沒動（揮動中糊掉的手不算）
          const still = hist.filter((p) => now - p.t <= (params.releaseMs ?? 700)).every((p) => dist(p.c, cur.c) < cur.palm * 0.6);
          if (sawFist && !spinning && !thrown && cur.open >= 0.8 && !cur.fist) {
            openSince ??= now;
            if (now - openSince >= (params.releaseMs ?? 700) && still) { pushAt = now; held = false; }
          } else openSince = null;
        } else if (track && now - seen < 300 && now - strikeAt > gap && !thrown && now >= spinUntil && hist.length > 1) {
          // 揮太快抓不到：不見前已經往下 ≥ 0.6 swing
          const last = hist[hist.length - 1];
          for (const p of hist) {
            const dy = last.c[1] - p.c[1], dx = last.c[0] - p.c[0];
            if (last.t - p.t <= 450 && dy >= swing * 0.5 * last.s && dy > Math.abs(dx) * 0.8) { strikeAt = now; strike = { id: ++strikeId, big: charged, power: charged ? Math.min(1, (now - (raiseSince ?? now)) / 5000) : 0, t: now }; charged = false; raiseSince = null; hist = []; break; }
          }
        }
        // 0.17.1 舉高時手常常超出畫面上緣：最後看到在畫面上方（<0.2）就繼續算舉高、等久一點（4 秒）才算放掉
        const lastTop = hist.length && hist[hist.length - 1].c[1] < 0.2;
        if (!cur && lastTop && raiseSince != null && now - raiseSince >= (params.chargeHold ?? 1200)) charged = true;
        if (!cur && !lastTop && !charged && now - seen > 250) raiseSince = null;
        if (held && now - seen > (lastTop ? Math.max(lostMs, 4000) : lostMs)) held = false;
        const push = now - pushAt < 300;
        const spinning = held && now < spinUntil;
        if (!held) { since = null; track = push ? track : null; prog = 0; charged = false; }
        text = `⚡ 握著雷神之鎚${cur ? (cur.fist ? '（握拳）' : '（手張開）') : '（沒看到手）'}${charged ? ' · 集雷中' : raiseSince != null ? ' · 舉高' : ''}${spinning ? ' · 甩鎚' : ''}${now - throwAt < 600 ? ' · 丟出去！' : ''}${now - strikeAt < 600 ? ' · 雷擊！' : ''}${push ? ' · 放開' : ''}`;
        const t0 = cur || track;
        return {
          score: held ? 1 : 0,
          info: { text, push, strike, charged, chargeMs: charged && raiseSince != null ? now - raiseSince : 0, spinning, throw: thr, ball: t0 ? { x: t0.c[0], y: t0.c[1], r: t0.palm } : null, hands: cur ? [cur.h] : [], aspect: a },
        };
      },
    };
  },
};
