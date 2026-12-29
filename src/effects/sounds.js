// 內建合成音效（沒上傳音檔時用）。全部用 Web Audio 現場合成，不含任何外部音檔。
export const builtinSounds = {
  // 極光之門（0.22.0）：和弦泛音慢慢亮起＋氣流 → 吸進去的往上掃 → 關門低頻一沉，2.7 秒
  gateOpen(ctx) { return gate(ctx, 2.7, 1.0, 2.0); },
  // 從門裡回來：開門短一點，2.4 秒
  gateBack(ctx) { return gate(ctx, 2.4, 0.7, 1.7); },
  // 掌心炮集氣（0.18.0）：往上爬升的電流嗡聲，0.75 秒
  palmCharge(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 0.75);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let a = 0, b = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr, q = t / 0.75, f = 180 + 1300 * q * q;
      a += (2 * Math.PI * f) / sr; b += (2 * Math.PI * f * 1.505) / sr;
      const env = Math.min(1, t / 0.05) * (0.25 + 0.75 * q) * Math.min(1, (0.75 - t) / 0.02);
      d[i] = Math.tanh(Math.sin(a + 0.8 * Math.sin(b)) + 0.35 * Math.sin(b)) * (0.8 + 0.2 * Math.sin(2 * Math.PI * 46 * t)) * env * 0.42;
    }
    return buf;
  },
  // 掌心炮發射（0.18.0）：低頻重擊＋往下掃的能量聲＋氣流尾音，0.9 秒
  palmBlast(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 0.9);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let p = 0, k = 0, lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      p += (2 * Math.PI * (1500 * Math.exp(-t * 11) + 140)) / sr;
      k += (2 * Math.PI * (130 * Math.exp(-t * 18) + 42)) / sr;
      lp += ((Math.random() * 2 - 1) - lp) * (0.5 * Math.exp(-t * 5) + 0.04);
      const zap = Math.sin(p + 1.6 * Math.sin(p * 0.5)) * Math.exp(-t * 7);
      const thump = Math.sin(k) * Math.exp(-t * 9) * 1.4;
      d[i] = Math.tanh((zap * 0.8 + thump + lp * 2 * Math.exp(-t * 4.5)) * Math.min(1, t / 0.003) * 1.4) * Math.min(1, (0.9 - t) / 0.08) * 0.85;
    }
    return buf;
  },
  // 泡泡破掉（0.10.5）：「啵」：很短的音高往下掉的正弦＋一點點細碎的水聲，0.16 秒
  bubblePop(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 0.16);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let ph = 0, lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * (1500 * Math.exp(-t * 45) + 380)) / sr;
      const tone = Math.sin(ph) * Math.exp(-t * 38) * Math.min(1, t / 0.002);
      lp += ((Math.random() * 2 - 1) - lp) * 0.35;
      const fizz = lp * Math.exp(-t * 28) * 0.25 * Math.max(0, Math.min(1, (t - 0.01) / 0.01));
      d[i] = Math.tanh((tone + fizz) * 1.3) * 0.8;
    }
    return buf;
  },
  // 金屬爪伸出：「鏘——」：金屬摩擦的噪聲往上掃（0.12 秒）＋幾個不和諧的高頻泛音餘響，0.6 秒
  snikt(ctx) { return metal(ctx, 0.6, 1); },
  // 金屬爪收回：短一點、往下掃
  sniktBack(ctx) { return metal(ctx, 0.4, -1); },
  // 揮爪（0.10.2）：「咻——鏘」：低沉的風切聲往上掃＋刀刃劃過的金屬摩擦＋最後一聲清亮的餘響，0.55 秒
  clawSlash(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 0.55);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0;
    const pf = [3150, 4420, 6870], ph = [0, 0, 0];
    for (let i = 0; i < len; i++) {
      const t = i / sr, n = Math.random() * 2 - 1;
      // 風切：寬帶通由 400 掃到 2200
      let f = 400 + 1800 * Math.min(1, t / 0.16), w = (2 * Math.PI * f) / sr, q = 0.9;
      const ya = n * (1 - q) * 2 + 2 * q * Math.cos(w) * a1 - q * q * a2; a2 = a1; a1 = ya;
      const whoosh = ya * Math.min(1, t / 0.05) * Math.exp(-Math.max(0, t - 0.08) * 16) * 3.2;
      // 金屬摩擦：窄帶通 2500→7000
      f = 2500 + 4500 * Math.min(1, t / 0.12); w = (2 * Math.PI * f) / sr; q = 0.975;
      const yb = n * (1 - q) * 2 + 2 * q * Math.cos(w) * b1 - q * q * b2; b2 = b1; b1 = yb;
      const scrape = yb * Math.max(0, Math.min(1, (t - 0.03) / 0.03)) * Math.exp(-Math.max(0, t - 0.1) * 30) * 3;
      let ring = 0;
      pf.forEach((p, k) => { ph[k] += (2 * Math.PI * p) / sr; ring += Math.sin(ph[k]) / (k + 1.2); });
      ring *= Math.max(0, Math.min(1, (t - 0.09) / 0.01)) * Math.exp(-(t - 0.09) * 9) * 0.45;
      d[i] = Math.tanh(whoosh + scrape + ring) * 0.85;
    }
    return buf;
  },
  // 刺穿（0.10.2）：「咚、喀啦」：短促的低頻撞擊＋金屬撞擊聲＋玻璃碎裂的細碎噪聲，0.7 秒
  clawStab(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 0.7);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let ph = 0, hp = 0, last = 0;
    const pf = [2210, 3570, 5130], pp = [0, 0, 0];
    for (let i = 0; i < len; i++) {
      const t = i / sr, n = Math.random() * 2 - 1;
      ph += (2 * Math.PI * (140 * Math.exp(-t * 25) + 50)) / sr;
      const thump = Math.sin(ph) * Math.exp(-t * 16) * 1.3;
      hp = n - last; last = n;
      const crack = hp * Math.exp(-t * 50) * 1.2;
      const glass = (Math.random() < 0.02 * Math.exp(-t * 5) ? n * 2 : 0) * Math.min(1, t / 0.02);
      let ring = 0;
      pf.forEach((p, k) => { pp[k] += (2 * Math.PI * p) / sr; ring += Math.sin(pp[k]) / (k + 1.5); });
      ring *= Math.exp(-t * 8) * 0.5;
      d[i] = Math.tanh((thump + crack + glass + ring) * 1.8) * 0.88;
    }
    return buf;
  },
  // 蜘蛛絲射出：空空的「咻——」：氣音從高往低掃、前面快速變大後拖一點尾巴，0.45 秒（帶一點空洞的共鳴）
  thwip(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 0.45);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let y1 = 0, y2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const f = 4200 * Math.exp(-t * 6) + 500;          // 共鳴頻率往下滑
      const w = (2 * Math.PI * f) / sr, q = 0.985;      // 窄帶通（二階共振）＝有點空、像吹過管子
      const n = Math.random() * 2 - 1;
      const y = n * (1 - q) * 2 + 2 * q * Math.cos(w) * y1 - q * q * y2;
      y2 = y1; y1 = y;
      const env = Math.min(1, t / 0.025) * Math.exp(-t * 7);
      d[i] = Math.tanh(y * env * 2.2) * 0.75;
    }
    return buf;
  },
  // 蜘蛛絲黏上去：短短濕濕的「啪」：低沉的悶響＋一點黏稠的噪聲，0.25 秒
  webStick(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 0.25);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let lp = 0, ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const n = Math.random() * 2 - 1;
      lp += (n - lp) * 0.25;
      ph += (2 * Math.PI * (210 * Math.exp(-t * 25) + 70)) / sr;
      const thud = Math.sin(ph) * Math.exp(-t * 28);
      const slap = lp * Math.exp(-t * 45) * 1.4;
      const goo = (Math.random() < 0.004 ? n : 0) * Math.exp(-t * 15);
      d[i] = Math.tanh((thud + slap + goo) * 1.8) * 0.8;
    }
    return buf;
  },
  // 開槍：尖銳的「砰！」：很短的爆裂噪聲＋低頻衝擊＋一點房間殘響尾巴，0.9 秒
  gunshot(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 0.9);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let ph = 0, lp = 0, tail = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const n = Math.random() * 2 - 1;
      const crack = n * Math.exp(-t * 90) * 1.6;               // 爆裂
      ph += (2 * Math.PI * (160 * Math.exp(-t * 30) + 45)) / sr;
      const thump = Math.sin(ph) * Math.exp(-t * 14) * 1.2;   // 低頻衝擊
      lp += (n - lp) * 0.08;
      tail = lp * Math.exp(-t * 6) * 0.9;                       // 悶悶的殘響
      const atk = Math.min(1, t / 0.0015);
      d[i] = Math.tanh((crack + thump + tail) * atk * 2.4) * 0.92;
    }
    return buf;
  },
  // 低沉的「咚——」：低頻下滑 + 一點噪聲衝擊 + 輕微失真
  boom(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 1.6);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const f = 38 + 85 * Math.exp(-t * 7);
      phase += (2 * Math.PI * f) / sr;
      const body = Math.sin(phase) * Math.exp(-t * 2.2);
      const click = (Math.random() * 2 - 1) * Math.exp(-t * 60) * 0.5;
      const x = (body + click) * 1.8;
      d[i] = Math.tanh(x) * 0.9;
    }
    return buf;
  },
  // 化成灰：沙沙的風聲慢慢變大再散掉，夾著細碎的劈啪聲
  dust(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 3.2);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let lp = 0, bp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.min(1, t / 0.5) * Math.exp(-Math.max(0, t - 0.6) * 1.6);
      const n = Math.random() * 2 - 1;
      lp += (n - lp) * 0.08;           // 低沉的風
      bp += (n - bp) * 0.5;            // 比較亮的沙沙聲
      const sand = (bp - lp) * 0.9 + lp * 0.6;
      const crackle = Math.random() < 0.0025 * env ? (Math.random() * 2 - 1) * 1.2 : 0;
      d[i] = Math.tanh((sand * env + crackle) * 1.4) * 0.55;
    }
    return buf;
  },
  // 瞬間移動：短短的「咻——」：音高快速往上滑的嗡聲 + 亮的氣音，0.6 秒
  teleport(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 0.7);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let ph = 0, lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.min(1, t / 0.03) * Math.exp(-Math.max(0, t - 0.15) * 7);
      const f = 300 + 2600 * (1 - Math.exp(-t * 9));
      ph += (2 * Math.PI * f) / sr;
      const n = Math.random() * 2 - 1;
      lp += (n - lp) * 0.35;
      d[i] = Math.tanh((Math.sin(ph) * 0.5 + (n - lp) * 0.6) * env * 1.5) * 0.5;
    }
    return buf;
  },
  teleportBack(ctx) {
    const src = builtinSounds.teleport(ctx);
    const s = src.getChannelData(0);
    const buf = ctx.createBuffer(1, s.length, ctx.sampleRate);
    const o = buf.getChannelData(0);
    for (let i = 0; i < s.length; i++) o[i] = s[s.length - 1 - i];
    return buf;
  },
  // 聚回來：同一段聲音倒著放（吸回來的感覺）
  dustBack(ctx) {
    const src = builtinSounds.dust(ctx);
    const d = src.getChannelData(0);
    const buf = ctx.createBuffer(1, d.length, ctx.sampleRate);
    const o = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) o[i] = d[d.length - 1 - i];
    return buf;
  },
  // 集氣：低沉的嗡聲音高慢慢往上爬、越來越大聲，夾著越來越密的電流劈啪聲（5 秒）
  charge(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 5);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let ph = 0, ph2 = 0, lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr, k = Math.min(1, t / 3);
      const env = Math.min(1, t / 0.3) * (0.35 + 0.65 * k) * (t > 4.7 ? (5 - t) / 0.3 : 1);
      const f = 70 + 90 * k + 6 * Math.sin(t * 30);
      ph += (2 * Math.PI * f) / sr; ph2 += (2 * Math.PI * f * 2.01) / sr;
      const n = Math.random() * 2 - 1;
      lp += (n - lp) * 0.15;
      const zap = Math.random() < 0.0008 + 0.004 * k ? (Math.random() * 2 - 1) * 1.3 : 0;
      d[i] = Math.tanh((Math.sin(ph) * 0.7 + Math.sin(ph2) * 0.3 + lp * 0.5 * k + zap) * env * 1.6) * 0.5;
    }
    return buf;
  },
  // 發射：「轟——」：一開始很亮的噪聲衝擊，接低頻爆炸聲慢慢散掉（2.5 秒）
  blast(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 2.5);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let ph = 0, lp = 0, lp2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const n = Math.random() * 2 - 1;
      lp += (n - lp) * 0.05; lp2 += (n - lp2) * 0.4;
      const f = 40 + 120 * Math.exp(-t * 5);
      ph += (2 * Math.PI * f) / sr;
      const whoosh = (lp2 - lp) * Math.min(1, t / 0.02) * Math.exp(-t * 6) * 1.2;
      const body = (Math.sin(ph) * 0.9 + lp * 3) * Math.min(1, t / 0.04) * Math.exp(-t * 1.6);
      d[i] = Math.tanh((whoosh + body) * 1.8) * 0.8;
    }
    return buf;
  },
  // 三檔吹氣：「呼——」的吹氣聲＋慢慢升高的哨音（3 秒；變大或取消時停掉）
  blowUp(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 3);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let lp = 0, bp = 0, ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.min(1, t / 0.15) * (t > 2.7 ? (3 - t) / 0.3 : 1);
      const n = Math.random() * 2 - 1;
      lp += (n - lp) * 0.25; bp += (lp - bp) * 0.05;
      ph += (2 * Math.PI * (300 + 500 * Math.min(1, t / 2.2))) / sr;
      d[i] = ((lp - bp) * 0.9 + Math.sin(ph) * 0.12 * Math.min(1, t / 1)) * env * 0.6;
    }
    return buf;
  },
  // 三檔變大：「啵～嗡」橡皮彈一下（音高往上滑、帶顫音）＋低音撞擊（1.2 秒）
  boing(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 1.2);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let ph = 0, ph2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const f = 90 + 160 * (1 - Math.exp(-t * 9)) + 25 * Math.sin(t * 2 * Math.PI * 11) * Math.exp(-t * 2.5);
      ph += (2 * Math.PI * f) / sr; ph2 += (2 * Math.PI * 45) / sr;
      const body = Math.sin(ph) * Math.exp(-t * 2.6);
      const thump = Math.sin(ph2) * Math.exp(-t * 9) * 1.2 + (Math.random() * 2 - 1) * Math.exp(-t * 50) * 0.4;
      d[i] = Math.tanh((body + thump) * 1.6) * 0.8;
    }
    return buf;
  },
  // 比 O（0.11.0）：「叮咚～」答對：兩個鐘聲（高 → 低），帶泛音，1.1 秒
  neonDing(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 1.1);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const notes = [[0, 1318.5], [0.16, 1046.5]];
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      let v = 0;
      for (const [t0, f] of notes) {
        const u = t - t0;
        if (u < 0) continue;
        const env = Math.min(1, u / 0.004) * Math.exp(-u * 3.2);
        v += (Math.sin(2 * Math.PI * f * u) + 0.35 * Math.sin(2 * Math.PI * f * 2.01 * u) * Math.exp(-u * 6) + 0.15 * Math.sin(2 * Math.PI * f * 3.03 * u) * Math.exp(-u * 9)) * env;
      }
      d[i] = Math.tanh(v * 0.9) * 0.7;
    }
    return buf;
  },
  // 比 X（0.11.0）：「嗶嗶」答錯：兩聲低沉刺耳的蜂鳴（鋸齒波＋方波），0.6 秒
  neonBuzz(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 0.6);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const on = (t < 0.22 ? 1 : 0) + (t > 0.3 && t < 0.56 ? 1 : 0);
      const u = t < 0.26 ? t : t - 0.3;
      const env = on * Math.min(1, u / 0.006) * Math.min(1, (0.22 - Math.min(0.22, u)) / 0.02 + 0.0001);
      const saw = ((t * 155) % 1) * 2 - 1, sq = Math.sin(2 * Math.PI * 233 * t) > 0 ? 0.5 : -0.5;
      d[i] = Math.tanh((saw * 0.7 + sq * 0.5) * 1.4) * env * 0.55;
    }
    return buf;
  },
  // 敲頭（0.11.0）：「咚！」：低音撞擊＋木頭敲擊的短泛音，0.5 秒
  bonk(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 0.5);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let ph = 0, lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * (120 + 260 * Math.exp(-t * 30))) / sr;
      const body = Math.sin(ph) * Math.exp(-t * 9);
      const wood = (Math.sin(2 * Math.PI * 690 * t) + 0.6 * Math.sin(2 * Math.PI * 1130 * t)) * Math.exp(-t * 40) * 0.5;
      lp += ((Math.random() * 2 - 1) - lp) * 0.3;
      const click = lp * Math.exp(-t * 120) * 0.8;
      d[i] = Math.tanh((body + wood + click) * 1.8) * 0.85;
    }
    return buf;
  },
  // 影分身（0.11.0）：「砰！」冒煙：低沉的悶爆＋往下掃的噪聲「噗嘶」，0.7 秒
  poof(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 0.7);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let ph = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * (70 + 120 * Math.exp(-t * 25))) / sr;
      const thump = Math.sin(ph) * Math.exp(-t * 10) * 1.2;
      const f = 2600 * Math.exp(-t * 4) + 300, w = (2 * Math.PI * f) / sr, q = 0.8;
      const y = (Math.random() * 2 - 1) * (1 - q) * 2 + 2 * q * Math.cos(w) * y1 - q * q * y2; y2 = y1; y1 = y;
      const hiss = y * Math.min(1, t / 0.005) * Math.exp(-t * 5) * 2.2;
      d[i] = Math.tanh((thump + hiss) * 1.5) * 0.8;
    }
    return buf;
  },
  // 雷神之鎚飛過來：「呼——嗚」：越來越近的風切（帶通噪聲往上掃、越來越大聲）＋低沉的嗡嗡聲，0.75 秒
  hammerWhoosh(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 0.75);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let y1 = 0, y2 = 0, ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr, k = t / 0.75;
      const f = 300 + 1500 * k * k, w = (2 * Math.PI * f) / sr, q = 0.93;
      const y = (Math.random() * 2 - 1) * (1 - q) * 2 + 2 * q * Math.cos(w) * y1 - q * q * y2; y2 = y1; y1 = y;
      const env = Math.pow(k, 1.6) * (k > 0.92 ? (1 - k) / 0.08 : 1);
      ph += (2 * Math.PI * (55 + 40 * k)) / sr;
      d[i] = Math.tanh((y * 3.5 + Math.sin(ph) * 0.35) * env * 1.4) * 0.8;
    }
    return buf;
  },
  // 鎚子握到手上：「咚」的重擊＋一陣電流劈啪聲，0.9 秒
  thunderCatch(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 0.9);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let ph = 0, hp = 0, prev = 0, crack = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * (48 + 70 * Math.exp(-t * 18))) / sr;
      const thump = Math.sin(ph) * Math.exp(-t * 6) * 1.2;
      const n = Math.random() * 2 - 1; hp = 0.85 * (hp + n - prev); prev = n;
      if (Math.random() < 0.0035 * Math.exp(-t * 3)) crack = 1; // 一下一下的電流爆裂
      crack *= 0.993;
      const zap = hp * (crack * 0.9 + 0.25 * Math.exp(-t * 25)) * Math.exp(-t * 2.5);
      d[i] = Math.tanh((thump + zap * 1.4) * 1.5) * 0.85;
    }
    return buf;
  },
  // 集雷：電流越來越強的「滋滋滋——」（帶通噪聲＋一下一下的爆裂＋低頻嗡），1.6 秒
  thunderCharge(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 1.6);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let y1 = 0, y2 = 0, crack = 0, ph = 0, hp = 0, prev = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr, k = t / 1.6, n = Math.random() * 2 - 1;
      const f = 900 + 1800 * k, w = (2 * Math.PI * f) / sr, q = 0.95;
      const y = n * (1 - q) * 2 + 2 * q * Math.cos(w) * y1 - q * q * y2; y2 = y1; y1 = y;
      hp = 0.8 * (hp + n - prev); prev = n;
      if (Math.random() < 0.002 + 0.006 * k) crack = 1;
      crack *= 0.992;
      ph += (2 * Math.PI * (60 + 30 * k)) / sr;
      const env = Math.min(1, t / 0.08) * (k > 0.85 ? (1 - k) / 0.15 : 1);
      d[i] = Math.tanh((y * 3 * (0.3 + 0.7 * k) + hp * crack * 0.9 + Math.sin(ph) * Math.sign(Math.sin(ph * 0.5)) * 0.25) * env * 1.4) * 0.8;
    }
    return buf;
  },
  // 雷擊：「啪喀——轟隆隆」：極短的爆裂（白噪聲）＋劈啪聲＋低頻滾動的雷聲，2.6 秒
  thunderStrike(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 2.6);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let lp = 0, lp2 = 0, hp = 0, prev = 0, crack = 0, ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr, n = Math.random() * 2 - 1;
      const snap = n * Math.exp(-t * 45) * 1.6;
      hp = 0.8 * (hp + n - prev); prev = n;
      if (Math.random() < 0.004 * Math.exp(-t * 4)) crack = 1;
      crack *= 0.994;
      const crackle = hp * crack * Math.exp(-t * 3) * 1.1;
      lp += (n - lp) * 0.02; lp2 += (lp - lp2) * 0.05; // 低頻的隆隆聲
      const roll = lp2 * 26 * Math.min(1, t / 0.06) * Math.exp(-t * 1.3) * (0.7 + 0.3 * Math.sin(t * 9 + Math.sin(t * 3) * 2));
      ph += (2 * Math.PI * (40 + 30 * Math.exp(-t * 8))) / sr;
      const body = Math.sin(ph) * Math.exp(-t * 3) * 0.6;
      d[i] = Math.tanh((snap + crackle + roll + body) * 1.3) * 0.9;
    }
    return buf;
  },
  // 放煙火（0.17.0）：跟煙火效果（24 發、開場晚 0.2 秒）同一張時間表：
  // 升空時低低的「咻」往上滑、綻放時「碰」（悶響＋噪聲衝擊，越大顆越響）、之後細碎的劈啪聲，5.6 秒
  fireworks(ctx) {
    const sr = ctx.sampleRate, len = Math.floor(sr * 5.6);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const SH = [[0, 0.48, 7.4], [0.03, 0.53, 8.6], [0.06, 0.58, 8.2], [0.1, 0.58, 7.8], [0.14, 0.66, 7.8], [0.22, 0.76, 8.8], [0.38, 0.92, 8], [1.04, 1.62, 9.2], [1.14, 1.7, 8.2], [1.24, 1.88, 12], [1.38, 1.98, 8.2], [1.44, 2.06, 13.2], [1.56, 2.14, 8.8], [1.62, 2.2, 9.4], [1.68, 2.3, 8.2], [1.74, 2.3, 7.4], [1.96, 2.84, 9.2], [2.02, 2.94, 12.2], [2.1, 3, 10.2], [2.22, 3.06, 9.4], [2.48, 3.22, 11.2], [2.62, 3.3, 10.6], [3.02, 3.62, 11.6], [3.12, 3.68, 8.6]];
    const OFF = 0.2;
    const add = (t0, fn, dur) => {
      const i0 = Math.max(0, Math.floor((t0 + OFF) * sr)), n = Math.min(len - i0, Math.floor(dur * sr));
      fn(i0, n);
    };
    SH.forEach(([launch, burst, rad], k) => {
      // 升空：帶通噪聲往上滑（每發不同高低），很小聲
      if (k % 2 === 0) add(launch, (i0, n) => {
        let y1 = 0, y2 = 0; const f0 = 500 + (k * 137) % 400, dur = burst - launch;
        for (let j = 0; j < n; j++) {
          const t = j / sr, f = f0 + 1600 * (t / dur), w = (2 * Math.PI * f) / sr, q = 0.97;
          const y = (Math.random() * 2 - 1) * (1 - q) * 2 + 2 * q * Math.cos(w) * y1 - q * q * y2; y2 = y1; y1 = y;
          d[i0 + j] += y * 1.6 * Math.min(1, t / 0.05) * Math.max(0, 1 - t / dur) * 0.35;
        }
      }, burst - launch);
      // 綻放：碰＋劈啪
      const g = 0.35 + 0.65 * Math.min(1, (rad - 6) / 7);
      add(burst, (i0, n) => {
        let ph = 0, lp = 0, hp = 0, prev = 0, crack = 0;
        for (let j = 0; j < n; j++) {
          const t = j / sr, nz = Math.random() * 2 - 1;
          ph += (2 * Math.PI * (45 + 90 * Math.exp(-t * 18))) / sr;
          const thump = Math.sin(ph) * Math.exp(-t * 7) * 1.1;
          lp += (nz - lp) * 0.25;
          const blast = lp * Math.exp(-t * 22) * 1.4;
          hp = 0.85 * (hp + nz - prev); prev = nz;
          if (t > 0.25 && Math.random() < 0.0012 * Math.exp(-(t - 0.25) * 1.5)) crack = 1;
          crack *= 0.993;
          const crackle = hp * crack * 0.5;
          d[i0 + j] += (thump + blast + crackle) * g * 0.55;
        }
      }, 1.8);
    });
    for (let i = 0; i < len; i++) d[i] = Math.tanh(d[i] * 1.2) * 0.85;
    return buf;
  },
};

