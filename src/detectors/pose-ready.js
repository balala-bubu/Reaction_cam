// 觸發器（輔助）：永遠是 1 分，只是讓這個反應的偵測結果裡有身體姿勢模型（frame.pose）。
// 用法：trigger.all 裡加 { detector: 'poseReady' }，主要的手部觸發器就能讀 frame.pose 當備援（例如十字印）。
export default {
  name: 'poseReady',
  needs: 'pose',
  description: '輔助用：永遠 1 分，讓同一個反應的手部觸發器可以讀身體姿勢模型',
  create() { return { update() { return { score: 1, info: {} }; } }; },
};
