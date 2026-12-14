// 反應：雙手比 YA 停 1 秒 → 放煙火（畫面變夜晚、一整場 5 秒的煙火秀、煙火的光照亮你）
export default {
  id: 'fireworks',
  asset: '放煙火', // 素材資料夾：放煙火.mp3（可不放，會用內建的煙火聲）
  name: '雙手比 YA 停 1 秒 → 放煙火',
  teach: false,
  priority: 3, // 比「雙手舉高」、十字印這些雙手手勢優先
  trigger: { detector: 'doubleV', holdMs: 1000, cooldownMs: 1500 },
  effect: {
    type: 'fireworks',
    params: { count: 18, night: 0.8, light: 1, res: 960 },
    sound: 'sound',
    fallbackSound: 'fireworks',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易觸發）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.6 },
    { key: 'sound', label: '音效（可不上傳，會用內建的煙火聲）', type: 'audio', default: null },
  ],
};
