// 反應：蜘蛛人手勢（食指＋小指伸直、中間兩指彎）揮一下 → 往揮的方向射出蜘蛛絲，落點張開蜘蛛網，停一下再淡掉
// 持續型效果（effects/spider-web.js）：第一發開始「蜘蛛模式」，手勢比著可以一直揮、一直射；手勢放下約 1 秒結束。
// 音效（0.9.4）：每一發射出去「咻」、黏上去「啪」，由效果透過 assets.sfx 自己播；引擎觸發時不另外播。
export default {
  id: 'spider-web',
  asset: '蜘蛛絲', // 素材資料夾：蜘蛛絲.mp3（射出去的聲音）、蜘蛛絲黏住.mp3（黏上去的聲音）
  name: '蜘蛛人手勢揮一下 → 射出蜘蛛絲',
  teach: false,
  priority: 1,
  trigger: {
    detector: 'spiderWeb',
    params: { swing: 1.3, gap: 350, push: 1.35 },
    holdMs: 0,
    cooldownMs: 300,
  },
  effect: {
    type: 'spiderWeb',
    // 不填 sound：音效由效果自己播（設定欄位 sound＝射出、soundStick＝黏住；沒上傳用內建 thwip／webStick）
    params: { shootMs: 160, stayMs: 2000, fadeMs: 1500, webSize: 0.13, graceMs: 1000,
      shootSound: 'sound', fallbackShoot: 'thwip', stickSound: 'soundStick', fallbackStick: 'webStick' },
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（0.5～1；太低的話只比手勢不揮也會開始）', type: 'range', min: 0.5, max: 1, step: 0.05, default: 0.6 },
    { key: 'sound', label: '射出去的音效（每一發都會播；可不上傳，會用內建的「咻」）', type: 'audio', default: null },
    { key: 'soundStick', label: '黏上去的音效（可不上傳，會用內建的「啪」）', type: 'audio', default: null, assetSuffix: '黏住' },
  ],
};
