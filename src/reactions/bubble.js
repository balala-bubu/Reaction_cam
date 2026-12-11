// 反應：吹泡泡——比 OK，圈圈裡出現泡泡膜；嘴巴靠近圈圈鼓嘴吹氣 → 泡泡越吹越大；
// 嘴巴離開圈圈、或圈圈合起來 → 泡泡飄走；手指戳到泡泡 → 破掉＋「啵」。持續型、可疊加（effects/bubble.js）。
export default {
  id: 'bubble',
  asset: '吹泡泡', // 素材資料夾：吹泡泡.mp3（泡泡破掉的聲音）
  name: '比 OK 吹氣 → 吹泡泡（戳到會破）',
  teach: false,
  priority: 3, // 比 OK 放在嘴邊時會被「手放耳朵旁」搶走（使用者照片 0.85）
  trigger: {
    detector: 'okBubble',
    params: { growMs: 3000, lifeMs: 9000, minBlow: 250 },
    holdMs: 150,
    cooldownMs: 300,
  },
  effect: {
    type: 'bubble',
    // 不填 sound：破掉的聲音由效果自己播（設定欄位 sound；沒上傳用內建 bubblePop）
    params: { minR: 0.05, maxR: 0.17, lifeMs: 9000, rise: 0.06, graceMs: 800 },
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易出現泡泡膜）', type: 'range', min: 0.3, max: 1, step: 0.05, default: 0.6 },
    { key: 'sound', label: '泡泡破掉的音效（可不上傳，會用內建的「啵」）', type: 'audio', default: null },
  ],
};
