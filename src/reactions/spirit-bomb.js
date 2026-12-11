// 反應：雙手高舉過頭 → 元氣彈。頭上的能量球越集越大，四面八方（尤其從下面）飛來發亮的晶點被吸進去；
// 兩手一起往下揮＝砸向螢幕（只有往下揮才丟）。手放下沒揮 → 縮小散掉。持續型效果（effects/spirit-bomb.js），觸發器 detectors/spirit-bomb.js。
export default {
  id: 'spirit-bomb',
  asset: '元氣彈', // 素材資料夾：元氣彈.mp3（集氣）、元氣彈丟出.mp3（丟出去）、元氣彈爆炸.mp3（爆炸）
  name: '雙手高舉過頭 → 元氣彈（越集越大，往下揮丟出去）',
  teach: false,
  priority: 3, // 壓過「雙手舉高 → Absolute Cinema」（手要高過頭頂才會成立，手在頭兩側不會）
  trigger: {
    // poseReady：手超出畫面上緣抓不到時，用身體姿勢模型當備援
    all: [{ detector: 'spiritBomb', params: { swing: 1.5, window: 900 } }, { detector: 'poseReady' }],
    holdMs: 500, // 0.14.1：使用者覺得太容易觸發 → 稍微加長
    cooldownMs: 1500,
  },
  effect: {
    type: 'spiritBomb',
    params: { chargeMs: 8000, maxR: 0.85, flyMs: 700, boomMs: 2200, cancelMs: 600, graceMs: 800 },
    sound: 'sound',
    soundFire: 'soundFire',
    fallbackSound: 'charge',
    fallbackSoundFire: 'blast',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易開始集氣）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.65 },
    { key: 'sound', label: '集氣的音效（可不上傳，會用內建的嗡嗡聲）', type: 'audio', default: null },
    { key: 'soundFire', label: '丟出去的音效（可不上傳）', type: 'audio', default: null, assetName: '元氣彈丟出' },
    { key: 'soundBoom', label: '爆炸的音效（可不上傳，會用內建的「轟」）', type: 'audio', default: null, assetName: '元氣彈爆炸' },
  ],
};
