// 反應：一手比兩指、另一手畫圈 → 身後打開極光之門，把人吸進去；再做一次 → 從門裡出來
export default {
  id: 'aurora-gate',
  asset: '極光之門', // 素材資料夾：極光之門.mp3（傳走）、極光之門回來.mp3（回來）
  name: '一手比兩指＋另一手畫圈 → 極光之門把你傳走／再畫一次回來',
  teach: false,
  priority: 4, // 畫圈途中手會經過很多手勢（比讚、指向、YA），要壓過它們
  trigger: { detector: 'circleDraw', params: { turns: 1, restMs: 500 }, holdMs: 0, cooldownMs: 1000 },
  effect: {
    type: 'auroraGate',
    params: { openMs: 1000, pullMs: 1000, closeMs: 700 },
    sound: 'sound',
    soundBack: 'soundBack',
    fallbackSound: 'gateOpen',
    fallbackSoundBack: 'gateBack',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易觸發，0.3 大約畫半圈多就算）', type: 'range', min: 0.2, max: 1, step: 0.05, default: 0.6 },
    { key: 'sound', label: '傳走的音效（可不上傳，會用內建的）', type: 'audio', default: null },
    { key: 'soundBack', label: '回來的音效（可不上傳）', type: 'audio', default: null, assetSuffix: '回來' },
  ],
};
