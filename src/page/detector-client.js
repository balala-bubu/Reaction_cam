// 頁面這邊跟偵測器 iframe 溝通：送縮小的畫面過去，收關鍵點回來。
// 只接受「自己這個擴充」的偵測器（看 origin 與訊息名稱），避免接到舊版的偵測器。
import { msg } from '../lib/ext-id.js';
import { DetectionPolicy, handMode } from '../lib/detection-policy.js';

export class DetectorClient {
  constructor(onResult) {
    this.status = 'waiting'; // waiting → loading → ready | error
    this.stage = '';
    this.bornAt = performance.now();
    this.error = null;
    this.port = null;
    this.inflight = false;
    this.sentAt = 0;
    this.policy = new DetectionPolicy();
    this.handFps = this._hands = 0;
    this.size = '—';
    this.fps = 0;
    this.inferMs = 0;
    this._count = 0; this._fpsT = performance.now();
    this.onResult = onResult;
    this.minInterval = 30; // 最多每秒約 30 次（電腦忙時會自動跳過）
    window.addEventListener('message', (ev) => {
      // 0.20.1 試鏡頁／網站版：偵測器在背景執行緒，bridge 直接把連線交過來
      if (ev.data?.type === msg('rc-detector-port') && ev.source === window && ev.ports?.[0] && !this.port) {
        this.inWorker = true;
        this.port = ev.ports[0];
        this.status = 'loading';
        this.port.onmessage = (e) => this._onMessage(e.data);
        return;
      }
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
    else if (m.type === 'error' && this.inWorker) {
      // 這個瀏覽器不能在背景執行緒跑 → 換回 iframe
      this.inWorker = false; this.port = null; this.status = 'waiting';
      window.postMessage({ type: msg('rc-detector-fallback') }, location.origin);
    } else if (m.type === 'error') { this.status = 'error'; this.error = m.error; }
    else if (m.type === 'result') {
      if (m.id !== this.sentAt || !this.inflight) return;
      this.inflight = false;
      if (m.handFresh) this._hands++;
      this._count++;
      const now = performance.now();
      if (!m.error) this.policy.observe(now - m.id);
      const elapsed = (now - this._fpsT) / 1000;
      if (elapsed >= 1) {
        this.fps = this._count / elapsed;
        this.handFps = this._hands / elapsed;
        this._count = this._hands = 0;
        this._fpsT = now;
      }
      if (m.error) this.error = m.error;
      if (m.ms !== undefined) this.inferMs = this.inferMs * 0.8 + m.ms * 0.2;
      this.handModel = m.handModel;
      if (m.segModel) this.segModel = m.segModel;
      if (m.poseModel) this.poseModel = m.poseModel;
      this.onResult({ face: m.face, hands: m.hands || [], aspect: m.aspect || 1, seg: m.seg || null, pose: m.pose || null, sampleAt: m.id }, now);
    }
  }

  // 每一幀攝影機畫面都會叫這個；忙的時候直接跳過
  // wantSeg：'fast' 每次都要人像遮罩（消失特效進行中）、'slow' 每 3 次一次（平常學背景）、false 不要
  maybeSend(frame, w, h, wantHands = false, wantSeg = false, wantPose = false, settings, recording = false) {
    const now = performance.now();
    // 保險：結果丟了就重來。背景執行緒模式要等久一點：第一次辨識常超過 1 秒，太早重送會越積越多、結果全被當過期丟掉
    if (this.inflight && now - this.sentAt > (this.inWorker ? 15000 : 1000)) this.inflight = false;
    if (this.status !== 'ready' || this.inflight || now - this.sentAt < this.minInterval) return;
    this.inflight = true;
    this.sentAt = now;
    const [rw, rh] = this.policy.size(w, h, settings?.detectionWidth);
    this.size = rw + '×' + rh;
    const hands = handMode(wantHands, settings?.handCadence, recording);
    const seg = wantSeg === 'fast' || (wantSeg === 'slow' && (this._segTick = (this._segTick || 0) + 1) % 3 === 0);
    createImageBitmap(frame, { resizeWidth: rw, resizeHeight: rh, resizeQuality: 'low' })
      .then((bitmap) => {
        if (this.sentAt !== now) { bitmap.close(); return; }
        this.port.postMessage({ type: 'frame', bitmap, id: now, hands, seg, pose: wantPose }, [bitmap]);
      })
      .catch(() => { if (this.sentAt === now) this.inflight = false; });
  }
}
