// 引擎：把偵測結果交給每個反應的觸發器，判斷維持時間與冷卻，觸發效果與音效。
// 這個檔案跟具體反應無關；新增反應不需要改這裡。
import { Tracking3D } from '../lib/tracking-3d.js';
import reactions from '../reactions/index.js';
import { detectors } from '../detectors/index.js';
import { effects } from '../effects/index.js';
import { builtinSounds } from '../effects/sounds.js';
import { dataUrlToBlob } from '../lib/data-url.js';
import { Scene } from './scene.js';
import { makeCustomReaction } from '../lib/custom.js';
import { GestureHistory } from '../lib/gesture-history.js';
import { featuresOf } from '../detectors/custom-pose.js';
import { HOLD_BASE_MS, holdScale } from '../lib/settings.js';

const MAX_HOLD_GAP_MS = 250;

export class Engine {
  constructor(mixer) {
    this.mixer = mixer;
    this.settings = null;
    this.enabled = true;
    this.pipelines = [];
    this.errors = [];   // 接管攝影機／麥克風時遇到的問題（面板會顯示）
    this.active = [];
    this.assets = {};   // 反應id → { image: ImageBitmap, sound: AudioBuffer }
    this._cache = new Map();
    this.lastDetectionAt = null;
    this.tracking = new Tracking3D();
    this.previewAxes = false;
    this.lastFrame = null;
    this.scene = new Scene(); // 人像遮罩＋背景（響指消失用）
    this.listeners = new Set(); // 0.12.0：每次偵測完通知（試鏡頁錄自訂動作用）
    this.force = null;          // 0.12.0：錄製時強制跑手部＋身體模型
    this.history = new GestureHistory(); // 0.19.0：最近 8 秒的特徵與分數（誤判回饋用，只在記憶體）
    this.recording = false;     // 錄製中：只算分數，不觸發
    this.states = reactions.map((r) => this._makeState(r));
  }

  _makeState(r) {
    // trigger.all = 好幾個條件同時成立（例如「抱頭」＋「張嘴」）；分數取最低的那個
    const parts = r.trigger.all || [{ detector: r.trigger.detector, params: r.trigger.params }];
    const dets = parts.map((p) => {
      const d = detectors[p.detector];
      if (!d) throw new Error(`反應 ${r.id} 用到不存在的觸發器 ${p.detector}`);
      return { def: d, inst: d.create(p.params || {}) };
    });
    const det = {
      update(frame, now, cfg) {
        let score = Infinity; const info = { texts: [] };
        for (const d of dets) {
          const res = d.inst.update(frame, now, cfg);
          score = Math.min(score, res.score);
          Object.assign(info, res.info || {});
          if (res.info?.text) info.texts.push(res.info.text);
        }
        info.text = info.texts.join(' · ');
        return { score, info };
      },
      reset() { for (const d of dets) d.inst.reset?.(); },
      fastHands: dets.some((d) => d.def.fastHands),
    };
    const needs = new Set(dets.map((d) => d.def.needs));
    if (dets.some((d) => d.def.usesAudio)) needs.add('audio');
    const fx = effects[r.effect.type];
    if (fx?.needs) needs.add(fx.needs);
    const event = dets.some((d) => d.def.event); // 一次性事件（響指）：不套維持時間
    // 優先順序：有用到手勢的 > 只看臉的；條件越多越優先（越具體）
    const priority = (needs.has('hands') || needs.has('pose') ? 10 : 0) + dets.length + (r.priority || 0); // r.priority：反應可以自己加優先（龜派氣功 +2，實測照片會被「抱頭張嘴」搶走）
    // 調門檻有沒有用：甩動事件、自己記狀態的（分數只有 0／1）、沒有門檻設定的都不行
    const tunable = !event && !dets.some((d) => d.def.binary) && !!r.settings?.some((f) => f.key === 'threshold');
    return { r, det, needs, priority, event, tunable, toggle: !!fx?.toggle, continuous: !!fx?.continuous, stackable: !!fx?.stackable, blocksOthers: !!fx?.blocksOthers, score: 0, info: null, aboveSince: null, cooldownUntil: 0, fired: 0, hold: 0 };
  }

