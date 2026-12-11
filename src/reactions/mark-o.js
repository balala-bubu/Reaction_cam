// 反應：雙手在頭上圍成大圈（比 O）→ 畫面中間一筆畫出螢光綠 O，噴螢光粒子，四邊亮起綠色光暈，「叮咚」
export default {
  id: 'mark-o',
  asset: '比O', // 素材資料夾：比O.mp3（可不放，會用內建「叮咚」）
  name: '雙手在頭上比大圈 → 螢光 O',
  teach: false,
  priority: 3, // 比「雙手舉高 Absolute Cinema」、「抱頭」優先
  trigger: { detector: 'armsCircle', holdMs: 250, cooldownMs: 1500 },
  effect: {
    type: 'neonMark',
    params: { mark: 'O', durationMs: 2000, size: 0.62 },
    sound: 'sound',
    fallbackSound: 'neonDing',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易觸發）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.6 },
    { key: 'sound', label: '音效（可不上傳，會用內建的「叮咚」）', type: 'audio', default: null },
  ],
};