// 金屬聲：摩擦噪聲（共振頻率掃過）＋不和諧泛音（像刀刃震動）
function metal(ctx, dur, dir) {
  const sr = ctx.sampleRate, len = Math.floor(sr * dur);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const partials = [2870, 4130, 5650, 7290];
  const ph = partials.map(() => 0);
  let y1 = 0, y2 = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const sw = Math.min(1, t / 0.12);
    const f = dir > 0 ? 1500 + 5000 * sw : 6000 - 4200 * sw;
    const w = (2 * Math.PI * f) / sr, q = 0.96;
    const y = (Math.random() * 2 - 1) * (1 - q) * 2 + 2 * q * Math.cos(w) * y1 - q * q * y2;
    y2 = y1; y1 = y;
    const scrape = y * Math.min(1, t / 0.01) * (t < 0.12 ? 1 : Math.exp(-(t - 0.12) * 40)) * 2.5;
    let ring = 0;
    partials.forEach((pf, k) => { ph[k] += (2 * Math.PI * pf) / sr; ring += Math.sin(ph[k]) / (k + 1.5); });
    ring *= Math.max(0, Math.min(1, (t - 0.06) / 0.02)) * Math.exp(-t * (dir > 0 ? 7 : 12)) * 0.6;
    d[i] = Math.tanh((scrape + ring) * 1.6) * 0.8;
  }
  return buf;
}