  cfg(id) { return this.settings?.reactions?.[id] || {}; }

  // 'fast'＝手部模型每次偵測都跑（0.9.6：開槍這種靠手腕一甩的觸發器，隔一次才跑會慢 0.1 秒、連發不順）
  needsHands() {
    if (this.armorPreview || this.force?.hands) return 'fast';
    if (this.previewAxes) return 'fast';
    const on = this.states.filter((st) => st.needs.has('hands') && this.cfg(st.r.id).enabled !== false);
    if (!on.length) return false;
    return on.some((st) => st.det.fastHands) ? 'fast' : true;
  }

  // 身體姿勢（手肘）：有啟用的反應需要才跑
  needsPose() {
    if (this.armorListening || this.armorPreview || this.previewAxes || this.force?.pose) return true;
    return this.states.some((st) => st.needs.has('pose') && this.cfg(st.r.id).enabled !== false);
  }

  // 人像遮罩：消失特效進行中每次都要；平常（有啟用的話）慢慢要，用來學背景
  needsSeg() {
    if (this.active.some((a) => a.st.needs.has('segmentation'))) return 'fast';
    if (this.armorPreview) return 'slow';
    return this.states.some((st) => st.needs.has('segmentation') && this.cfg(st.r.id).enabled !== false) ? 'slow' : false;
  }

  // 每一幀攝影機畫面（不管有沒有特效）：給背景學習用
  observe(source, w, h, now) {
    if (!this.needsSeg()) return;
    try { this.scene.observe(source, w, h, now); } catch (e) {
      if (!this._sceneErr) { this._sceneErr = true; this.errors.push('背景學習失敗：' + (e.message || e)); console.warn('[reaction-cam] 背景學習失敗', e); }
    }
  }

  async applySettings(s) {
    this.settings = s;
    this.enabled = s.enabled !== false;
    if (!this.enabled) this.tracking.reset();
    this._syncCustom(s.custom || []);
    for (const st of this.states) {
      if (this.enabled && this.cfg(st.r.id).enabled !== false) continue;
      st.aboveSince = null;
      st.hold = st.score = 0;
      st.det.reset();
    }
    this.mixer.setMonitorVolume(s.monitorVolume ?? 0.6);
    this.mixer.sfxVolume = s.sfxVolume ?? 1;
    this.mixer.sendToMeeting = s.mixAudio !== false;
    // 有啟用的反應要聽聲音（響指）才開始聽麥克風
    const listen = this.enabled && this.states.some((st) => st.needs.has('audio') && this.cfg(st.r.id).enabled !== false && this.cfg(st.r.id).needSound !== false);
    this.mixer.setListenClicks?.(listen);
    // 消失中的反應被關掉 → 直接回來
    this.active = this.active.filter((a) => this.cfg(a.st.r.id).enabled !== false);
    for (const { r } of this.states) {
      const c = this.cfg(r.id);
      const a = (this.assets[r.id] ||= {});
      const fields = r.settings || [];
      for (const f of fields) {
        const v = c[f.key];
        if (f.type === 'image') a[f.key] = v ? await this._load(v, () => loadImage(v)) : null;
        if (f.type === 'audio') a[f.key] = v ? await this._load(v, () => this.mixer.decode(v)).catch(() => null) : null;
      }
    }
  }

  // 自訂動作：依設定增減 states（內建反應不動）。模板或呈現方式改了就重建那一個。
  _syncCustom(list) {
    const keep = [];
    for (const c of list) {
      if (!c?.id || !c.tpl) continue;
      const sig = JSON.stringify([c.tpl, c.mode, c.size, c.durationMs, c.side, c.name]);
      let st = this.states.find((x) => x.r.id === c.id);
      if (!st || st.sig !== sig) {
        if (st) this.active = this.active.filter((a) => a.st !== st);
        st = this._makeState(makeCustomReaction(c)); st.sig = sig;
      }
      keep.push(st);
    }
    const ids = new Set(list.map((c) => c.id));
    this.active = this.active.filter((a) => !a.st.r.custom || ids.has(a.st.r.id));
    this.states = [...this.states.filter((x) => !x.r.custom), ...keep];
  }

