import { track } from '../lib/hand-track.js';
// 效果：金屬爪（持續型，continuous: true）。觸發器見 detectors/claw-flick.js
// 引擎階段：charge＝爪子伸出來、一直黏在手上（觸發器 armed 時分數一直 1）；再甩一下 info.push → fire＝收回；
//   面板測試按鈕直接開始時，觸發器沒 armed → graceMs 後 cancel（也是收回）。
// 爪子：三片刀刃從食指–中指、中指–無名指、無名指–小指的指根之間伸出，沿手腕→指根方向（F）。
//   用關鍵點的 3D（x, y, z；z 跟 x 同一個尺度）算手的座標系：F＝手腕→中指根、A＝小指根→食指根、N＝手背方向
//   （握拳時指節 PIP 在指根的掌心那邊，所以 N＝反過來；看不出來就沿用上次）。
//   刀刃是真的 3D 多邊形：橫切面像菱形（刀背有厚度、刀口是尖的），兩個斜面＋刀背，每一面依法線打光
//   （漫射＋高光＋假環境反射），所以拳頭轉的時候會看到不同的面、亮暗跟著變。畫家演算法由遠到近畫。
// 揮動：爪尖在畫面上移動夠快 → 走過的地方留下一下子的刀痕（白熱→橘光，很快淡掉）＋爪尖噴火花＋「唰」音效。
// 時間用畫面時鐘（assets.now）記，收回後還在飛的火花照樣淡完。

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const LIGHT = norm([-0.35, -0.8, -0.5]);           // 從左上前方打光（y 往下為正）
const HALF = norm([LIGHT[0], LIGHT[1], LIGHT[2] - 1]); // 高光用的半向量（眼睛在 -z）
const PAIRS = [[5, 9], [9, 13], [13, 17]];
const MAXP = 420;

