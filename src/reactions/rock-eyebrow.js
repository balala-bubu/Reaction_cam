// 反應：挑一邊眉毛 → 巨石強森彈出蓋滿畫面 + 震動 + boom 音效
export default {
  id: 'rock-eyebrow',
  asset: '挑眉', // 素材資料夾裡的檔名（例如 素材/挑眉.jpg、素材/挑眉.mp3）
  name: '挑眉 → 巨石強森',
  trigger: {
    detector: 'oneBrowRaise',
    params: {},
    holdMs: 100,      // 要維持多久才算
    cooldownMs: 2500, // 觸發完之後多久內不再觸發（從效果結束算起）
  },
  effect: {
    type: 'popupImage',
    params: { durationMs: 2200, shake: 1, cover: 'cover' },
    image: 'image',       // 用下面 settings 裡 key=image 的素材
    sound: 'sound',       // 用下面 settings 裡 key=sound 的素材
    fallbackSound: 'boom' // 沒上傳音檔時用內建合成音
  },
  // 這些會自動出現在擴充設定彈窗裡
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易觸發）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.5 },
    { key: 'image', label: '彈出的圖片', type: 'image', default: null },
    { key: 'sound', label: '音效（mp3 / wav）', type: 'audio', default: null },
  ],
};