  async _load(key, fn) {
    if (!this._cache.has(key)) this._cache.set(key, fn());
    return this._cache.get(key);
  }

  // 各動作使用自己的維持時間，全域滑桿等比例調整
  holdFor(st) {
    if (st.event) return 0;
    const base = (st.r.trigger.holdMs ?? HOLD_BASE_MS) * holdScale(this.settings);
    if (base === 0) return 0;
    // 只看臉的反應：如果有手勢反應已經快成立（分數到門檻 3 成以上），多等一下讓它先
    const rising = !st.needs.has('hands') && this.states.some((o) => o.needs.has('hands') && this.cfg(o.r.id).enabled !== false && o.thr && o.score >= o.thr * 0.3);
    const extra = rising ? 200 : 0;
    return base + extra;
  }

  onDetection(frame, now) {
    this.lastFrame = frame;
    if (frame.seg) this.scene.setMask(frame.seg, now, !!frame.face);
    frame.audio = this.mixer.clicks || null;
    if (!this.enabled) { this._notify(frame, now); return; }
    frame.anchors = this.tracking.update(frame, now);
    // 只累計連續收到的辨識結果，避免頁面卡頓期間也算作維持動作。
    const gap = this.lastDetectionAt == null ? 0 : now - this.lastDetectionAt;
    this.lastDetectionAt = now;
    const ready = [];
    for (const st of this.states) {
      const c = this.cfg(st.r.id);
      if (c.enabled === false) {
        st.aboveSince = st.info = null;
        st.hold = st.score = 0;
        continue;
      }
      if (gap > MAX_HOLD_GAP_MS || gap < 0) st.aboveSince = null;
      const { score, info } = st.det.update(frame, now, c);
      st.score = score; st.info = info;
      st.thr = c.threshold ?? 0.5;
      if (score >= st.thr) {
        st.aboveSince ??= now;
        const need = this.holdFor(st);
        st.hold = need === 0 ? 1 : Math.min(1, (now - st.aboveSince) / need);
        if (now - st.aboveSince >= need && now >= st.cooldownUntil) ready.push(st);
      } else {
        st.aboveSince = null;
        st.hold = 0;
      }
    }
    if (!this.recording && !this.teaching) this._remember(frame, now);
    this._notify(frame, now);
    if (this.recording) return;
    // 持續型效果（龜派氣功）集氣中：只管它自己（推出去→發射、放掉→取消），別的反應都先不放
    // 發射中也一直更新手的位置與方向（氣功波的起點跟著手）
    for (const a of this.active) if (a.phase === 'fire' && a.st.continuous && a.st.info?.ball) a.live = a.st.info;
    const charging = this.active.filter((a) => a.phase === 'charge');
    // 0.9.8：獨佔型（龜派氣功 blocksOthers）集氣／發射中：不觸發別的，已經在畫面上的蜘蛛絲／開槍也不會再射新的一發
    const blocker = this.active.find((a) => a.st.blocksOthers && (a.phase === 'charge' || a.phase === 'fire'));
    for (const a of charging) {
      if (blocker && a !== blocker) { const keep = a.live; this._updateCharge(a, now); if (a.phase === 'charge') a.live = keep; }
      else this._updateCharge(a, now);
    }
    if (blocker) return;
    // 可疊加的持續型效果（0.9.6：蜘蛛絲、開槍、龜派氣功）：畫面上只有這幾種時，別的可疊加反應可以同時開始
    const stackOnly = this.active.length > 0 && this.active.every((a) => a.st.stackable);
    if (stackOnly) {
      const cand = ready.filter((s) => s.stackable && !this.active.some((a) => a.st === s && a.phase === 'charge'));
      if (!cand.length) return;
      cand.sort((a, b) => b.priority - a.priority || b.score / b.thr - a.score / a.thr);
      this._fireByGesture(cand[0], now);
      return;
    }
    if (charging.length) return;
    // 一次只放一張：畫面上已經有效果、或剛結束不久，就先不觸發別的
    if (!ready.length || now < (this.lockUntil || 0)) return;
    let pick;
    if (this.hasActive(now)) {
      // 隱形中：只有同一個切換型反應（再彈一次響指）可以觸發
      const g = this.active[0];
      if (g.phase !== 'gone') return;
      pick = ready.find((s) => s === g.st);
      if (!pick) return;
    } else {
      ready.sort((a, b) => b.priority - a.priority || b.score / b.thr - a.score / a.thr);
      pick = ready[0];
      // 有更具體（優先順序更高）的反應也快成立了 → 先等它，不放比較籠統的那個
      const rival = !pick.event && this.states.some((o) => o !== pick && o.priority > pick.priority && !o.event && this.cfg(o.r.id).enabled !== false && o.score >= o.thr * 0.6);
      if (rival) return;
    }
    this._fireByGesture(pick, now);
  }

