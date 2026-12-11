// 反應：龜派氣功——一手在上、一手在下捧著球 → 集氣（藍色能量球越來越大）；兩手腕靠攏掌心相對往前推 → 發射，在畫面中央爆炸
// 手打開放掉、沒有推 → 能量球縮小取消。持續型效果（effects/kamehameha.js，引擎的 continuous）。
export default {
  id: 'kamehameha',
  asset: '集氣', // 素材資料夾：集氣.mp3（集氣的聲音）、發射.mp3（發射的聲音）
  name: '雙手上下捧球集氣 → 龜派氣功（手腕靠攏往前推發射）',
  teach: false,
  priority: 2, // 比「抱頭張嘴」優先（捧球時上面那隻手常在頭附近）
  trigger: {
    detector: 'kamehameha',
    params: { window: 1500 },
    holdMs: 250,
    cooldownMs: 1500,
  },
  effect: {
    type: 'kamehameha',
    params: { chargeMs: 3000, fireMs: 2200, cancelMs: 500, graceMs: 700 },
    sound: 'sound',
    soundFire: 'soundFire',
    fallbackSound: 'charge',
    fallbackSoundFire: 'blast',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易開始集氣）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.5 },
    { key: 'sound', label: '集氣的音效（可不上傳，會用內建的嗡嗡聲）', type: 'audio', default: null },
    { key: 'soundFire', label: '發射的音效（可不上傳，會用內建的「轟」）', type: 'audio', default: null, assetName: '發射' },
  ],
};
