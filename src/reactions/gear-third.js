// 反應：三檔——大拇指放進嘴巴吹氣（四指握拳）→ 臉頰鼓起來；吹夠久後拇指離開嘴巴 → 拳頭（和前臂）脹成巨大、跟著手移動。
// 變大後拳頭往鏡頭打 → 漫畫風「打到螢幕」爆炸（0.9.12）。時間到、手張開、手離開畫面 → 縮回。持續型效果（effects/gear-third.js，引擎的 continuous）。
export default {
  id: 'gear-third',
  asset: '三檔吹氣', // 素材資料夾：三檔吹氣.mp3（吹氣的聲音）、三檔.mp3（拳頭變大的聲音）
  name: '大拇指放嘴巴吹氣 → 三檔（拳頭變巨大）',
  teach: false,
  priority: 2,
  trigger: {
    detector: 'thumbBlow',
    params: { minBlow: 600, window: 1200 },
    holdMs: 200,
    cooldownMs: 1500,
  },
  effect: {
    type: 'gearThird',
    params: { blowMs: 4000, bigMs: 9000, scale: 4.5, punchGrow: 1.3, cancelMs: 400, graceMs: 700 },
    sound: 'sound',
    soundFire: 'soundFire',
    fallbackSound: 'blowUp',
    fallbackSoundFire: 'boing',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易開始吹氣）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.5 },
    { key: 'sound', label: '吹氣的音效（可不上傳，會用內建的「呼——」）', type: 'audio', default: null },
    { key: 'soundFire', label: '拳頭變大的音效（可不上傳，會用內建的「啵～」）', type: 'audio', default: null, assetName: '三檔' },
    { key: 'soundPunch', label: '巨大拳頭往鏡頭打、打到螢幕的音效（可不上傳，會用內建的「咚」）', type: 'audio', default: null, assetName: '三檔出拳' },
  ],
};
