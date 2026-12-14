// 固定寬度與自動調整共用同一組上限。只縮小，不放大原始畫面。
export const widths = [384, 640, 960, 1280];

export function handMode(request, cadence, recording) {
  if (recording) return 'fast';
  if (!request) return false;
  if (cadence === 'alternate') return true;
  if (cadence === 'every') return 'fast';
  return request;
}

export class DetectionPolicy {
  constructor() {
    this.level = 1;
    this.reset();
  }

  reset() { this.count = this.total = 0; }

  size(w, h, mode) {
    if (this.mode !== mode || this.source !== w) {
      this.mode = mode;
      this.source = w;
      this.level = 1;
      this.reset();
    }
    const limit = widths.includes(mode) ? mode : widths[this.level];
    const width = Math.min(w, limit);
    return [width, Math.max(1, Math.round(width * h / w))];
  }

  // 以送出至收到結果的耗時判斷負載。降檔快、升檔慢，避免在邊界反覆切換。
  observe(ms) {
    if (widths.includes(this.mode) || !Number.isFinite(ms) || ms < 0) return;
    this.total += ms;
    this.count++;
    if (this.count < 20) return;
    const mean = this.total / this.count;
    if (mean > 65 && this.level > 0) this.level--;
    else if (mean < 32 && this.level < 2 && this.source > widths[this.level]) this.level++;
    this.reset();
  }
}
