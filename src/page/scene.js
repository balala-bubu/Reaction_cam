// 場景：人像遮罩 + 「沒有人的背景」（響指消失用）
//
// 背景怎麼來（自動，不用使用者做什麼）：
//   - 平常每 0.2 秒拿一幀，把「不是人」的地方慢慢混進背景圖（你移動時露出來的地方就會被記住）
//   - 畫面裡完全沒有人（沒臉、遮罩幾乎是空的）超過 1.5 秒 → 整張當背景
//   - 面板的「拍背景」按鈕：倒數後整張畫面直接當背景（請先離開鏡頭）
// 從來沒看過的地方（一直被你擋住的）用周圍的顏色補。
//
// 遮罩來自偵測器 iframe（384 寬、0~255），會稍微擴大一點，因為遮罩比畫面晚一兩幀到。

const PW = 640; // 背景圖寬度（夠清楚又省效能）

export class Scene {
  constructor() {
    this.mask = null;        // 合成用：擴大一點的人像遮罩（canvas，alpha = 人）
    this.learnMask = null;   // 學背景用：擴大更多，寧可少學也不要把人學進去
    this.maskAt = -1e9;
    this.maskW = 0; this.maskH = 0;
    this.raw = null;         // 原始遮罩資料（Uint8Array），給特效查「這格是不是人」
    this.coverage = 0;       // 人佔畫面多少比例
    this.plate = null;       // 背景圖（alpha = 學到多少）
    this.known = 0;          // 背景已記住的比例（0~1，面板顯示）
    this.lastLearn = 0;
    this.emptySince = null;
    this.captureAt = null;   // 「拍背景」預定時間
    this._filled = null; this._filledAt = 0;
  }

  _canvas(w, h) { const c = new OffscreenCanvas(w, h); return [c, c.getContext('2d')]; }

  // 偵測器傳來新的遮罩
  setMask(seg, now, hasFace) {
    if (!seg?.data) return;
    const { data, w, h } = seg;
    if (this.maskW !== w || this.maskH !== h) {
      this.maskW = w; this.maskH = h;
      [this.mask, this.mctx] = this._canvas(w, h);
      [this.learnMask, this.lctx] = this._canvas(w, h);
      [this.core, this.cctx] = this._canvas(w, h); // 沒擴大的（特效上色用，才不會染到人旁邊的背景）
      this._img = new ImageData(w, h);
      this._a = new Uint8Array(w * h); this._b = new Uint8Array(w * h);
    }
    this.raw = data;
    // 先把信心值轉成硬一點的遮罩（0.15 以上就開始算人，等於往外擴一點）
    const a = this._a;
    let n = 0;
    for (let i = 0; i < data.length; i++) {
      const v = data[i];
      const t = v <= 30 ? 0 : v >= 70 ? 255 : ((v - 30) * 255) / 40; // 硬一點：人身上不會半透明
      a[i] = t;
      if (v > 128) n++;
    }
    this.coverage = n / data.length;
    this._put(this.cctx, data);
    dilate(a, this._b, w, h, 4);
    this._put(this.mctx, a);
    dilate(a, this._b, w, h, 3); // 學背景用的再擴大
    this._put(this.lctx, a);
    this.maskAt = now;
    // 畫面裡沒有人 → 等一下整張當背景
    if (this.coverage < 0.004 && !hasFace) this.emptySince ??= now;
    else this.emptySince = null;
  }

  _put(ctx, a) {
    const d = this._img.data;
    for (let i = 0, j = 3; i < a.length; i++, j += 4) { d[j - 3] = 255; d[j - 2] = 255; d[j - 1] = 255; d[j] = a[i]; }
    ctx.putImageData(this._img, 0, 0);
  }

  _ensurePlate(w, h) {
    const ph = Math.round((PW * h) / w);
    if (!this.plate || this.plate.height !== ph) {
      [this.plate, this.pctx] = this._canvas(PW, ph);
      this._lv = [];
      [this.tmp, this.tctx] = this._canvas(PW, ph);
      this.known = 0; this._filled = null;
    }
  }

