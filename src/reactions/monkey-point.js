// 反應：食指朝上＋笑 → 猴子「我有個想法」
export default {
  id: 'monkey-point',
  asset: '食指朝上', // 素材資料夾裡的檔名（例如 素材/食指朝上.jpg、素材/食指朝上.mp3）
  name: '食指朝上＋笑 → 猴子',
  trigger: {
    all: [
      { detector: 'pointingUp' },
      { detector: 'smile', params: { full: 0.5 } },
    ],
    holdMs: 120,
    cooldownMs: 2500,
  },
  effect: {
    type: 'popupImage',
    params: { durationMs: 2200, shake: 0.6, cover: 'cover' },
    image: 'image',
    sound: 'sound',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易觸發）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.6 },
    { key: 'image', label: '彈出的圖片', type: 'image', default: null },
    { key: 'sound', label: '音效（可不上傳）', type: 'audio', default: null },
  ],
};
