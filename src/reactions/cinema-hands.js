// 反應：雙手舉高 → Absolute Cinema
export default {
  id: 'cinema-hands',
  asset: '雙手舉高', // 素材資料夾裡的檔名（例如 素材/雙手舉高.jpg、素材/雙手舉高.mp3）
  name: '雙手舉高 → Absolute Cinema',
  trigger: { detector: 'handsUp', params: { minHands: 2 }, holdMs: 200, cooldownMs: 2500 },
  effect: {
    type: 'popupImage',
    params: { durationMs: 2200, shake: 0.4, cover: 'cover' },
    image: 'image',
    sound: 'sound',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易觸發）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.6 },
    { key: 'image', label: '彈出的圖片', type: 'image', default: null },
    { key: 'sound', label: '音效（可不上傳）', type: 'audio', default: null },
  ],
};