  _remember(frame, now) {
    const scores = {};
    for (const st of this.states) if (this.cfg(st.r.id).enabled !== false) scores[st.r.id] = st.score;
    this.history.push(now, featuresOf(frame), scores);
  }

  // 動作觸發的才記進歷史（測試按鈕直接叫 fire，不算）
  _fireByGesture(st, now) {
    const holdMs = this.holdFor(st);
    if (this.fire(st.r.id, now)) this.history.trigger(st.r.id, now, holdMs);
  }

  _notify(frame, now) { for (const fn of this.listeners) { try { fn(frame, now); } catch (e) { console.warn('[reaction-cam] listener', e); } } }

  fire(id, now = performance.now()) {
    const st = this.states.find((s) => s.r.id === id);
    if (!st) return false;
    const r = st.r, fx = effects[r.effect.type];
    const params = r.effect.params || {};
    let back = false;
    if (fx.continuous) {
      // 持續型：沒在進行 → 開始集氣（一直持續到推出去或放掉）；集氣中 → 直接發射（面板的測試按鈕）
      const cur = this.active.find((a) => a.st === st && a.phase === 'charge');
      if (cur) { this._release(cur, now); return true; }
      const entry = { st, start: now, dur: Infinity, phase: 'charge', state: {}, live: st.info, lostAt: null };
      // 可疊加：畫面上只有可疊加效果時一起放（同一個反應正在淡掉的那份留著，照自己的時間淡完）
      if (this.active.length && !(st.stackable && this.active.every((a) => a.st.stackable))) return false;
      this.active = [...this.active, entry];
    } else if (fx.toggle) {
      // 切換型（響指消失）：沒在進行 → 消失；隱形中 → 回來；正在消失／回來的途中 → 不理
      const cur = this.active.find((a) => a.st === st);
      if (cur && cur.phase !== 'gone') return false;
      if (cur) {
        back = true;
        cur.phase = 'in'; cur.start = now; cur.dur = fx.duration(params, 'in');
        this.lockUntil = now + cur.dur + 300;
        st.cooldownUntil = now + cur.dur + (r.trigger.cooldownMs ?? 2000);
      } else {
        const dur = fx.duration(params, 'out');
        this.active = [{ st, start: now, dur, phase: 'out', state: {} }];
        this.lockUntil = now + dur;
        st.cooldownUntil = now + dur + 300; // 消失完就可以再彈回來
      }
    } else {
      // soundMs：上傳的音效長度（floatUp 讓圖片停到背景音樂播完）
      const sb = r.effect.sound ? this.assets[r.id]?.[r.effect.sound] : null;
      const dur = fx.duration({ ...params, soundMs: (sb?.duration || 0) * 1000 });
      this.active = [{ st, start: now, dur, soundMs: (sb?.duration || 0) * 1000, state: {} }]; // 一次只顯示一個效果
      this.lockUntil = now + dur + 800;         // 效果結束後 0.8 秒內不觸發別的
      st.cooldownUntil = now + dur + (r.trigger.cooldownMs ?? 2000);
    }
    st.aboveSince = null;
    st.fired++;
    const a = this.assets[r.id] || {};
    const key = back ? r.effect.soundBack : r.effect.sound;
    const fb = back ? r.effect.fallbackSoundBack : r.effect.fallbackSound;
    let snd = key ? a[key] : null;
    if (!snd && fb && builtinSounds[fb]) {
      const ctx = this.mixer.ensure();
      snd = (this._builtin ||= {})[fb] ||= builtinSounds[fb](ctx);
    }
    const src = this.mixer.play(snd);
    if (fx.continuous) { const e = this.active.find((a) => a.st === st && a.phase === 'charge'); if (e) e.sound = src; }
    if (fx.stopSoundAtEnd) { const e = this.active.find((a) => a.st === st); if (e) e.sound = src; } // 效果結束時停掉（背景音樂）
    return true;
  }

