// 反應：握拳往下快速甩一下 → 伸出金屬爪（一直留在手上，跟著拳頭轉）；再握拳甩一下 → 收回。
// 持續型效果（effects/claws.js）：伸出中＝charge；收回＝觸發器 info.push → fire。
// 音效：伸出 sound（內建 snikt）、收回 soundBack（內建 sniktBack）由引擎播；揮爪 soundSlash（內建 clawSlash）由效果自己播。
export default {
  id: 'claws',
  asset: '金屬爪', // 素材資料夾：金屬爪.mp3（伸出）、金屬爪收回.mp3、金屬爪揮動.mp3
  name: '握拳往下甩 → 伸出金屬爪／再甩一次收回',
  teach: false,
  priority: 1,
  trigger: {
    detector: 'clawFlick',
    params: { swing: 0.9, gap: 700 },
    holdMs: 0,
    cooldownMs: 300,
  },
  effect: {
    type: 'claws',
    params: { clawLen: 1.45, outMs: 150, inMs: 200, slashSpeed: 1.4, markMs: 450, graceMs: 400, slashSound: 'soundSlash', fallbackSlash: 'clawSlash', stabSound: 'soundStab', fallbackStab: 'clawStab' },
    sound: 'sound',
    fallbackSound: 'snikt',
    soundFire: 'soundBack',
    fallbackSoundFire: 'sniktBack',
  },
  settings: [
    { key: 'swing', label: '往下甩多遠才算（幾個手掌長；越小越容易，面板會顯示「往下 x 掌」）', type: 'range', min: 0.4, max: 2, step: 0.1, default: 0.9 },
    { key: 'sound', label: '爪子伸出的音效（可不上傳，會用內建的「鏘」）', type: 'audio', default: null },
    { key: 'soundBack', label: '爪子收回的音效（可不上傳）', type: 'audio', default: null, assetSuffix: '收回' },
    { key: 'soundSlash', label: '揮爪的音效（每劃一刀響一次；可不上傳，會用內建的「咻鏘」）', type: 'audio', default: null, assetSuffix: '揮動' },
    { key: 'soundStab', label: '往鏡頭刺穿的音效（可不上傳，會用內建的「咚喀啦」）', type: 'audio', default: null, assetSuffix: '刺穿' },
  ],
};
