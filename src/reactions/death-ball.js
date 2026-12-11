// 反應：食指舉過頭 → 死亡球（弗力札的大招）。指尖上方的能量球越集越大，手一甩就往那個方向丟出去爆炸；往鏡頭推＝砸向螢幕。
// 手放下沒甩 → 縮小散掉。持續型效果（effects/death-ball.js），觸發器 detectors/death-ball.js。
export default {
  id: 'death-ball',
  asset: '死亡球', // 素材資料夾：死亡球.mp3（集氣）、死亡球丟出.mp3（丟出去）、死亡球爆炸.mp3（爆炸）
  name: '食指舉過頭 → 死亡球（越集越大，手一甩丟出去）',
  teach: false,
  priority: 3, // 手舉高時壓過「食指朝上＋笑 → 猴子」
  trigger: {
    detector: 'deathBall',
    params: { swing: 1.4, grow: 1.35, window: 800 },
    holdMs: 300,
    cooldownMs: 1500,
  },
  effect: {
    type: 'deathBall',
    params: { chargeMs: 7000, maxR: 0.42, flyMs: 600, boomMs: 2000, cancelMs: 500, graceMs: 700 },
    sound: 'sound',
    soundFire: 'soundFire',
    fallbackSound: 'charge',
    fallbackSoundFire: 'blast',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易開始集氣）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.55 },
    { key: 'sound', label: '集氣的音效（可不上傳，會用內建的嗡嗡聲）', type: 'audio', default: null },
    { key: 'soundFire', label: '丟出去的音效（可不上傳）', type: 'audio', default: null, assetName: '死亡球丟出' },
    { key: 'soundBoom', label: '爆炸的音效（可不上傳，會用內建的「轟」）', type: 'audio', default: null, assetName: '死亡球爆炸' },
  ],
};
