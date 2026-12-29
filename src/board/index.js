// 效果器清單（0.25.0）：不用手勢、按了就有。新增一個＝這裡加一筆（音效寫在 sounds.js、特效 shots.js、濾鏡 filters.js）。
// 音效可以用素材資料夾的檔案換掉：檔名＝asset。needsFile＝沒有內建聲音，放了檔案按鈕才會出現。
import { shots } from './shots.js';
import { filters } from './filters.js';

export const SOUNDS = [
  { id: 'applause', icon: '👏', name: '掌聲', asset: '掌聲' },
  { id: 'laugh', icon: '😆', name: '罐頭笑聲', asset: '罐頭笑聲', needsFile: true },
  { id: 'rimshot', icon: '🥁', name: '咚咚鏘', asset: '咚咚鏘' },
  { id: 'drumroll', icon: '🪘', name: '鼓聲滾動', asset: '鼓聲滾動' },
  { id: 'fanfare', icon: '🎺', name: '登場', asset: '登場' },
  { id: 'right', icon: '✅', name: '答對', asset: '答對', builtin: 'neonDing' },
  { id: 'wrong', icon: '🚫', name: '答錯', asset: '答錯', builtin: 'neonBuzz' },
  { id: 'cricket', icon: '🦗', name: '冷場', asset: '冷場' },
  { id: 'airhorn', icon: '📢', name: '汽笛', asset: '汽笛' },
];
export const SHOTS = [
  { id: 'confetti', icon: '🎉', name: '撒彩帶', sound: 'poof' },
  { id: 'hearts', icon: '💗', name: '愛心雨' },
  { id: 'spotlight', icon: '🔦', name: '聚光燈' },
  { id: 'speedlines', icon: '❗', name: '集中線', sound: 'boom' },
  { id: 'snow', icon: '❄️', name: '下雪' },
  { id: 'quake', icon: '🫨', name: '地震', sound: 'boom' },
].map((x) => ({ ...x, ...shots[x.id] }));
export const FILTERS = [
  { id: 'film', icon: '🎞️', name: '復古底片' },
  { id: 'comic', icon: '🗯️', name: '黑白漫畫' },
  { id: 'neon', icon: '🌃', name: '霓虹' },
  { id: 'vhs', icon: '📼', name: 'VHS' },
  { id: 'pixel', icon: '👾', name: '像素' },
  { id: 'dream', icon: '🌸', name: '夢幻柔光' },
].map((x) => ({ ...x, draw: filters[x.id] }));
// 內建組合鍵（0.26.0）：parts 一起放，at＝晚幾毫秒。使用者自己組的存在 settings.combos，格式一樣。
export const COMBOS = [
  { id: 'award', icon: '🏆', name: '頒獎', parts: [{ ref: 's:applause' }, { ref: 'x:confetti' }] },
  { id: 'hero', icon: '🌟', name: '主角登場', parts: [{ ref: 's:fanfare' }, { ref: 'x:spotlight' }] },
  { id: 'reveal', icon: '🎁', name: '揭曉', parts: [{ ref: 's:drumroll' }, { ref: 'x:spotlight' }, { ref: 'x:confetti', at: 2680 }] }, // 鼓聲最後那一下在 2.68 秒
  { id: 'cold', icon: '🥶', name: '好冷', parts: [{ ref: 's:cricket' }, { ref: 'x:snow' }] },
  { id: 'shock', icon: '😱', name: '震驚', parts: [{ ref: 'x:speedlines' }, { ref: 'x:quake', at: 90 }] },
];
