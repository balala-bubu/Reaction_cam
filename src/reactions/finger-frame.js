// 反應：兩手拇指、食指尖互碰成小菱形 → 拉開 → 四個指尖圍成的框裡變成「異世界」（背景藍、人變紅），邊緣白線
// 持續型效果（effects/other-world.js）：手指維持形狀框就一直在、跟著手；任一手拇指捏食指、手放開甩掉就淡掉。
export default {
  id: 'finger-frame',
  asset: '異世界之框', // 目前沒有素材（不播音效、不用圖片）
  name: '拇指食指互碰後拉開 → 異世界之框',
  teach: false,
  priority: 2,
  trigger: {
    detector: 'fingerFrame',
    params: { touch: 0.4, lostMs: 600 },
    holdMs: 100,
    cooldownMs: 300,
  },
  effect: {
    type: 'otherWorld',
    params: { cancelMs: 1200, fadeMs: 280, graceMs: 300, lineWidth: 0.005 },
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越不容易斷掉）', type: 'range', min: 0.2, max: 1, step: 0.05, default: 0.5 },
  ],
};
