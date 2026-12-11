// 反應：雙手抱頭（手在頭後面）＋嘴巴閉著 → 圖片慢慢飄起來、停在定點，播背景音樂
// 抱頭用身體姿勢模型（手肘張開抬高、手腕在頭旁邊）；嘴巴閉著。張嘴的抱頭是「驚嚇」。
export default {
  id: 'hands-head-calm',
  asset: '抱頭閉嘴', // 素材/抱頭閉嘴.jpg、素材/抱頭閉嘴.mp3（背景音樂）
  name: '抱頭閉嘴 → whistle baby',
  priority: -2, // 籠統（閉嘴＝平常狀態）：手在頭附近時讓瞬間移動等更明確的手勢先
  trigger: {
    all: [
      // 0.9.11：改用身體姿勢看手肘（手藏在頭後面時手部模型看不到手；舊的「手在頭附近」舉手、雙手比槍都會誤觸）
      { detector: 'handsBehindHead', params: { near: 0.7 } },
      { detector: 'handsNotInFront' }, // 手在臉前面或下巴以下（比槍、比手勢）就不算
      { detector: 'mouthClosed', params: { closed: 0.08, open: 0.22 } },
    ],
    holdMs: 400, // 閉嘴是平常的狀態，抱頭要維持久一點才算，避免順手摸頭就觸發
    cooldownMs: 2500,
  },
  effect: {
    type: 'floatUp',
    params: { durationMs: 6000, matchSound: true, size: 0.55, fromY: 0.72, toY: 0.42, riseMs: 1800 },
    image: 'image',
    sound: 'sound', // 背景音樂（沒上傳就不出聲）；圖片停留到音樂播完（最長 30 秒），圖片消失時音樂一起停
  },
  settings: [
    { key: 'threshold', label: '靈敏度門檻（越低越容易觸發）', type: 'range', min: 0.1, max: 1.5, step: 0.05, default: 0.6 },
    { key: 'image', label: '飄起來的圖片', type: 'image', default: null },
    { key: 'sound', label: '背景音樂（可不上傳；圖片會停到音樂播完，最長 30 秒）', type: 'audio', default: null },
  ],
};
