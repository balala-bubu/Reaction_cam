import { dataUrlToBlob } from '../lib/data-url.js';

// 把音效混進麥克風音軌，讓會議裡其他人也聽得到；同時在自己喇叭小聲播放。
export class AudioMixer {
  constructor() {
    this.ctx = null;
    this.outputs = new Set();
    this.monitor = null;
    this.wrapped = 0;
    this.monitorVolume = 0.6;
    this.sfxVolume = 1; // 音效總音量（0.12.5）
    // 響指偵測：聽麥克風裡短促的「啪」（高頻、瞬間很大聲、馬上消失）
    this.listenClicks = false; // 有啟用需要聲音的反應才聽（引擎會設定）
    this.analysers = [];
    this.clicks = { lastAt: -1e9, count: 0, level: 0, times: [] }; // times：最近幾聲的時間（拍手兩下用）
    this._floor = 0.005;
    this._clickTimer = null;
    // 0.6.2：響指偵測改用「自己另開的原始麥克風」（關掉降噪、回音消除、自動增益）。
    // Meet 拿到的麥克風經過 Chrome 的降噪／暫態抑制，「啪」這種短促聲音會被壓掉 → 試鏡頁可以、Meet 不行。
    // 另開失敗才退回聽 Meet 那條。rawGetUserMedia 由 main.js 給（原本的 getUserMedia）。
    this.rawGetUserMedia = null;
    this.rawState = 'off'; // off | opening | raw | shared（退回共用）| 失敗原因
    this._raw = null;
    this._micDevice = null;
  }

