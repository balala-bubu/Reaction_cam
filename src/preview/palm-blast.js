// 掌心炮：手掌張開朝鏡頭停住 → 集氣 → 發射；一直張著會連發，放下或握拳就取消。
export const CHARGE = 700, FIRE = 850, REST = 650, GRACE = 220;
const clamp = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));

// 每隻手各自一台狀態機。palms＝armorControls 的 palms（side、x、y、r、dx、dy）；blocked＝這時不集氣（例如手在敲太陽穴）
export function palmBlast() {
  const guns = new Map();
  return (palms, now, blocked = false) => {
    const events = [];
    for (const p of palms) if (p.side && !guns.has(p.side)) guns.set(p.side, { side: p.side, charge: 0, seen: now, at: now, firedAt: -Infinity });
    for (const g of guns.values()) {
      const p = palms.find((q) => q.side === g.side), dt = Math.min(200, now - g.at);
      g.at = now;
      if (p) { g.seen = now; Object.assign(g, { x: p.x, y: p.y, r: p.r, dx: p.dx, dy: p.dy }); }
      const live = p && !blocked, gone = now - g.seen > GRACE || blocked;
      if (g.charge > 0 && gone) { g.charge = 0; events.push({ type: 'cancel', side: g.side }); }
      if (live && now - g.firedAt > FIRE + REST) {
        if (g.charge === 0) { events.push({ type: 'charge', side: g.side }); g.charge = 1e-6; }
        else g.charge = Math.min(1, g.charge + dt / CHARGE);
        if (g.charge === 1) {
          g.charge = 0; g.firedAt = now; g.shot = { x: g.x, y: g.y, r: g.r, dx: g.dx, dy: g.dy };
          events.push({ type: 'fire', side: g.side });
        }
      }
      if (gone && now - g.firedAt > FIRE) guns.delete(g.side);
    }
    return { guns: [...guns.values()], events };
  };
}

function glow(c, x, y, r, stops, alpha) {
  if (!(r > 0) || !(alpha > 0)) return;
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  stops.forEach(([o, color]) => g.addColorStop(o, color));
  c.globalAlpha = Math.min(1, alpha); c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
const CORE = [[0, '#ffffff'], [.22, 'rgba(226,250,255,.95)'], [.5, 'rgba(92,205,255,.42)'], [1, 'rgba(20,110,255,0)']];
const HAZE = [[0, 'rgba(150,225,255,.6)'], [.4, 'rgba(50,150,255,.26)'], [1, 'rgba(10,60,255,0)']];

// 全部用光疊加（專案的特效原則）：集氣光點往掌心收；發射是一道往掌心方向、越靠近鏡頭越粗的光
export function drawBlast(c, guns, now, reduced) {
  const { width: w, height: h } = c.canvas;
  for (const g of guns) {
    const age = now - g.firedAt, firing = age >= 0 && age < FIRE;
    if (!firing && !(g.charge > 0)) continue;
    c.canvas.hidden = false;
    c.save();
    const power = firing ? 1 - smooth((age - 260) / (FIRE - 260)) : 0;
    // 周圍變暗，光才跳得出來
    c.globalAlpha = firing ? .34 * power : .26 * smooth(g.charge);
    c.fillStyle = '#020817'; c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    if (g.charge > 0) {
      const q = smooth(g.charge), pulse = reduced ? 1 : 1 + .07 * Math.sin(now / 28);
      glow(c, g.x, g.y, g.r * (2 + 3.2 * q) * pulse, HAZE, .35 + .5 * q);
      glow(c, g.x, g.y, g.r * (.55 + .95 * q) * pulse, CORE, .4 + .6 * q);
      c.strokeStyle = '#a8ecff';
      for (let i = 0; i < 20; i++) {
        const t = (i * .618 + (reduced ? 0 : now / 420)) % 1, a = i * 2.4, R = g.r * (.7 + 3.4 * (1 - t));
        c.globalAlpha = t * q; c.lineWidth = Math.max(1, g.r * .05 * t);
        c.beginPath(); c.moveTo(g.x + Math.cos(a) * R, g.y + Math.sin(a) * R);
        c.lineTo(g.x + Math.cos(a) * R * .84, g.y + Math.sin(a) * R * .84); c.stroke();
      }
    }
    if (firing) {
      // 尾端鎖在發射當下的方向，根部跟著手走
      const s = g.shot, tilt = Math.min(1, Math.hypot(s.dx, s.dy)), far = Math.hypot(w, h);
      const reach = smooth(age / 110), tail = smooth((age - 330) / 420);
      const ex = s.dx * far * .95, ey = s.dy * far * .95;
      const flicker = reduced ? 1 : .93 + .07 * Math.sin(now / 13);
      const endR = g.r * (3.2 + 4.2 * (1 - tilt)), n = Math.round(6 + 60 * tilt); // 正對鏡頭時都疊在同一點，層數少才不會有網點
      for (const [stops, k, alpha] of [[HAZE, 2.1, .2], [CORE, .8, .3]]) {
        for (let i = 0; i < n; i++) {
          const t = i / (n - 1);
          if (t > reach || t < tail) continue;
          const r = g.r * .8 + (endR - g.r * .8) * t;
          glow(c, g.x + ex * t, g.y + ey * t, r * k * flicker, stops, Math.min(.5, power * alpha * 46 / n * (1 - .55 * t) * (tilt < .2 ? .4 : 1)));
        }
      }
      glow(c, g.x, g.y, g.r * 2.1 * flicker, CORE, power);
      // 往外噴的光絲
      c.strokeStyle = '#c9f5ff';
      for (let i = 0; i < 26; i++) {
        const a = i * 2.4, v = .5 + ((i * 7) % 10) / 10, t = smooth(age / (380 + 260 * v)), R = g.r * (1 + 7 * v * t);
        const x = g.x + ex * t * .3 + Math.cos(a) * R, y = g.y + ey * t * .3 + Math.sin(a) * R, L = g.r * .9 * (1 - t);
        c.globalAlpha = (1 - t) * .9; c.lineWidth = Math.max(1, g.r * .06 * (1 - t));
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); c.stroke();
      }
      // 衝擊圈＋一下全畫面閃光
      const t = clamp(age / 420);
      c.globalAlpha = (1 - t) ** 2 * .8; c.lineWidth = g.r * .35 * (1 - t) + 1; c.strokeStyle = '#7fdcff';
      c.beginPath(); c.arc(g.x, g.y, g.r * (1 + 6 * (1 - (1 - t) ** 3)), 0, Math.PI * 2); c.stroke();
      if (!reduced) { c.globalAlpha = .5 * (1 - clamp(age / 130)); c.fillStyle = '#bfeaff'; c.fillRect(0, 0, w, h); }
    }
    c.restore();
  }
}