  // ---- 持續型效果（continuous: true）----
  // 集氣中每次偵測呼叫：更新手的位置（a.live＝觸發器的 info）；info.push → 發射；
  // 分數掉到門檻一半以下超過 graceMs（預設 400）→ 取消（能量球縮小消失）。
  _updateCharge(a, now) {
    const st = a.st;
    if (st.info?.ball) a.live = st.info;
    if (st.info?.push) return this._release(a, now);
    if (st.score >= st.thr * 0.5) { a.lostAt = null; return; }
    a.lostAt ??= now;
    if (now - a.lostAt < (st.r.effect.params?.graceMs ?? 400)) return;
    const fx = effects[st.r.effect.type];
    this._stopSound(a);
    a.phase = 'cancel'; a.start = now; a.dur = fx.duration(st.r.effect.params || {}, 'cancel');
    this.lockUntil = now + a.dur + 300;
    // 可疊加的（蜘蛛絲、開槍）淡掉中也可以馬上再開始（新的一份，舊的照自己的時間淡完）
    st.cooldownUntil = now + (st.stackable ? 300 : a.dur + 500);
  }

  // 發射：記下集氣多久（效果依此決定爆炸大小），停掉集氣音效、放發射音效
  _release(a, now) {
    const st = a.st, r = st.r, fx = effects[r.effect.type];
    const chargedMs = now - a.start;
    a.state.chargedMs = chargedMs;
    a.state.aim = st.info?.aim || null; // 發射方向（效果決定飛去哪裡爆炸）
    if (st.info?.ball) a.live = st.info;
    this._stopSound(a);
    a.phase = 'fire'; a.start = now; a.dur = fx.duration({ ...(r.effect.params || {}), chargedMs }, 'fire');
    this.lockUntil = now + a.dur + 800;
    st.cooldownUntil = now + a.dur + (r.trigger.cooldownMs ?? 2000);
    st.aboveSince = null;
    let snd = r.effect.soundFire ? this.assets[r.id]?.[r.effect.soundFire] : null;
    const fb = r.effect.fallbackSoundFire;
    if (!snd && fb && builtinSounds[fb]) snd = (this._builtin ||= {})[fb] ||= builtinSounds[fb](this.mixer.ensure());
    this.mixer.play(snd);
  }

  // 效果自己要在某個時間點放音效（0.9.4 蜘蛛絲：每一發射出去、黏上去）：上傳／素材資料夾的優先，沒有就用內建
  _sfx(r, key, fb) {
    let snd = key ? this.assets[r.id]?.[key] : null;
    if (!snd && fb && builtinSounds[fb]) snd = (this._builtin ||= {})[fb] ||= builtinSounds[fb](this.mixer.ensure());
    return this.mixer.play(snd);
  }

  _stopSound(a) { try { a.sound?.stop?.(); } catch {} a.sound = null; }

