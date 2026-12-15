// 最近動作暫存（0.19.0）：最近 8 秒的「特徵＋每個反應的分數」，只放在記憶體。
// 使用者按了「誤觸／正確／沒觸發」才會把其中一小段存成學習樣本（lib/learning.js）。
// 不存影像、聲音、臉部關鍵點；特徵是 pose-features.js 的 extract()（手形、表情係數、手肘手腕）。
const KEEP_MS = 8000;
const BEFORE_MS = 1500, AFTER_MS = 700; // 觸發前後各留多少（手還會停在那裡一下）
const TRIGGER_TTL = 180000;             // 觸發後 3 分鐘內都可以標記
const MAX_GAP_MS = 250;                 // 跟引擎一樣：中間斷掉太久不算連續

export class GestureHistory {
  constructor() { this.reset(); }
  reset() { this.frames = []; this.triggers = []; this.seq = 0; }

  push(now, feat, scores) {
    if (this.frames.length && now < this.frames.at(-1).t) this.reset();
    this.frames.push({ t: now, feat, scores });
    while (this.frames[0].t < now - KEEP_MS) this.frames.shift();
    for (const g of this.triggers) if (!g.frames && now - g.t >= AFTER_MS) g.frames = this._around(g.t);
    this.triggers = this.triggers.filter((g) => now - g.t < TRIGGER_TTL);
  }

  _around(t) { return this.frames.filter((f) => f.t >= t - BEFORE_MS && f.t <= t + AFTER_MS); }

  // 真的由動作觸發時呼叫（測試按鈕不算）
  trigger(id, now, holdMs = 0) {
    this.triggers.push({ n: ++this.seq, id, t: now, holdMs, frames: null, label: null });
    if (this.triggers.length > 10) this.triggers.shift();
  }
  last(id, now) {
    const g = this.triggers.findLast((x) => !id || x.id === id);
    return g && now - g.t < TRIGGER_TTL ? g : null;
  }
  clipOf(g) { return (g.frames ||= this._around(g.t)); }

  // 「做了但沒觸發」：按下去的當下先凍結，選是哪個動作時畫面繼續動也沒關係
  freeze(now) { return { frames: this.frames.filter((f) => now - f.t <= KEEP_MS), triggers: this.triggers.map((g) => ({ id: g.id, t: g.t })) }; }
}

// 凍結的片段裡，拿掉這個反應「有成功觸發」的那幾段
export const missedFrames = (clip, id) => clip.frames.filter((f) =>
  f.scores[id] !== undefined && !clip.triggers.some((g) => g.id === id && f.t >= g.t - BEFORE_MS && f.t <= g.t + AFTER_MS));

// 能連續維持 holdMs 的最高分（引擎就是這樣判斷的：維持時間內最低的那一格要過門檻）。
// 回傳 { peak, at }；at＝那一段的最後一格索引。片段不夠長就回傳 peak 0。
export function sustained(frames, id, holdMs = 0) {
  let best = { peak: 0, at: -1 };
  for (let i = 0; i < frames.length; i++) {
    let lo = Infinity;
    for (let j = i; j >= 0; j--) {
      if (j < i && frames[j + 1].t - frames[j].t > MAX_GAP_MS) break;
      lo = Math.min(lo, frames[j].scores[id] ?? 0);
      if (lo <= best.peak) break;
      if (frames[i].t - frames[j].t >= holdMs) { best = { peak: lo, at: i }; break; }
    }
  }
  return best;
}
