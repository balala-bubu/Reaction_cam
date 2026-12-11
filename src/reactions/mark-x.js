// 反應：雙手前臂在胸前交叉（比叉叉）→ 畫面中間兩筆畫出螢光紅 X，噴螢光粒子，四邊亮起紅色光暈，「嗶嗶」
export default {
  id: 'mark-x',
  asset: '比X', // 素材資料夾：比X.mp3（可不放，會用內建「嗶嗶」）
  name: '雙手在胸前交叉 → 螢光 X',
  teach: false,
  priority: 3, // 比「雙手交疊」優先
  trigger: { detector: 'armsCross', holdMs: 250, cooldownMs: 1500 },
  effect: {
    type: 'neonMark',
    params: { mark: 'X', durationMs: 2000, size: 0.62 },
    sound: 'sound',
    fallbackSound: 'neonBuzz',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易觸發）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.6 },
    { key: 'sound', label: '音效（可不上傳，會用內建的「嗶嗶」）', type: 'audio', default: null },
  ],
};