  // 每一幀都會叫；自己控制頻率。source = VideoFrame 或 canvas
  observe(source, w, h, now) {
    if (this.captureAt && now >= this.captureAt) {
      this._ensurePlate(w, h);
      this.pctx.globalAlpha = 1;
      this.pctx.clearRect(0, 0, PW, this.plate.height);
      this.pctx.drawImage(source, 0, 0, PW, this.plate.height);
      this.captureAt = null; this.known = 1; this._filled = null;
      this.captured = now;
      this.locked = true; // 手動拍的背景最乾淨：鎖住，不再自動學（自動學會把人一點一點混進去，變成殘影）
      return;
    }
    if (this.locked) return;
    if (now - this.lastLearn < 200) return;
    if (now - this.maskAt > 400) return; // 遮罩太舊就不學（可能人已經動了）
    this.lastLearn = now;
    this._ensurePlate(w, h);
    const ph = this.plate.height, t = this.tctx;
    t.globalCompositeOperation = 'copy';
    t.drawImage(source, 0, 0, PW, ph);
    const empty = this.emptySince != null && now - this.emptySince > 1500;
    if (!empty) {
      // 把人（擴大過的）挖掉，只留背景
      t.globalCompositeOperation = 'destination-out';
      t.drawImage(this.learnMask, 0, 0, PW, ph);
    }
    t.globalCompositeOperation = 'source-over';
    this.pctx.globalAlpha = empty ? 0.6 : 0.3;
    this.pctx.drawImage(this.tmp, 0, 0);
    this.pctx.globalAlpha = 1;
    // 偶爾算一下記住多少（讀回像素比較花時間，兩秒一次）
    if (!this._knownAt || now - this._knownAt > 2000) {
      this._knownAt = now;
      const d = this.pctx.getImageData(0, 0, PW, ph).data;
      let k = 0, c = 0;
      for (let i = 3; i < d.length; i += 64) { c++; if (d[i] > 200) k++; }
      this.known = k / c;
    }
  }

  // 背景圖＋把沒看過的洞用周圍顏色補起來（0.5 秒更新一次）
  filled(now) {
    if (!this.plate) return null;
    if (this._filled && now - this._filledAt < 500) return this._filled;
    const ph = this.plate.height;
    if (!this._filled) [this._filled, this.fctx] = this._canvas(PW, ph);
    const f = this.fctx;
    // 一層一層縮小一半（每次剛好平均 2×2，顏色才準），洞會被周圍的顏色填上
    this._lv ||= [];
    let src = this.plate, sw = PW, sh = ph, n = 0;
    while (sw > 12) {
      const nw = sw >> 1, nh = Math.max(1, sh >> 1);
      let L = this._lv[n];
      if (!L || L[0].width !== nw || L[0].height !== nh) L = this._lv[n] = this._canvas(nw, nh);
      L[1].globalCompositeOperation = 'copy';
      L[1].drawImage(src, 0, 0, sw, sh, 0, 0, nw, nh);
      src = L[0]; sw = nw; sh = nh; n++;
    }
    // 中間那層（約 80 欄）讀回來，沒看過的地方「一列一列」用左右兩邊的顏色漸變補上
    // （房間大多是橫的：地板、桌面、牆角線，這樣補比單純模糊自然），整張變成不透明的底
    let bi = n - 1;
    while (bi > 0 && this._lv[bi][0].width < 80) bi--;
    const base = this._lv[bi];
    const bw = base[0].width, bh = base[0].height;
    const im = base[1].getImageData(0, 0, bw, bh), d = im.data;
    const ok = (i) => d[i + 3] > 200;
    const rows = []; // 整列都沒看過的，最後用上下補
    for (let y = 0; y < bh; y++) {
      const row = y * bw * 4;
      let last = -1;
      for (let x = 0; x <= bw; x++) {
        const i = row + x * 4;
        if (x < bw && !ok(i)) continue;
        // [last+1, x-1] 是洞
        if (x - last > 1) {
          const L = last >= 0 ? row + last * 4 : -1, R = x < bw ? i : -1;
          if (L < 0 && R < 0) { rows.push(y); break; }
          for (let k = last + 1; k < x; k++) {
            const j = row + k * 4;
            const f = L < 0 ? 1 : R < 0 ? 0 : (k - last) / (x - last);
            for (let ch = 0; ch < 3; ch++) d[j + ch] = (L < 0 ? 0 : d[L + ch] * (1 - f)) + (R < 0 ? 0 : d[R + ch] * f);
            d[j + 3] = 255;
          }
        }
        last = x;
      }
    }
    for (const y of rows) { // 整列空白：抄最近一列有東西的
      let yy = -1;
      for (let k = 1; k < bh && yy < 0; k++) { if (y - k >= 0 && !rows.includes(y - k)) yy = y - k; else if (y + k < bh && !rows.includes(y + k)) yy = y + k; }
      if (yy >= 0) d.copyWithin(y * bw * 4, yy * bw * 4, (yy + 1) * bw * 4);
    }
    for (let i = 3; i < d.length; i += 4) d[i] = 255;
    base[1].putImageData(im, 0, 0);
    // 由粗到細疊上去；同一層疊三次，讓半透明的邊緣變實
    f.globalCompositeOperation = 'copy';
    f.imageSmoothingEnabled = true;
    for (let i = bi; i >= 0; i--) {
      for (let k = 0; k < (i === bi ? 1 : 3); k++) {
        f.drawImage(this._lv[i][0], 0, 0, PW, ph);
        f.globalCompositeOperation = 'source-over';
      }
    }
    f.drawImage(this.plate, 0, 0);
    this._filledAt = now;
    return this._filled;
  }

