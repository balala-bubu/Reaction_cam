// 反應：正面張開手掌停 2 秒 → 雷神之鎚從畫面外飛過來、握到手上；握著時用力往下揮 → 雷擊；
// 舉過頭停 2 秒 → 集雷，再往下揮 → 大雷擊；頭頂畫圈 → 甩鎚，甩著張手 → 飛向鏡頭砸一下再飛回來；握拳後張開手（或手離開畫面）→ 鎚子掉下去。
// 持續型效果（effects/mjolnir.js，3D 模型），觸發器 detectors/summon-hammer.js（2 秒的等待在觸發器裡算）。
export default {
  id: 'mjolnir',
  asset: '雷神之鎚', // 素材資料夾：雷神之鎚.mp3（飛過來、甩鎚）、雷神之鎚握住.mp3、雷神之鎚雷擊.mp3、雷神之鎚集雷.mp3、雷神之鎚丟出.mp3
  name: '正面張開手掌停 2 秒 → 雷神之鎚飛過來（往下揮＝雷擊、舉高集雷、頭頂畫圈甩鎚）',
  teach: false,
  priority: 2,
  trigger: {
    detector: 'summonHammer',
    params: { hold: 2000, swing: 0.9, gap: 900, chargeHold: 1200 },
    holdMs: 0,
    cooldownMs: 1200,
  },
  effect: {
    type: 'mjolnir',
    params: { size: 3.8, maxLen: 0.85, flyMs: 700, strikeMs: 1500, dropMs: 1000, graceMs: 700 },
    sound: 'sound',
    fallbackSound: 'hammerWhoosh',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（等滿 2 秒才會到 1，一般不用調）', type: 'range', min: 0.6, max: 1, step: 0.05, default: 0.9 },
    { key: 'hold', label: '手掌要張開停多久才召喚（毫秒）', type: 'range', min: 800, max: 4000, step: 100, default: 2000 },
    { key: 'swing', label: '雷擊：往下揮多遠才算（幾個手掌長；越小越容易）', type: 'range', min: 0.5, max: 2.5, step: 0.1, default: 0.9 },
    { key: 'sound', label: '鎚子飛過來的音效（可不上傳，會用內建的風切聲）', type: 'audio', default: null },
    { key: 'soundCatch', label: '握住鎚子的音效（可不上傳，會用內建的「咚＋電流」）', type: 'audio', default: null, assetName: '雷神之鎚握住' },
    { key: 'soundStrike', label: '雷擊的音效（可不上傳，會用內建的雷聲）', type: 'audio', default: null, assetName: '雷神之鎚雷擊' },
    { key: 'soundCharge', label: '舉高集雷的音效（可不上傳，會用內建的電流聲）', type: 'audio', default: null, assetName: '雷神之鎚集雷' },
    { key: 'soundThrow', label: '丟出去砸到鏡頭的音效（可不上傳，會用內建的雷聲）', type: 'audio', default: null, assetName: '雷神之鎚丟出' },
  ],
};
