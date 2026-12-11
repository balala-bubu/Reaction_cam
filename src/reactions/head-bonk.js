// 反應：手大力往下敲自己的頭 → 頭被壓扁（頭頂冒腫包、星星繞圈），過一下像彈簧一樣彈回來
// 持續型效果（effects/head-squash.js）：觸發器 headBonk 敲到後分數維持 latch 毫秒，這段時間就是整個動畫。
// 音效：敲到 sound（內建「咚」）由引擎播；彈回來 soundBack（內建 boing）由效果自己播。
export default {
  id: 'head-bonk',
  asset: '敲頭', // 素材資料夾：敲頭.mp3（敲到）、敲頭彈回.mp3（彈回來）
  name: '大力敲自己的頭 → 頭被壓扁',
  teach: false,
  priority: 2,
  trigger: {
    detector: 'headBonk',
    params: { drop: 0.35, latch: 2500 },
    holdMs: 0,
    cooldownMs: 600,
  },
  effect: {
    type: 'headSquash',
    params: { squash: 0.52, squashMs: 1500, bump: 1, cancelMs: 250, graceMs: 0 },
    sound: 'sound',
    fallbackSound: 'bonk',
  },
  settings: [
    { key: 'drop', label: '要敲多大力（手 0.35 秒內往下幾個臉長；越小越容易，面板會顯示「往下 x 臉」）', type: 'range', min: 0.2, max: 1, step: 0.05, default: 0.35 },
    { key: 'sound', label: '敲到的音效（可不上傳，會用內建的「咚」）', type: 'audio', default: null },
    { key: 'soundBack', label: '彈回來的音效（可不上傳，會用內建的「啵～」）', type: 'audio', default: null, assetSuffix: '彈回' },
  ],
};
