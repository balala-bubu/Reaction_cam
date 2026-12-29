// 圖片素材（0.24.0）：一般圖片＝ImageBitmap；會動的 GIF／WebP＝AnimatedImage，邊播邊解碼。
// 不一次全部解開：一個 GIF 全解可能上百 MB，這裡同時最多只留第一格、目前這格、下一格。
// 效果程式不用管：引擎畫之前用 frameOf() 換成當下那一格，拿到的一樣是 ImageBitmap。
import { dataUrlToBlob } from './data-url.js';

export const MAX_ANIMATED_BYTES = 5e6;
const canAnimate = (type) => type === 'image/gif' || type === 'image/webp';
// 跟瀏覽器一樣：延遲 0 或 10ms 的 GIF 當成 100ms
const delayMs = (us) => { const ms = (us || 0) / 1000; return ms > 10 ? ms : 100; };

async function openDecoder(blob) {
  if (!canAnimate(blob.type) || typeof ImageDecoder === 'undefined') return null;
  let dec = null;
  try {
    dec = new ImageDecoder({ data: await blob.arrayBuffer(), type: blob.type, preferAnimation: true });
    await dec.tracks.ready; await dec.completed;
    if (dec.tracks.selectedTrack?.frameCount > 1) return dec;
  } catch {}
  try { dec?.close(); } catch {}
  return null;
}

async function decodeAt(dec, i) {
  const { image } = await dec.decode({ frameIndex: i });
  try { return { i, bmp: await createImageBitmap(image), ms: delayMs(image.duration) }; } finally { image.close(); }
}

export class AnimatedImage {
  constructor(dec, first) {
    this.dec = dec; this.count = dec.tracks.selectedTrack.frameCount;
    this.first = this.cur = first; this.next = null;
    this.width = first.bmp.width; this.height = first.bmp.height;
    this.key = null; this.gen = 0; this.busy = false;
  }

  // t＝這次播放經過的毫秒；key＝這次播放的代號（換了就從第一格重播）
  at(t, key) {
    if (key !== this.key) {
      this.key = key; this.gen++;
      this._drop(this.cur); this._drop(this.next);
      this.cur = this.first; this.next = null; this.until = this.first.ms;
    }
    if (this.next && t >= this.until) {
      this._drop(this.cur);
      this.cur = this.next; this.next = null;
      // 解碼跟不上就順延，不要追趕
      this.until = Math.max(this.until + this.cur.ms, t);
    }
    if (!this.next && !this.busy) this._fetch();
    return this.cur.bmp;
  }

  _drop(f) { if (f && f !== this.first) f.bmp.close(); }

  async _fetch() {
    const i = (this.cur.i + 1) % this.count, gen = this.gen;
    if (i === 0) { this.next = this.first; return; }
    this.busy = true;
    try {
      const f = await decodeAt(this.dec, i);
      if (gen === this.gen) this.next = f; else f.bmp.close();
    } catch {
      if (gen === this.gen) this.next = this.first; // 檔案後半壞掉：從頭循環
    } finally { this.busy = false; }
  }
}

export async function loadImageAsset(dataUrl) {
  const blob = dataUrlToBlob(dataUrl);
  const dec = await openDecoder(blob);
  if (dec) {
    try { return new AnimatedImage(dec, await decodeAt(dec, 0)); } catch { try { dec.close(); } catch {} }
  }
  return createImageBitmap(blob);
}

export const frameOf = (img, t, key) => (img instanceof AnimatedImage ? img.at(t, key) : img);

const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

// 上傳圖片用：會動的保留原檔（不能縮，太大就請使用者換），其他縮到最長邊 1280。太大回傳 null。
export async function importImage(file) {
  const dec = await openDecoder(file);
  // 這個瀏覽器不能解 GIF 動畫時也保留原檔，傳到別台還是會動
  const keep = !!dec || (file.type === 'image/gif' && typeof ImageDecoder === 'undefined');
  dec?.close();
  if (keep) {
    if (file.size > MAX_ANIMATED_BYTES) { alert('會動的圖片請小於 5MB'); return null; }
    return toDataUrl(file);
  }
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return toDataUrl(await c.convertToBlob({ type: ['image/jpeg', 'image/png'].includes(file.type) ? file.type : 'image/webp', quality: 0.9 }));
}
