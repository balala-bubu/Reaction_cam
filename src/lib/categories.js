// 反應的分類、圖示、類別總開關。試鏡頁和 Meet 控制台（page/dock.js）共用同一份，改這裡兩邊都會變。
import reactions from '../reactions/index.js';

export const CATS = [
  { id: 'meme', sub: '動作', name: '迷因', tab: '迷因', ids: ['rock-eyebrow', 'shocked-hands', 'monkey-point', 'ear-listen', 'shaka-cat', 'cinema-hands', 'laugh-up', 'me-shocked', 'punch-scream', 'hands-head-calm', 'hands-overlap'] },
  { id: 'fx', sub: '動作', name: '特效', tab: '動作特效', ids: ['kamehameha', 'death-ball', 'spirit-bomb', 'mjolnir', 'fireworks', 'gear-third', 'spider-web', 'finger-gun', 'claws', 'bubble', 'finger-frame', 'mark-o', 'mark-x'] },
  { id: 'person', sub: '人物', name: '特效', tab: '人物特效', ids: ['armor', 'snap-vanish', 'teleport-vanish', 'aurora-gate', 'head-bonk', 'shadow-clone'] },
  { id: 'custom', sub: '我的', name: '自訂', tab: '自訂', ids: [] },
  { id: 'board', sub: '按了就有', name: '效果器', tab: '效果器', ids: [] }, // 沒有手勢，內容在 src/board/
];
// 新增的內建反應沒寫進上面的話，放到「動作特效」
for (const r of reactions) if (!CATS.some((c) => c.ids.includes(r.id))) CATS[1].ids.push(r.id);

export const ICON = { armor: '🦾', 'rock-eyebrow': '🤨', 'shocked-hands': '😱', 'monkey-point': '🐒', 'ear-listen': '👂', 'shaka-cat': '🤙', 'cinema-hands': '🎬', 'laugh-up': '😂', 'me-shocked': '🫵', 'punch-scream': '🙀', 'hands-head-calm': '😌', 'hands-overlap': '🙌',
  kamehameha: '⚡', 'death-ball': '🔮', 'spirit-bomb': '🌟', mjolnir: '🔨', fireworks: '🎆', 'gear-third': '👊', 'spider-web': '🕸️', 'finger-gun': '💥', claws: '🗡️', bubble: '🫧', 'finger-frame': '🖼️', 'mark-o': '⭕', 'mark-x': '❌',
  'snap-vanish': '🫰', 'teleport-vanish': '✨', 'aurora-gate': '🌌', 'head-bonk': '🔨', 'shadow-clone': '👥' };

export const splitName = (r) => { const [a, b] = r.name.split('→').map((x) => x.trim()); return { action: a, result: b || '' }; };
export const catIds = (s, c) => (c.id === 'custom' ? (s.custom || []).map((x) => x.id) : c.ids);
export const catIsOff = (s, c) => !!s.catStash?.[c.id];

// 類別總開關（0.18.3）：關閉＝把這類每個反應的勾選存進 catStash[類別]、全部關掉；打開＝照存的還原。直接改傳進來的設定。
export function toggleCat(s, c) {
  const ids = catIds(s, c);
  s.catStash = { ...(s.catStash || {}) };
  const st = s.catStash[c.id];
  if (st) {
    for (const id of ids) if (id in st) s.reactions[id] = { ...s.reactions[id], enabled: st[id] };
    delete s.catStash[c.id];
  } else {
    const saved = {};
    for (const id of ids) { saved[id] = s.reactions[id]?.enabled !== false; s.reactions[id] = { ...s.reactions[id], enabled: false }; }
    s.catStash[c.id] = saved;
  }
}