  ensure() {
    if (this.ctx) return this.ctx;
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.monitor = this.ctx.createGain();
    this.monitor.gain.value = this.monitorVolume;
    this.monitor.connect(this.ctx.destination);
    // 瀏覽器規定要有點選才能開聲音；在 Meet 裡你一定會點「加入」，那時就會啟動
    const resume = () => { if (this.ctx.state !== 'running') this.ctx.resume(); };
    for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, resume, true);
    resume();
    return this.ctx;
  }

  get state() {
    if (!this.ctx) return 'idle';
    return this.ctx.state === 'running' ? 'running' : 'suspended';
  }

  setMonitorVolume(v) {
    this.monitorVolume = v;
    if (this.monitor) this.monitor.gain.value = v;
  }

  // 把真正的麥克風音軌包起來，回傳一條「麥克風 + 音效」的新音軌
  wrap(micTrack) {
    this.ensure();
    // 每條麥克風各自一個輸出，避免 Meet 同時開兩次麥克風時聲音疊在一起
    const src = this.ctx.createMediaStreamSource(new MediaStream([micTrack]));
    const dest = this.ctx.createMediaStreamDestination();
    src.connect(dest);
    const out = dest.stream.getAudioTracks()[0];
    // 給響指偵測用：高通濾波（去掉說話的低頻）→ 分析器；只讀不出聲
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 1800;
    const an = this.ctx.createAnalyser();
    an.fftSize = 1024;
    src.connect(hp); hp.connect(an);
    this.analysers.push(an);
    const entry = { src, dest, out, an };
    this.outputs.add(entry);
    proxyTrack(out, micTrack);
    try { this._micDevice = micTrack.getSettings?.().deviceId || this._micDevice; } catch {}
    if (this.listenClicks) this._openRaw();
    const cleanup = () => {
      this.outputs.delete(entry); this.analysers = this.analysers.filter((x) => x !== an); try { src.disconnect(); } catch {}
      if (!this.outputs.size) this._closeRaw(); // Meet 關掉麥克風 → 我們的也關
    };
    out.addEventListener('ended', cleanup);
    const stop = out.stop;
    out.stop = () => { cleanup(); stop(); };
    this.wrapped++;
    return out;
  }

  // 開始／停止聽響指（每 15ms 看一次最近 21ms 的聲音）
  setListenClicks(on) {
    this.listenClicks = on;
    if (on && !this._clickTimer) this._clickTimer = setInterval(() => this._pollClicks(), 15);
    if (!on && this._clickTimer) { clearInterval(this._clickTimer); this._clickTimer = null; }
    if (on && this.outputs.size) this._openRaw();
    if (!on) this._closeRaw();
  }

  // 現在聽不聽得到「啪」：要有自己的原始麥克風、有收到聲音、而且沒在播我們自己的音效
  canHear(now = performance.now()) {
    return !!this._raw && this.ctx?.state === 'running' && now - (this._heardAt ?? -1e9) < 10000 && now >= (this._selfUntil || 0);
  }

  // 另開一條沒有降噪的麥克風，只給響指偵測用（只在本機分析，不送出去）
  async _openRaw() {
    if (this._raw || this.rawState === 'opening' || !this.rawGetUserMedia) { if (!this.rawGetUserMedia) this.rawState = 'shared'; return; }
    this.rawState = 'opening';
    try {
      const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
      if (this._micDevice) audio.deviceId = { exact: this._micDevice };
      const s = await this.rawGetUserMedia({ audio });
      if (!this.listenClicks || !this.outputs.size) { s.getTracks().forEach((t) => t.stop()); this.rawState = 'off'; return; }
      const src = this.ctx.createMediaStreamSource(s);
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 1800;
      const an = this.ctx.createAnalyser();
      an.fftSize = 1024;
      src.connect(hp); hp.connect(an);
      this._raw = { s, src, an };
      this.rawState = 'raw';
      s.getAudioTracks()[0]?.addEventListener('ended', () => this._closeRaw());
    } catch (e) {
      this.rawState = 'shared'; // 開不了就退回聽 Meet 那條
      console.warn('[reaction-cam] 響指用的麥克風開不了，改聽會議麥克風', e);
    }
  }

  _closeRaw() {
    const r = this._raw;
    this._raw = null;
    if (this.rawState !== 'shared') this.rawState = 'off';
    if (!r) return;
    try { r.src.disconnect(); } catch {}
    r.s.getTracks().forEach((t) => t.stop());
  }

  _pollClicks() {
    const list = this._raw ? [this._raw.an] : this.analysers;
    if (!list.length) return;
    const buf = (this._buf ||= new Float32Array(1024));
    let peak = 0, sum = 0;
    for (const an of list) {
      an.getFloatTimeDomainData(buf);
      for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i]); if (v > peak) peak = v; sum += buf[i] * buf[i]; }
    }
    const rms = Math.sqrt(sum / (buf.length * list.length)) || 1e-6;
    const now = performance.now();
    this.clicks.level = peak;
    if (peak > 1e-5) this._heardAt = now; // 麥克風是活的（有些麥克風安靜時剛好是 0）
    if (now < (this._selfUntil || 0)) return; // 正在放我們自己的音效
    // 響指：峰值比平常背景大很多倍、又比這段聲音的平均大很多（很「尖」），說話、打字、風扇都達不到
    const sharp = peak / rms > 3.2;
    const loud = peak > 0.035 && peak > this._floor * 9;
    if (sharp && loud && now - this.clicks.lastAt > 250) {
      this.clicks.lastAt = now;
      this.clicks.count++;
      this.clicks.times = [...this.clicks.times.slice(-5), now];
      this.clicks.peak = peak;
    } else if (now - this.clicks.lastAt > 150) {
      this._floor = this._floor * 0.98 + rms * 0.02; // 背景音量慢慢跟上
    }
  }

  // 很多音檔開頭有一小段靜音；找到真正開始響的位置，從那裡播，聲音才會跟畫面同時
  onset(buffer) {
    this._onsets ||= new WeakMap();
    if (this._onsets.has(buffer)) return this._onsets.get(buffer);
    const d = buffer.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
    let i = 0;
    while (i < d.length && Math.abs(d[i]) < peak * 0.05) i++;
    const sec = Math.max(0, i / buffer.sampleRate - 0.005);
    this._onsets.set(buffer, sec);
    return sec;
  }

  play(buffer) {
    if (!buffer) return;
    this.ensure();
    if (this.ctx.state !== 'running') this.ctx.resume();
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    const g = this.ctx.createGain();
    g.gain.value = this.sfxVolume;
    s.connect(g);
    g.connect(this.monitor);
    if (this.sendToMeeting !== false) for (const o of this.outputs) if (o.out.readyState === 'live') g.connect(o.dest);
    const off = this.onset(buffer);
    s.start(0, off);
    // 0.6.3：自己放的音效會從喇叭被麥克風收進來（響指用的收音沒有回音消除），被當成「啪」→ 播放期間不聽
    this._selfUntil = Math.max(this._selfUntil || 0, performance.now() + (buffer.duration - off) * 1000 + 300);
    return s; // 0.7.0：持續型效果（集氣）要能中途停掉
  }

  async decode(dataUrl) {
    this.ensure();
    const ab = await dataUrlToBlob(dataUrl).arrayBuffer();
    return await this.ctx.decodeAudioData(ab);
  }
}

// 讓新音軌/新視訊軌在 Meet 看起來跟原本的裝置一樣（名稱、deviceId），關掉時也一起關掉原裝置
export function proxyTrack(out, orig) {
  const origSettings = () => orig.getSettings();
  const outGet = out.getSettings.bind(out);
  out.getSettings = () => ({ ...origSettings(), ...pick(outGet(), ['width', 'height', 'frameRate']) });
  out.getCapabilities = () => orig.getCapabilities();
  out.getConstraints = () => orig.getConstraints();
  out.applyConstraints = (c) => orig.applyConstraints(c);
  try { Object.defineProperty(out, 'label', { get: () => orig.label }); } catch {}
  const outStop = out.stop.bind(out);
  out.stop = () => { outStop(); orig.stop(); };
  orig.addEventListener('ended', () => { try { outStop(); } catch {} out.dispatchEvent(new Event('ended')); });
  return out;
}

function pick(o, keys) {
  const r = {};
  for (const k of keys) if (o[k] !== undefined) r[k] = o[k];
  return r;
}
