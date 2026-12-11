// 反應：彈響指 → 化成灰消失；再彈一次 → 從灰聚回來
// 消失期間一直隱形（房間其他地方還是即時畫面），其他反應暫停。
export default {
  id: 'snap-vanish',
  asset: '響指', // 素材資料夾：響指.mp3（消失的聲音）、響指回來.mp3（回來的聲音）
  name: '彈響指 → 化成灰消失／再彈回來',
  teach: false,  // 一次性的動作，不適用「教它認我的動作」
  trigger: {
    detector: 'snap',
    params: {},
    holdMs: 0,
    cooldownMs: 1500,
  },
  effect: {
    type: 'dust',
    params: { spreadMs: 2000, backMs: 1600, wind: 1 },
    sound: 'sound',
    soundBack: 'soundBack',
    fallbackSound: 'dust',
    fallbackSoundBack: 'dustBack',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易觸發）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.6 },
    { key: 'needSound', label: '要聽到「啪」的響指聲才算（建議開著；Meet 麥克風靜音時請關掉，改成只看手：捏住中指再彈開）', type: 'toggle', default: true },
    { key: 'sound', label: '消失的音效（可不上傳，會用內建沙沙聲）', type: 'audio', default: null },
    { key: 'soundBack', label: '回來的音效（可不上傳）', type: 'audio', default: null, assetSuffix: '回來' },
  ],
};
