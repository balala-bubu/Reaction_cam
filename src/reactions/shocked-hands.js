// 反應：雙手抱頭＋嘴巴張開 → 驚嚇梗圖
export default {
  id: 'shocked-hands',
  asset: '抱頭張嘴', // 素材資料夾裡的檔名（例如 素材/抱頭張嘴.jpg、素材/抱頭張嘴.mp3）
  name: '抱頭張嘴 → 驚嚇',
  trigger: {
    all: [
      { detector: 'handsOnHead', params: { minHands: 2, oneHand: 0.75 } },
      { detector: 'mouthOpen', params: { full: 0.5 } }, // 嘴巴要張大（jawOpen 0.3 以上才到門檻 0.6），避免講話時誤觸
    ],
    holdMs: 120,
    cooldownMs: 2500,
  },
  effect: {
    type: 'popupImage',
    params: { durationMs: 2200, shake: 1, cover: 'cover' },
    image: 'image',
    sound: 'sound', // 沒上傳就不出聲
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易觸發）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.6 },
    { key: 'image', label: '彈出的圖片', type: 'image', default: null },
    { key: 'sound', label: '音效（可不上傳）', type: 'audio', default: null },
  ],
};
