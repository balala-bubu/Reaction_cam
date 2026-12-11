// 反應：握拳朝鏡頭出拳＋嘴巴張大（尖叫）→ 嘲諷貓咪
export default {
  id: 'punch-scream',
  asset: '嘲諷貓咪', // 素材資料夾裡的檔名（例如 素材/嘲諷貓咪.jpg、素材/嘲諷貓咪.mp3）
  name: '出拳＋尖叫 → 嘲諷貓咪',
  trigger: { all: [{ detector: 'fistPunch' }, { detector: 'mouthOpen', params: { full: 0.3 } }], holdMs: 120, cooldownMs: 2500 },
  effect: {
    type: 'popupImage',
    params: { durationMs: 2200, shake: 1.4, cover: 'cover' },
    image: 'image',
    sound: 'sound',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易觸發）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.6 },
    { key: 'image', label: '彈出的圖片', type: 'image', default: null },
    { key: 'sound', label: '音效（可不上傳）', type: 'audio', default: null },
  ],
};
