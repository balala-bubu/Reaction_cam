// Screen coordinates in pixels, time in milliseconds from launch command.
const unit = x => Math.max(0, Math.min(1, x));
const smooth = x => unit(x) ** 2 * (3 - 2 * unit(x));
export const impact = 2100;
export const duration = 3100;
// 飛出畫面後停在這個時間點（裝甲在 0.9～1.4 秒之間在畫面外），召回後才降落
export const HOLD = 1150;
export const advanceFlight = (ms, dt, recalled) => Math.min(duration, ms + dt, recalled || ms > HOLD ? Infinity : HOLD);

export function flight(ms, height, reducedMotion = false) {
  const lift = unit((ms - 300) / 600);
  const descent = unit((ms - 1400) / 700);
  const age = ms - impact;
  const shake = reducedMotion || age < 0 ? 0 : 7 * (1 - unit(age / 320)) ** 2;
  return {
    y: height * (.04 * (ms > 0 && ms < 300 ? Math.sin(Math.PI * ms / 300) : 0)
      - 1.25 * (lift ** 2 - descent ** 2)),
    thrust: smooth(ms / 300) * (1 - smooth((ms - 850) / 150)),
    kneel: smooth((ms - 1750) / 350) * (1 - smooth((age - 510) / 490)),
    dx: shake * Math.sin(age * .17),
    dy: shake * Math.cos(age * .11),
    age
  };
}

// Local +X points backwards along the incoming part's path.
export function plume(ctx, x, y, angle, length, ms) {
  if (!(length > 0)) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(length, length);
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  function streak(color, width, start, end, offset) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(start, offset * .7);
    ctx.lineTo(end, offset);
    ctx.stroke();
  }
  streak('#27acff49', .075, 0, 1.35, 0);
  streak('#ff7922', .13, 0, .58 + .09 * Math.sin(ms / 31), 0);
  streak('#fffbd7', .075, 0, .36, 0);
  for (let i = 0; i < 8; i++) {
    const t = (ms / 240 + i * .38197) % 1;
    streak('#ffc351', .014 * (1 - t), t, t + .09, Math.sin(i * 17) * t * .32);
  }
  ctx.restore();
}

export function shock(ctx, x, y, radius, age) {
  if (age < 0 || age >= 900) return;
  ctx.save();
  ctx.translate(x, y);
  const t = age / 900;
  const r = radius * (1 - (1 - t) ** 3);
  ctx.strokeStyle = '#89eeff';
  ctx.globalAlpha = (1 - t) ** 3;
  ctx.lineWidth = 6 - 5 * t;
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * .12, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = .32 * (1 - t);
  ctx.fillStyle = '#c2b5a1';
  for (let i = 0; i < 28; i++) {
    ctx.beginPath();
    ctx.arc(Math.cos(i * 2.4) * r * .81, -t * (25 + i * 3),
      (6 + i % 7) * (1 + 2 * t), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
