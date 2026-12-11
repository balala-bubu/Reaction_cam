// 反應：食指指著自己（臉或胸口）＋嘴巴張開 →「我？」
export default {
  id: 'me-shocked',
  asset: '指自己', // 素材資料夾裡的檔名（例如 素材/指自己.jpg、素材/指自己.mp3）
  name: '指自己＋張嘴 → 我？',
  trigger: { all: [{ detector: 'pointAtSelf' }, { detector: 'mouthOpen', params: { full: 0.25 } }], holdMs: 150, cooldownMs: 2500 },
  effect: {
    type: 'popupImage',
    params: { durationMs: 2200, shake: 0.8, cover: 'cover' },
    image: 'image',
    sound: 'sound',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易觸發）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.6 },
    { key: 'image', label: '彈出的圖片', type: 'image', default: null },
    { key: 'sound', label: '音效（可不上傳）', type: 'audio', default: null },
  ],
};