export default {
  name: 'claws',
  continuous: true,
  stackable: true, // 爪子伸出時，蜘蛛絲／開槍／龜派氣功還是可以一起用
  description: '金屬爪：握拳往下甩一下，指節間伸出三片金屬爪、一直黏在手上跟著拳頭轉；揮動時爪尖噴火花、劃過的地方留下一下子的刀痕；再甩一下收回',
  params: {
    clawLen: '爪子長度（幾個手掌長），預設 1.45',
    outMs: '伸出來要多久，預設 150',
    inMs: '收回去要多久，預設 200',
    leadMs: '往前預測多久，補償偵測延遲（毫秒），預設 32；爪子落後手就調大，會超過手就調小',
    lostMs: '偵測暫時抓不到手時，爪子留著多久（毫秒），預設 420',
    minTravel: '一刀至少劃多遠才出聲（畫面高的幾倍），預設 0.12',
    stab: '往鏡頭刺穿螢幕：true 開、false 關，預設 false（0.10.3 使用者：太容易觸發，先關掉）',
    stabGrow: '往鏡頭刺：0.3 秒內手掌變大幾倍才算，預設 1.3',
    holeMs: '刺穿的洞留多久（毫秒），預設 1600',
    slashSpeed: '爪尖每秒移動幾個畫面高才算「揮」（出現火花、刀痕），預設 1.4',
    markMs: '刀痕停留多久，預設 450',
  },
  duration(o, phase) {
    if (phase === 'charge') return Infinity;
    return (o.inMs ?? 200) + 600; // 收回後讓火花、刀痕淡完
  },

  draw(ctx, w, h, t, o, assets) {
    const S = assets.state || (assets.state = {});
    const now = assets.now ?? performance.now();
    const phase = assets.phase || 'charge';
    const dt = Math.min(0.1, Math.max(0.001, (now - (S.last ?? now - 16)) / 1000));
    S.last = now;
    S.sparks ||= []; S.marks ||= [];
    const outMs = o.outMs ?? 150, inMs = o.inMs ?? 200;
    // 伸出：快速衝出去、超過一點點再彈回（easeOutBack）；收回：加速縮回去
    let e;
    if (phase === 'charge') { const k = clamp01(t / outMs); const c = 2.2; e = 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; }
    else e = 1 - clamp01(t / inMs) ** 2;
    const live = assets.live || {};
    const a = live.aspect || w / h;
    const quads = [], slits = [], edges = [], tipsNow = [];
    // 0.10.1 追手：偵測一秒只有約 15 次、而且比畫面晚一點 → 用最近兩次偵測的速度往前預測到「現在」；
    // 用位置配對每隻手（不看左右標籤／順序，標籤會跳）；偵測短暫抓不到（甩太快手糊掉）時爪子留著、照慣性移動，
    // lostMs 內抓回來就接上，超過才淡掉。
    S.tracks ||= [];
    if (live !== S.lastLive) { S.lastLive = live; ingest(S.tracks, live.hands || [], now, a); }
    const lostMs = o.lostMs ?? 420, leadMs = o.leadMs ?? 32;
    S.tracks = S.tracks.filter((tr) => now - tr.seen < lostMs);
    for (const tr of S.tracks) {
      const age = now - tr.seen;
      // 不分別預測每個關節，避免指節間距和爪面在移動時變形。
      const ahead = Math.min(age + leadMs, 65) / 1000 * smooth01((tr.spd - 0.12) / 0.3);
      const [vx, vy] = tr.filter.tr.vel;
      const step = Math.min(ahead, 0.35 * tr.size / (Math.hypot(vx * a, vy) || 1));
      const pred = tr.tgt.slice();
      for (let i = 0; i < 63; i += 3) { pred[i] += vx * step; pred[i + 1] += vy * step; }
      if (!tr.disp) tr.disp = pred;
      const kk = 1 - Math.exp(-dt / 0.025);
      tr.dt = dt;
      for (let i = 0; i < 63; i++) tr.disp[i] += (pred[i] - tr.disp[i]) * kk;
      tr.alpha = age < 300 ? 1 : 1 - (age - 300) / (lostMs - 300);
      if (e > 0.01) {
        const q0 = quads.length, edge0 = edges.length, slit0 = slits.length;
        const tips = buildHand(tr, a, {
          clawLen: live.clawLen ?? o.clawLen, spread: live.spread ?? o.spread,
        }, e, quads, slits, edges);
        for (let i = q0; i < quads.length; i++) quads[i].al = tr.alpha;
        for (let i = edge0; i < edges.length; i++) edges[i].k *= tr.alpha;
        for (let i = slit0; i < slits.length; i++) slits[i].k *= tr.alpha;
        tipsNow.push({ tr, tips });
      } else tr.tips = null;
    }

    // 揮動偵測（0.10.2）：爪尖速度≥slashSpeed 開始一刀，掉到一半以下超過 100ms 才算這刀結束（遲滯，不會一直斷開重來）；
    // 一刀劃過 minTravel 個畫面高才出聲，每刀只響一次、兩聲至少隔 350ms → 不會「啪啪啪」。
    const slashV = o.slashSpeed ?? 1.4, minTravel = o.minTravel ?? 0.12;
    S.holes ||= [];
    for (const { tr: H, tips } of tipsNow) {
      const fresh = now - H.seen < 150;
      if (H.tips && e > 0.9 && fresh) {
        let v = 0;
        for (let i = 0; i < tips.length; i++) v = Math.max(v, Math.hypot(tips[i][0] - H.tips[i][0], tips[i][1] - H.tips[i][1]) / dt);
        H.v = (H.v ?? v) * 0.4 + v * 0.6;
        if (!H.stroke && H.v >= slashV) {
          H.stroke = tips.map((p, i) => { const m = { pts: [{ x: H.tips[i][0], y: H.tips[i][1], t: now }], born: now }; S.marks.push(m); return m; });
          H.travel = 0; H.sounded = false; H.slowSince = null;
        }
        if (H.stroke) {
          if (H.v < slashV * 0.5) { H.slowSince ??= now; if (now - H.slowSince > 100) H.stroke = null; }
          else H.slowSince = null;
        }
        if (H.stroke) {
          H.travel += Math.hypot(tips[1][0] - H.tips[1][0], tips[1][1] - H.tips[1][1]);
          if (!H.sounded && H.travel >= minTravel) {
            H.sounded = true;
            if (now - (S.swishAt ?? -1e9) > 350) { S.swishAt = now; assets.sfx?.(o.slashSound, o.fallbackSlash); }
          }
          tips.forEach((p, i) => {
            H.stroke[i].pts.push({ x: p[0], y: p[1], t: now });
            if (H.v < slashV * 0.7) return;
            const dx = p[0] - H.tips[i][0], dy = p[1] - H.tips[i][1], d = Math.hypot(dx, dy) || 1e-6;
            const n = Math.min(5, 1 + Math.floor((H.v / slashV) * 1.5));
            for (let j = 0; j < n && S.sparks.length < MAXP; j++) {
              const ang = Math.atan2(-dy, -dx) + (Math.random() - 0.5) * 2.4; // 往後噴、散開
              const sp = h * (0.35 + Math.random() * 1.1);
              S.sparks.push({ x: p[0] * h - dx * h * Math.random(), y: p[1] * h - dy * h * Math.random(), vx: Math.cos(ang) * sp + (dx / d) * h * 0.3, vy: Math.sin(ang) * sp - h * 0.25, born: now, life: 220 + Math.random() * 380, w: 0.8 + Math.random() * 1.4 });
            }
          });
        }
      } else H.stroke = null;
      // 往鏡頭刺（0.10.2）：0.3 秒內手掌在畫面上變大 ≥ stabGrow 倍 → 三個爪尖刺穿螢幕（裂洞＋白閃＋震一下＋音效）
      if (o.stab && e > 0.9 && fresh && H.sizes?.length > 1 && now - (H.stabAt ?? -1e9) > 700) {
        const cur = H.sizes[H.sizes.length - 1];
        let mn = Infinity; for (const z of H.sizes) if (cur.t - z.t <= 300) mn = Math.min(mn, z.s);
        if (cur.s / mn >= (o.stabGrow ?? 1.3)) {
          H.stabAt = now; H.sizes = [cur];
          S.shakeAt = now;
          const ang = H.F ? Math.atan2(H.F[1], H.F[0]) : -Math.PI / 2;
          for (const p of tips) S.holes.push(makeHole(p[0] * h, p[1] * h, cur.s * h, now, ang + (Math.random() - 0.5) * 0.3));
          if (S.holes.length > 12) S.holes.splice(0, S.holes.length - 12);
          assets.sfx?.(o.stabSound, o.fallbackStab);
        }
      }
      H.tips = tips;
    }

    // ---- 畫 ----
    // 刺穿：先畫裂洞（在爪子底下），整個畫面震一下
    const holeMs = o.holeMs ?? 1600;
    S.holes = S.holes.filter((q) => now - q.born < holeMs);
    for (const q of S.holes) drawHole(ctx, q, now - q.born, holeMs, w, h);
    ctx.save();
    const sk = S.shakeAt != null ? 1 - clamp01((now - S.shakeAt) / 180) : 0;
    if (sk > 0) ctx.translate((Math.random() - 0.5) * h * 0.02 * sk, (Math.random() - 0.5) * h * 0.02 * sk);
    // 指節間的開口（爪子從這裡出來）
    for (const s of slits) {
      const r = s.r * h;
      const g = ctx.createRadialGradient(s.x * h, s.y * h, 0, s.x * h, s.y * h, r);
      g.addColorStop(0, `rgba(15,24,37,${0.55 * s.k})`);
      g.addColorStop(1, 'rgba(15,24,37,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(s.x * h, s.y * h, r, 0, Math.PI * 2); ctx.fill();
    }
    // 刀刃：由遠到近
    quads.sort((p, q) => q.z - p.z);
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(0.6, h / 1400);
    ctx.strokeStyle = 'rgba(20,24,30,0.55)';
    ctx.lineWidth = Math.max(1.5, h / 450);
    for (const q of quads) {
      ctx.globalAlpha = q.al ?? 1;
      ctx.beginPath();
      ctx.moveTo(q.p[0][0] * h, q.p[0][1] * h);
      for (let i = 1; i < 4; i++) ctx.lineTo(q.p[i][0] * h, q.p[i][1] * h);
      ctx.closePath(); ctx.stroke();
    }
    ctx.lineWidth = Math.max(0.6, h / 1400);
    for (const q of quads) {
      ctx.globalAlpha = q.al ?? 1;
      ctx.fillStyle = ctx.strokeStyle = q.c;
      ctx.beginPath();
      ctx.moveTo(q.p[0][0] * h, q.p[0][1] * h);
      for (let i = 1; i < 4; i++) ctx.lineTo(q.p[i][0] * h, q.p[i][1] * h);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // 刀口的細亮線
    ctx.lineWidth = Math.max(0.8, h / 900);
    ctx.lineCap = 'round';
    for (const ed of edges) {
      ctx.strokeStyle = `rgba(235,245,255,${0.55 * ed.k})`;
      ctx.beginPath();
      ed.pts.forEach((p, i) => (i ? ctx.lineTo(p[0] * h, p[1] * h) : ctx.moveTo(p[0] * h, p[1] * h)));
      ctx.stroke();
    }
    // 剛伸出來那一下爪尖閃一下
    if (phase === 'charge' && t > outMs * 0.6 && t < outMs + 260) {
      const k = 1 - clamp01((t - outMs * 0.6) / 300);
      ctx.globalCompositeOperation = 'lighter';
      for (const { tips } of tipsNow) for (const p of tips) glint(ctx, p[0] * h, p[1] * h, h * 0.045 * k, k);
      ctx.globalCompositeOperation = 'source-over';
    }

    // 刀痕＋火花（疊加發光）
    ctx.globalCompositeOperation = 'lighter';
    const markMs = o.markMs ?? 450;
    S.marks = S.marks.filter((m) => m.pts.length && now - m.pts[m.pts.length - 1].t < markMs);
    for (const m of S.marks) drawMark(ctx, m, now, markMs, h);
    S.sparks = S.sparks.filter((p) => now - p.born < p.life);
    for (const p of S.sparks) {
      const age = (now - p.born) / 1000, k = (now - p.born) / p.life;
      const x = p.x + p.vx * age, y = p.y + p.vy * age + 1.1 * h * age * age;
      const vx = p.vx, vy = p.vy + 2.2 * h * age;
      ctx.strokeStyle = `rgba(255,${Math.round(235 - 140 * k)},${Math.round(160 - 150 * k)},${1 - k})`;
      ctx.lineWidth = p.w * (h / 720) * (1 - k * 0.5);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - vx * 0.022, y - vy * 0.022); ctx.stroke();
    }
    ctx.restore();
  },
};

// 算一隻手的三片爪子，把要畫的面放進 quads；回傳三個爪尖（畫面座標，單位畫面高）
function buildHand(H, a, o, e, quads, slits, edges) {
  const d = H.disp;
  const P = (i) => [d[i * 3] * a, d[i * 3 + 1], d[i * 3 + 2] * a];
  const palm0 = Math.max(len(sub(P(9), P(0))), Math.hypot((d[27] - d[0]) * a, d[28] - d[1])) || 0.1;
  // 0.10.2 去抖：手掌長（爪子長度）、手的方向都再平滑一次；轉得快時平滑少一點
  const kt = 1 - Math.exp(-(H.dt || 0.016) / (0.03 + 0.07 * (1 - smooth01(H.spd / 0.6))));
  H.palm = H.palm ? H.palm + (palm0 - H.palm) * (1 - Math.exp(-(H.dt || 0.016) / 0.15)) : palm0;
  const palm = H.palm;
  H.F = H.F ? norm(add(H.F, mul(sub(norm(sub(P(9), P(0))), H.F), kt))) : norm(sub(P(9), P(0)));
  const F = H.F;
  const A0 = sub(P(5), P(17));
  const normal = cross(A0, F);
  // 側面指根重疊時保持上次法向，避免接近零的向量被放大。
  const Nc = H.N && len(normal) < palm * 0.15 ? mul(H.N, H.sign) : norm(normal);
  // 手背方向：握拳時 PIP（6,10,14,18）在指根（5,9,13,17）的掌心那一側
  const pip = sub(mean(P, [6, 10, 14, 18]), mean(P, [5, 9, 13, 17]));
  const pw = dot(pip, Nc);
  // 手背方向要連續 6 格都說反了才翻面（偶爾一格看錯，爪子不會整片翻過去）
  if (Math.abs(pw) > palm * 0.18 && H.orientationAt !== H.seen) {
    H.orientationAt = H.seen;
    const want = pw > 0 ? -1 : 1;
    if (!H.signSet) { H.sign = want; H.signSet = true; }
    else if (want !== H.sign) { if (++H.flipVotes >= 6) { H.sign = want; H.flipVotes = 0; } }
    else H.flipVotes = 0;
  }
  H.flipVotes ||= 0;
  const N1 = mul(Nc, H.sign);
  if (!H.N) H.N = N1;
  else if (dot(H.N, N1) > -0.5) H.N = norm(add(H.N, mul(sub(N1, H.N), kt)));
  else if (H.lastVote !== H.seen) {
    H.lastVote = H.seen;
    if (++H.reverseCount >= 3) { H.N = N1; H.reverseCount = 0; }
  }
  if (dot(H.N, N1) > 0) H.reverseCount = 0;
  const A = norm(cross(F, H.N));
  const N = cross(A, F);
  // 以四個指根中心固定三條間距，少量保留個人指節曲線。
  const knuckles = mean(P, [5, 9, 13, 17]);
  const span = Math.max(0.5 * palm, Math.min(1.15 * palm, len(A0)));
  H.span = (H.span ?? span) + (span - (H.span ?? span)) * kt;
  const lateral = dot(A, A0) < 0 ? mul(A, -1) : A;
  const L = (o.clawLen ?? 1.45) * palm;
  const wd = 0.17 * palm, th = 0.09 * palm;
  const s0 = 1 - e;                    // 還藏在手裡的那段
  const tips = [];
  PAIRS.forEach(([i, j], c) => {
    const spread = (1 - c) * (o.spread ?? 0.08);     // 三片微微張開
    const Fk = norm(add(F, mul(lateral, spread)));
    const anchor = add(knuckles, mul(lateral, (1 - c) * H.span / 3));
    const root = add(mul(anchor, 0.7), mul(add(P(i), P(j)), 0.15));
    const base = add(add(root, mul(N, 0.08 * palm)), mul(F, 0.04 * palm));
    slits.push({ x: base[0], y: base[1], r: wd * 0.9, k: clamp01(e * 3) });
    const n = 16;
    const ring = [];
    for (let k = 0; k <= n; k++) {
      const s = s0 + (1 - s0) * (k / n);
      const u = (s - s0) * L * (c === 1 ? 1 : 0.94);
      const bend = 0.06 * L * s * s;     // 稍微往手背那邊彎
      const vs = bend + wd / 2 - (s > 0.8 ? wd * 0.35 * ((s - 0.8) / 0.2) ** 2 : 0);
      const ve = bend - wd / 2 + (s > 0.5 ? wd * 0.65 * ((s - 0.5) / 0.5) ** 1.4 : 0);
      const tk = th * Math.max(0, 1 - s ** 6) / 2;
      const o0 = add(base, mul(Fk, u));
      const sp = add(o0, mul(N, vs));
      ring.push({ Sp: add(sp, mul(A, tk)), Sm: add(sp, mul(A, -tk)), E: add(o0, mul(N, ve)), C: add(o0, mul(N, (vs + ve) / 2)), u });
    }
    const tip = ring[n].E;
    tips.push([tip[0], tip[1]]);
    edges.push({ pts: ring.map((r) => r.E), k: clamp01(e * 2) });
    for (let k = 0; k < n; k++) {
      const r0 = ring[k], r1 = ring[k + 1];
      const occl = 0.55 + 0.45 * clamp01(r0.u / (0.15 * L)); // 靠近手的地方暗一點
      face(quads, [r0.Sp, r1.Sp, r1.E, r0.E], r0.C, occl, 0);
      face(quads, [r0.Sm, r0.E, r1.E, r1.Sm], r0.C, occl, 0);
      face(quads, [r0.Sp, r0.Sm, r1.Sm, r1.Sp], r0.C, occl, 1);
    }
  });
  return tips;
}

// 新的一次偵測：用位置配對到現有的手（手腕＋中指根），更新速度
function ingest(tracks, hands, now, a) {
  const used = new Set();
  const cen = (p) => [(p[0] + p[27]) * 0.5 * a, (p[1] + p[28]) * 0.5];
  for (const hd of hands) {
    const c = cen(hd.pts);
    const sz = Math.hypot((hd.pts[27] - hd.pts[0]) * a, hd.pts[28] - hd.pts[1]) || 0.1;
    let best = null, bd = Infinity;
    for (const tr of tracks) {
      if (used.has(tr)) continue;
      const pc = cen(tr.disp || tr.tgt);
      const d = Math.hypot(c[0] - pc[0], c[1] - pc[1]);
      if (d < bd) { bd = d; best = tr; }
    }
    if (!best || bd > Math.max(0.18, sz * 2.5)) {
      best = { filter: {}, sign: -1, flipVotes: 0, reverseCount: 0, sizes: [] };
      tracks.push(best);
    }
    used.add(best);
    track(best.filter, hd.pts, now, hd.sampleAt);
    const f = best.filter.tr;
    if (!f) { tracks.splice(tracks.indexOf(best), 1); continue; }
    if (f.seen === best.seen) continue;
    if (f.seen - best.seen > 180) {
      best.disp = best.tips = best.stroke = null;
      best.travel = 0;
    }
    best.tgt = f.tgt; best.seen = f.seen; best.spd = f.spd; best.size = sz;
    best.sizes = best.sizes.filter(z => now - z.t <= 400);
    best.sizes.push({ s: sz, t: now });
  }
  // 最多兩隻手
  if (tracks.length > 2) { tracks.sort((x, y) => y.seen - x.seen); tracks.length = 2; }
}

const smooth01 = (x) => { const k = clamp01(x); return k * k * (3 - 2 * k); };

// 刺穿的洞：三道撕開的裂口（中間黑、邊緣亮），四周放射裂痕＋一圈碎裂
function makeHole(x, y, size, now, rot) {
  const R = size * 0.45;
  const cracks = [];
  const n = 6 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    let aa = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.7, px = 0, py = 0;
    const pts = [[0, 0]], L = R * (1 + Math.random() * 1.6), seg = 4;
    for (let k = 0; k < seg; k++) { aa += (Math.random() - 0.5) * 0.6; px += Math.cos(aa) * L / seg; py += Math.sin(aa) * L / seg; pts.push([px, py]); }
    cracks.push(pts);
  }
  return { x, y, R, cracks, rot, born: now };
}
function drawHole(ctx, q, age, life, w, h) {
  const fade = age < life - 400 ? 1 : (life - age) / 400;
  const pop = Math.min(1, age / 60);
  ctx.save();
  ctx.translate(q.x, q.y);
  if (age < 90) { // 白閃
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, q.R * 3);
    g.addColorStop(0, `rgba(255,255,255,${0.8 * (1 - age / 90)})`); g.addColorStop(1, 'rgba(200,220,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, q.R * 3, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.globalAlpha = fade;
  ctx.lineCap = 'round';
  // 裂痕：深色底線＋亮邊
  for (const [col, lw] of [['rgba(0,0,0,0.45)', 2.4], ['rgba(255,255,255,0.75)', 1]]) {
    ctx.strokeStyle = col; ctx.lineWidth = lw * (h / 720);
    for (const c of q.cracks) {
      ctx.beginPath();
      c.forEach(([px, py], i) => (i ? ctx.lineTo(px * pop, py * pop) : ctx.moveTo(px, py)));
      ctx.stroke();
    }
  }
  // 撕開的裂口（沿爪子方向的細長菱形）
  ctx.rotate(q.rot);
  const L = q.R * 0.9 * pop, W = q.R * 0.22 * pop;
  ctx.fillStyle = 'rgba(8,8,10,0.92)';
  ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(0, -W); ctx.lineTo(L, 0); ctx.lineTo(0, W); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(230,240,255,0.85)'; ctx.lineWidth = 1.2 * (h / 720); ctx.stroke();
  ctx.restore();
}

function mean(P, ids) { let s = [0, 0, 0]; for (const i of ids) s = add(s, P(i)); return mul(s, 1 / ids.length); }

// 一個面：算法線（朝外）、背面不畫、打光算顏色
function face(quads, p, center, occl, isSpine) {
  let n = cross(sub(p[1], p[0]), sub(p[3], p[0]));
  if (len(n) < 1e-9) n = cross(sub(p[2], p[1]), sub(p[0], p[1]));
  n = norm(n);
  const mid = mul(add(add(p[0], p[1]), add(p[2], p[3])), 0.25);
  if (dot(n, sub(mid, center)) < 0) n = mul(n, -1);
  if (n[2] > 0.02) return; // 背對鏡頭（眼睛在 -z）
  const diff = Math.max(0, dot(n, LIGHT));
  const spec = Math.max(0, dot(n, HALF)) ** 36;
  // 假環境反射：反射方向朝上＝亮的天花板，朝下＝暗
  const r = sub([0, 0, 1], mul(n, 2 * n[2]));
  const env = clamp01(0.45 - 0.75 * r[1]);
  const stripe = Math.exp(-(((r[1] + 0.18) / 0.16) ** 2));
  const b = (isSpine ? 0.68 : 0.89 + 0.4 * stripe) * occl;
  const R = Math.min(255, (62 + 85 * diff + 150 * env) * b + 255 * spec);
  const G = Math.min(255, (68 + 88 * diff + 156 * env) * b + 255 * spec);
  const B = Math.min(255, (78 + 94 * diff + 168 * env) * b + 255 * spec);
  quads.push({ p, z: mid[2], c: `rgb(${R | 0},${G | 0},${B | 0})` });
}

function glint(ctx, x, y, r, k) {
  if (r <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,255,255,${k})`);
  g.addColorStop(1, 'rgba(180,210,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = `rgba(255,255,255,${0.9 * k})`;
  ctx.lineWidth = Math.max(1, r * 0.06);
  ctx.beginPath(); ctx.moveTo(x - r * 1.6, y); ctx.lineTo(x + r * 1.6, y); ctx.moveTo(x, y - r * 1.6); ctx.lineTo(x, y + r * 1.6); ctx.stroke();
}

// 刀痕：沿爪尖走過的路徑，中間白熱、外圈橘色光，越舊越細越淡
function drawMark(ctx, m, now, markMs, h) {
  const pts = m.pts;
  if (pts.length < 2) return;
  ctx.lineCap = 'round';
  for (const pass of [0, 1]) {
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1], p1 = pts[i];
      const k = 1 - clamp01((now - p1.t) / markMs);
      if (k <= 0) continue;
      // 兩端細、中間粗（像一刀劃開）
      const along = i / (pts.length - 1);
      const taper = Math.sin(Math.PI * Math.min(1, Math.max(0.15, along))) * 0.7 + 0.3;
      const wv = h * 0.006 * taper * (0.4 + 0.6 * k);
      if (pass === 0) { ctx.strokeStyle = `rgba(255,120,30,${0.35 * k})`; ctx.lineWidth = wv * 4; }
      else { ctx.strokeStyle = `rgba(255,${Math.round(200 + 55 * k)},${Math.round(150 + 105 * k)},${0.95 * k})`; ctx.lineWidth = wv; }
      ctx.beginPath(); ctx.moveTo(p0.x * h, p0.y * h); ctx.lineTo(p1.x * h, p1.y * h); ctx.stroke();
    }
  }
}

