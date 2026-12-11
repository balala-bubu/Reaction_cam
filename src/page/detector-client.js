// 頁面這邊跟偵測器 iframe 溝通：送縮小的畫面過去，收關鍵點回來。
// 只接受「自己這個擴充」的偵測器（看 origin 與訊息名稱），避免接到舊版的偵測器。
import { msg } from '../lib/ext-id.js';
export class DetectorClient {
  constructor(onResult) {
    this.status = 'waiting'; // waiting → loading → ready | error
    this.stage = '';
    this.bornAt = performance.now();
    this.error = null;
    this.port = null;
    this.inflight = false;
    this.sentAt = 0;
    this.fps = 0;
    this.inferMs = 0;
    this._count = 0; this._fpsT = performance.now();
    this.onResult = onResult;
    this.minInterval = 30; // 最多每秒約 30 次（電腦忙時會自動跳過）
    window.addEventListener('message', (ev) => {
      if (ev.data?.type !== msg('rc-detector-hello') || this.port) return;
      // 只要是擴充頁面送來、而且訊息名稱帶著這一版的建置標記就接受。
      // 不比對實際的擴充 ID：使用者用「覆蓋資料夾＋重新載入」更新時，Chrome 可能沿用舊 ID。
      // 網站版（__WEB__）偵測器跟頁面同網域。
      if (!String(ev.origin).startsWith('chrome-extension://') && !(__WEB__ && ev.origin === location.origin)) return;
      const ch = new MessageChannel();
      this.port = ch.port1;
      this.status = 'loading';
      this.port.onmessage = (e) => this._onMessage(e.data);
      ev.source.postMessage({ type: msg('rc-connect') }, ev.origin, [ch.port2]);
    });
  }

  _onMessage(m) {
    if (m.type === 'stage') { this.stage = m.stage; this.handModel = m.handModel; return; }
    if (m.type === 'ready') this.status = 'ready';
    else if (m.type === 'loading') this.status = 'loading';
    else if (m.type === 'error') { this.status = 'error'; this.error = m.error; }
    else if (m.type === 'result') {
      this.inflight = false;
      this._count++;
      const now = performance.now();
      if (now - this._fpsT > 1000) { this.fps = (this._count * 1000) / (now - this._fpsT); this._count = 0; this._fpsT = now; }
      if (m.error) this.error = m.error;
      if (m.ms !== undefined) this.inferMs = this.inferMs * 0.8 + m.ms * 0.2;
      this.handModel = m.handModel;
      if (m.segModel) this.segModel = m.segModel;
      if (m.poseModel) this.poseModel = m.poseModel;
      this.onResult({ face: m.face, hands: m.hands || [], aspect: m.aspect || 1, seg: m.seg || null, pose: m.pose || null }, now);
    }
  }

  // 每一幀攝影機畫面都會叫這個；忙的時候直接跳過
  // wantSeg：'fast' 每次都要人像遮罩（消失特效進行中）、'slow' 每 3 次一次（平常學背景）、false 不要
  maybeSend(frame, w, h, wantHands = false, wantSeg = false, wantPose = false) {
    const now = performance.now();
    if (this.inflight && now - this.sentAt > 1000) this.inflight = false; // 保險：結果丟了就重來
    if (this.status !== 'ready' || this.inflight || now - this.sentAt < this.minInterval) return;
    this.inflight = true;
    this.sentAt = now;
    const rw = 384, rh = Math.round((384 * h) / w);
    const seg = wantSeg === 'fast' || (wantSeg === 'slow' && (this._segTick = (this._segTick || 0) + 1) % 3 === 0);
    createImageBitmap(frame, { resizeWidth: rw, resizeHeight: rh, resizeQuality: 'low' })
      .then((bitmap) => this.port.postMessage({ type: 'frame', bitmap, id: now, hands: wantHands, seg, pose: !!wantPose }, [bitmap]))
      .catch(() => { this.inflight = false; });
  }
}
