// 反應：兩指點額頭 → 瞬間移動消失（七龍珠）；再點一次 → 閃回來
// 消失期間一直隱形，其他反應暫停（跟響指消失一樣）。
export default {
  id: 'teleport-vanish',
  asset: '瞬間移動', // 素材資料夾：瞬間移動.mp3（消失的聲音）、瞬間移動回來.mp3（回來的聲音）
  name: '兩指點額頭 → 瞬間移動消失／再點一次回來',
  teach: false,
  trigger: {
    detector: 'twoFingersForehead',
    params: { latch: 1200 },
    holdMs: 100,
    cooldownMs: 1000,
  },
  effect: {
    type: 'teleport',
    params: { outMs: 700, inMs: 600 },
    sound: 'sound',
    soundBack: 'soundBack',
    fallbackSound: 'teleport',
    fallbackSoundBack: 'teleportBack',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易觸發）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.5 },
    { key: 'sound', label: '消失的音效（可不上傳，會用內建的「咻」）', type: 'audio', default: null },
    { key: 'soundBack', label: '回來的音效（可不上傳）', type: 'audio', default: null, assetSuffix: '回來' },
  ],
};
