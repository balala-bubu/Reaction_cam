// 反應：手槍手勢（食指／拇指伸直、其他三指彎）往上一翹 → 開槍：槍口火光＋火花＋白煙，槍口前方留下彈孔
// 持續型效果（effects/finger-gun.js）：第一槍開始「手槍模式」，手勢比著可以一直翹、一直開；手勢放下約 1 秒結束。
// 音效：每一槍「砰」，由效果透過 assets.sfx 自己播；引擎觸發時不另外播。
export default {
  id: 'finger-gun',
  asset: '開槍', // 素材資料夾：開槍.mp3
  name: '手槍手勢往上翹 → 開槍（火花＋彈孔）',
  teach: false,
  priority: 1,
  trigger: {
    detector: 'fingerGun',
    params: { flick: 12, gap: 150 },
    holdMs: 0,
    cooldownMs: 250,
  },
  effect: {
    type: 'fingerGun',
    // 不填 sound：音效由效果自己播（設定欄位 sound；沒上傳用內建 gunshot）
    params: { stayMs: 3000, fadeMs: 1000, holeSize: 0.09, graceMs: 1000, shotSound: 'sound', fallbackShot: 'gunshot' },
  },
  settings: [
    { key: 'prepareMs', label: '手形要先穩定多久（毫秒）', type: 'range', min: 80, max: 500, step: 20, default: 140 },
    { key: 'threshold', label: 'L 形手勢最低分數（越高越嚴格）', type: 'range', min: 0.5, max: 1, step: 0.05, default: 0.6 },
    { key: 'flick', label: '往上翹幾度才算開槍（越小越容易；面板會顯示目前的仰角）', type: 'range', min: 5, max: 30, step: 1, default: 12 },
    { key: 'sound', label: '開槍的音效（每一槍都會播；可不上傳，會用內建的「砰」）', type: 'audio', default: null },
  ],
};

