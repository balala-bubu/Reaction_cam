// 效果器的內建音效（程式合成）。使用者在素材資料夾放同名檔案就會改用檔案。
function render(ctx, sec, fn) {
  const sr = ctx.sampleRate, n = Math.floor(sr * sec), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  fn(d, sr, n);
  let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i]));
  const k = m ? 0.8 / m : 1, f = Math.min(n, sr * 0.03);
  for (let i = 0; i < n; i++) d[i] *= k * (i > n - f ? (n - i) / f : 1);
  return buf;
}
const N = () => Math.random() * 2 - 1;
const saw = (p) => (p % 1) * 2 - 1;
// 帶通濾波（狀態變數）
const band = (f, q, sr) => { let l = 0, b = 0; const c = 2 * Math.sin((Math.PI * Math.min(f, sr / 6.5)) / sr); return (x) => { l += c * b; const hi = x - l - b / q; b += c * hi; return b; }; };

function snare(d, sr, at, v, dec = 22) {
  const s0 = Math.floor(at * sr), bp = band(3200, 0.8, sr);
  for (let i = 0; i < sr * 0.25 && s0 + i < d.length; i++) { const t = i / sr; d[s0 + i] += v * (bp(N()) * 0.9 * Math.exp(-t * dec) + Math.sin(2 * Math.PI * 190 * t) * 0.5 * Math.exp(-t * 34)); }
}
function kick(d, sr, at, v, f = 62) {
  const s0 = Math.floor(at * sr); let p = 0;
  for (let i = 0; i < sr * 0.35 && s0 + i < d.length; i++) { const t = i / sr; p += (2 * Math.PI * (f + 130 * Math.exp(-t * 34))) / sr; d[s0 + i] += v * Math.sin(p) * Math.exp(-t * 13); }
}
function cymbal(d, sr, at, v, dec) {
  const s0 = Math.floor(at * sr), F = [2937, 4182, 5423, 6791, 8237]; let y = 0;
  for (let i = 0; s0 + i < d.length; i++) { const t = i / sr, x = N(); const hp = x - y; y = x; let m = 0; for (const f of F) m += Math.sin(2 * Math.PI * f * t + 2 * Math.sin(2 * Math.PI * f * 0.71 * t)); d[s0 + i] += v * (hp * 0.35 + m * 0.07) * Math.exp(-t * dec) * Math.min(1, t / 0.002); }
}
// 銅管：幾個走音一點點的鋸齒波疊起來，開頭亮、後面收
function brass(d, sr, at, len, f, v) {
  const s0 = Math.floor(at * sr), n = Math.floor(len * sr); let lp = 0, lp2 = 0;
  for (let i = 0; i < n && s0 + i < d.length; i++) {
    const t = i / sr, vib = 1 + 0.004 * Math.sin(2 * Math.PI * 5.5 * t) * Math.min(1, t / 0.25);
    const x = saw(f * vib * t) + saw(f * 1.004 * t + 0.3) + saw(f * 0.996 * t + 0.6);
    const c = Math.min(0.6, ((f * (2 + 5 * Math.min(1, t / 0.05) * Math.exp(-t * 1.2))) * 2 * Math.PI) / sr);
    lp += (x - lp) * c; lp2 += (lp - lp2) * c;
    d[s0 + i] += v * lp2 * Math.min(1, t / 0.025) * Math.min(1, (len - t) / 0.06);
  }
}

export const boardSounds = {
  // 掌聲：幾百下各自不同音高的拍手，先密後疏
  applause: (ctx) => render(ctx, 4.2, (d, sr) => {
    for (let c = 0; c < 620; c++) {
      const at = Math.random() ** 0.85 * 4, e = Math.min(1, at / 0.35) * Math.min(1, (4.2 - at) / 1.6), bp = band(700 + Math.random() * 1700, 1.6, sr);
      const v = e * (0.25 + Math.random() * 0.75), s0 = Math.floor(at * sr), dec = 90 + Math.random() * 120;
      for (let i = 0; i < sr * 0.05 && s0 + i < d.length; i++) d[s0 + i] += v * bp(N()) * Math.exp((-i / sr) * dec);
    }
  }),
  rimshot: (ctx) => render(ctx, 1.7, (d, sr) => { snare(d, sr, 0, 0.9); snare(d, sr, 0.17, 0.9); kick(d, sr, 0.42, 1); cymbal(d, sr, 0.42, 1, 3.6); }),
  drumroll: (ctx) => render(ctx, 3.4, (d, sr) => {
    for (let t = 0; t < 2.6; t += 0.036 + Math.random() * 0.006) snare(d, sr, t, 0.25 + 0.6 * (t / 2.6) ** 1.6, 34);
    kick(d, sr, 2.68, 1.3); snare(d, sr, 2.68, 1.2); cymbal(d, sr, 2.68, 1.3, 4.5);
  }),
  // 登場：噠噠噠～噠！
  fanfare: (ctx) => render(ctx, 2.3, (d, sr) => {
    const hit = (at, len, notes) => { for (const f of notes) brass(d, sr, at, len, f, 0.3); };
    hit(0, 0.13, [392, 523.3]); hit(0.16, 0.13, [392, 523.3]); hit(0.32, 0.13, [392, 523.3]);
    hit(0.48, 0.34, [523.3, 659.3, 784]); hit(0.84, 0.15, [466.2, 587.3, 698.5]); hit(1.02, 1.2, [261.6, 523.3, 659.3, 784, 1046.5]);
    kick(d, sr, 1.02, 0.9); cymbal(d, sr, 1.02, 0.7, 3);
  }),
  // 冷場：很安靜，只有蟋蟀叫
  cricket: (ctx) => render(ctx, 3.6, (d, sr, n) => {
    for (const [at, f, v] of [[0.15, 4300, 1], [1.05, 4300, 1], [1.5, 3900, 0.4], [1.95, 4300, 1], [2.85, 4300, 0.9]])
      for (let k = 0; k < 4; k++) { const s0 = Math.floor((at + k * 0.075) * sr); for (let i = 0; i < sr * 0.055 && s0 + i < n; i++) { const t = i / sr; d[s0 + i] += v * Math.sin(2 * Math.PI * f * t) * Math.sin((Math.PI * t) / 0.055) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 95 * t)); } }
  }),
  airhorn: (ctx) => render(ctx, 1.9, (d, sr) => {
    for (const [at, len] of [[0, 0.13], [0.18, 0.13], [0.36, 0.13], [0.54, 1.25]]) {
      const s0 = Math.floor(at * sr), n = Math.floor(len * sr);
      for (let i = 0; i < n; i++) { const t = i / sr, b = 1 - 0.06 * Math.exp(-t * 45) - 0.05 * Math.max(0, (t - len + 0.12) / 0.12); const x = saw(466 * b * t) + saw(470 * b * t) + 0.8 * saw(587 * b * t) + 0.6 * saw(698 * b * t); d[s0 + i] += Math.tanh(x * 1.1) * Math.min(1, t / 0.008) * Math.min(1, (len - t) / 0.03); }
    }
  }),
};
