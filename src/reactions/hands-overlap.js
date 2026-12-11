// 反應：雙手交疊、手背朝鏡頭 → 圖片慢慢飄起來、停在定點，播背景音樂（跟「抱頭閉嘴」同一個效果）
// 手部模型看上面那隻手是不是手背朝鏡頭；身體模型看兩個手腕有沒有靠在胸前（兩手疊著時手部模型常只抓到一隻）。
export default {
  id: 'hands-overlap',
  asset: '雙手交疊', // 素材/雙手交疊.jpg、素材/雙手交疊.mp3（背景音樂）
  name: '雙手交疊手背朝上 → 飄起來＋背景音樂',
  trigger: {
    all: [
      { detector: 'handsOverlapBack' },
      { detector: 'wristsTogether', params: { near: 0.7, far: 1.1 } }, // 0.10.5：使用者的交疊手腕是分開的（真人照片約 0.55～0.65 肩寬）,
    ],
    holdMs: 300, // 兩手剛碰在一起（龜派氣功發射、拍手）不要馬上觸發
    cooldownMs: 2500,
  },
  effect: {
    type: 'floatUp',
    params: { durationMs: 6000, matchSound: true, size: 0.55, fromY: 0.72, toY: 0.42, riseMs: 1800 },
    image: 'image',
    sound: 'sound',
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易觸發）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.6 },
    { key: 'needBack', label: '要手背朝鏡頭才算（手心朝鏡頭也會觸發、或手背一直不觸發時，先關掉這個）', type: 'toggle', default: true },
    { key: 'image', label: '飄起來的圖片', type: 'image', default: null },
    { key: 'sound', label: '背景音樂（可不上傳；圖片會停到音樂播完，最長 30 秒）', type: 'audio', default: null },
  ],
};