  // 隱形中嗎（面板顯示用）
  vanishPhase() { return this.active.find((a) => a.st.toggle)?.phase || null; }

  hasActive(now) {
    if (!this.active.length) return false;
    this.active = this.active.filter((a) => {
      if (now - a.start < a.dur) return true;
      if (a.phase === 'out') { a.phase = 'gone'; a.start = now; a.dur = Infinity; return true; } // 消失完 → 一直隱形
      if (effects[a.st.r.effect.type]?.stopSoundAtEnd) this._stopSound(a);
      return false;
    });
    return this.active.length > 0;
  }

  render(ctx, w, h, now) {
    for (const a of this.active) {
      const r = a.st.r, fx = effects[r.effect.type];
      const assets = this.assets[r.id] || {};
      const view = r.effect.image ? this.cfg(r.id)[r.effect.image + 'View'] : null; // 設定頁調的顯示範圍
      try {
        fx.draw(ctx, w, h, now - a.start, { ...(r.effect.params || {}), view, soundMs: a.soundMs || 0 },
          { image: r.effect.image ? assets[r.effect.image] : null, frame: this.lastFrame, anchors: this.lastFrame?.anchors, scene: this.scene, state: a.state, phase: a.phase, live: a.live, now,
            sfx: (key, fb) => this._sfx(r, key, fb) });
      } catch (e) {
        // 特效出錯不能拖垮攝影機：記下來、結束這個效果
        this.errors.push(`${r.name} 特效出錯：${e.message || e}`);
        console.warn('[reaction-cam] 特效出錯', e);
        this.active = this.active.filter((x) => x !== a);
      }
    }
  }

  recalibrate() { for (const st of this.states) st.det.reset?.(); }

  // 「教它認我的動作」（0.19.0 前提示寫死成挑眉）：先放鬆 relaxMs，再做動作 actMs，用兩段分數的中間值當門檻。
  // onStep(階段文字, 剩餘毫秒) 用來更新畫面提示。回傳新門檻（失敗回傳 null）。
  async teach(id, onStep, { relaxMs = 2500, actMs = 3000 } = {}) {
    const st = this.states.find((s) => s.r.id === id);
    if (!st || this.teaching) return null;
    this.teaching = true;
    const saveCool = st.cooldownUntil;
    st.cooldownUntil = Infinity; // 教學時不要觸發
    st.det.reset?.();
    const collect = async (label, ms) => {
      const vals = [], t0 = performance.now();
      while (performance.now() - t0 < ms) {
        await new Promise((r) => setTimeout(r, 100));
        onStep(label, ms - (performance.now() - t0));
        if (this.lastFrame?.face && !st.info?.calibrating) vals.push(st.score);
      }
      return vals.sort((a, b) => a - b);
    };
    try {
      // 先等基準校準完
      const t0 = performance.now();
      while (st.info?.calibrating !== false && st.info?.face !== false && performance.now() - t0 < 4000) {
        onStep('放鬆，保持自然表情', 0); await new Promise((r) => setTimeout(r, 100));
        if (st.info && !st.info.calibrating) break;
      }
      const relax = await collect('放鬆，保持自然表情', relaxMs);
      const act = await collect(`現在做「${st.r.name.split('→')[0].trim()}」，維持住！`, actMs);
      if (relax.length < 5 || act.length < 5) return null;
      const hi = relax[Math.floor(relax.length * 0.95)];
      const top = act[Math.floor(act.length * 0.8)];
      if (top <= hi * 1.2 + 0.03) return { ok: false, relax: hi, act: top };
      const thr = Math.round((hi + (top - hi) * 0.45) * 100) / 100;
      return { ok: true, threshold: Math.max(0.1, thr), relax: hi, act: top };
    } finally {
      st.cooldownUntil = Math.min(saveCool, performance.now() + 1500);
      this.teaching = false;
    }
  }
}

async function loadImage(dataUrl) {
  const blob = dataUrlToBlob(dataUrl);
  return await createImageBitmap(blob);
}