// 極光之門：tp＝開始吸的時間、tc＝開始關門的時間（秒）
function gate(ctx, dur, tp, tc) {
  const sr = ctx.sampleRate, len = Math.floor(sr * dur);
  const buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  const F = [196, 293.7, 440, 659.3, 987.8, 1318.5];
  let lp = 0, lp2 = 0, sw = 0, k = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr, pull = Math.max(0, Math.min(1, (t - tp) / (tc - tp)));
    let pad = 0;
    for (let j = 0; j < F.length; j++) pad += Math.sin(2 * Math.PI * F[j] * t + 1.5 * Math.sin(2 * Math.PI * (0.7 + j * 0.23) * t)) * Math.min(1, Math.max(0, (t - j * 0.1) / 0.35)) / (1 + j * 0.6);
    const fc = 0.03 + 0.1 * Math.min(1, t / tp) + 0.22 * pull;
    lp += ((Math.random() * 2 - 1) - lp) * fc; lp2 += (lp - lp2) * 0.02;
    const on = t > tp && t < tc + 0.05 ? Math.sin(Math.PI * Math.min(1, (t - tp) / (tc + 0.05 - tp))) : 0;
    sw += (2 * Math.PI * (160 + 900 * pull * pull)) / sr;
    const u = t - tc - 0.35;
    if (u > 0) k += (2 * Math.PI * (45 + 90 * Math.exp(-u * 16))) / sr;
    const body = t < tc + 0.35 ? 1 : Math.exp(-(t - tc - 0.35) * 9);
    d[i] = Math.tanh((pad * 0.16 + (lp - lp2) * (0.5 + 0.9 * pull) + Math.sin(sw) * 0.22 * on) * body + (u > 0 ? Math.sin(k) * Math.exp(-u * 9) * 0.9 : 0)) * Math.min(1, t / 0.04) * Math.min(1, (dur - t) / 0.08) * 0.75;
  }
  return buf;
}
