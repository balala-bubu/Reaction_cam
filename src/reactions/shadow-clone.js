// 反應：結十字印 → 影分身（兩旁冒出跟著你動的分身，煙帶纏著分身捲起來）；再結一次印 → 分身冒煙消失
// 切換型效果（effects/shadow-clone.js），跟響指消失一樣：分身在畫面上時，其他反應暫停。
export default {
  id: 'shadow-clone',
  asset: '影分身', // 素材資料夾：影分身.mp3（出現）、影分身解除.mp3（消失）
  name: '兩手食指交叉成十字 → 影分身／再結一次收回',
  teach: false,
  priority: 2,
  trigger: {
    // poseReady 只是讓十字印讀得到身體模型（兩手疊著時手部模型常只抓到一隻，用身體當備援）
    all: [{ detector: 'crossSign', params: { latch: 1200 } }, { detector: 'poseReady' }],
    holdMs: 200,
    cooldownMs: 800,
  },
  effect: {
    type: 'shadowClone',
    params: { count: 2, spread: 0.9, lag: 100, outMs: 700, inMs: 700 },
    sound: 'sound',
    soundBack: 'soundBack',
    fallbackSound: 'poof',
    fallbackSoundBack: 'poof',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易觸發）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.55 },
    { key: 'sound', label: '分身出現的音效（可不上傳，會用內建的「砰」）', type: 'audio', default: null },
    { key: 'soundBack', label: '分身消失的音效（可不上傳）', type: 'audio', default: null, assetSuffix: '解除' },
  ],
};