  hasMask(now) { return this.mask && now - this.maskAt < 1000; }

  // 把畫面上的人蓋掉（用背景補）。ctx 上已經是目前這一幀。
  drawEmpty(ctx, w, h, now) {
    // 有手動拍的背景：整張直接換成背景（保證沒有殘影；房間本來就不太會動）
    if (this.locked && this.plate) { ctx.drawImage(this.plate, 0, 0, w, h); return; }
    const F = this.filled(now);
    if (!F) { // 還沒有任何背景：用模糊的畫面代替，至少看不出人
      ctx.save(); ctx.filter = 'blur(40px)'; ctx.drawImage(ctx.canvas, 0, 0); ctx.restore();
      return;
    }
    if (!this.hasMask(now)) { ctx.drawImage(F, 0, 0, w, h); return; } // 不知道人在哪 → 整張用背景
    const t = this.tctx, ph = this.plate.height;
    t.globalCompositeOperation = 'copy';
    t.drawImage(F, 0, 0);
    t.globalCompositeOperation = 'destination-in';
    t.drawImage(this.mask, 0, 0, PW, ph);
    t.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.tmp, 0, 0, w, h);
  }

  // 特效用：某個位置（0~1）是不是人（0~1）
  personAt(u, v) {
    if (!this.raw) return 0;
    const x = Math.min(this.maskW - 1, Math.max(0, (u * this.maskW) | 0));
    const y = Math.min(this.maskH - 1, Math.max(0, (v * this.maskH) | 0));
    return this.raw[y * this.maskW + x] / 255;
  }

  captureIn(ms) { this.captureAt = performance.now() + ms; }
}

// 往外擴 r 格：可分離的最大值濾波（van Herk 演算法，不管 r 多大每個像素只做固定幾次比較）
// 會在 Meet 的主執行緒每秒跑十幾次，所以要快。
let G = null, Hh = null;
function runMax(src, dst, off, step, len, r) {
  const k = 2 * r + 1;
  if (!G || G.length < len + k) { G = new Uint8Array(len + k); Hh = new Uint8Array(len + k); }
  // 左右各補 r 個 0
  const at = (i) => (i < r || i >= len + r ? 0 : src[off + (i - r) * step]);
  const n = len + 2 * r;
  for (let b = 0; b < n; b += k) {
    const e = Math.min(n, b + k);
    let m = 0;
    for (let i = b; i < e; i++) { const v = at(i); if (v > m) m = v; G[i] = m; }
    m = 0;
    for (let i = e - 1; i >= b; i--) { const v = at(i); if (v > m) m = v; Hh[i] = m; }
  }
  for (let x = 0; x < len; x++) {
    const a = Hh[x], b = G[x + 2 * r];
    dst[off + x * step] = a > b ? a : b;
  }
}
function dilate(a, tmp, w, h, r) {
  for (let y = 0; y < h; y++) runMax(a, tmp, y * w, 1, w, r);
  for (let x = 0; x < w; x++) runMax(tmp, a, x, w, h, r);
}
export const _dilateForTest = dilate;
