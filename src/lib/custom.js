// 自訂動作（0.12.0）：設定裡的 custom 清單 → 跟 reactions/*.js 一樣格式的反應物件。
// 設定結構：settings.custom = [{ id, name, tpl, mode, size, durationMs, side }]
//          settings.reactions[id] = { enabled, threshold, image, sound }（跟內建反應一樣，引擎、面板共用）
import { presetOf } from './preset-gestures.js';

export const CUSTOM_MODES = [
  { id: 'popup', label: '彈出圖片', hint: '像巨石強森：彈出蓋滿＋震動' },
  { id: 'full', label: '全螢幕', hint: '淡入蓋滿畫面，不震動' },
  { id: 'fly', label: '從旁邊飛進來', hint: '從左／右／下面滑進來停住' },
  { id: 'follow', label: '跟著手移動', hint: '圖片貼在手上跟著走' },
];

export const customSettingsFields = [
  { key: 'threshold', label: '靈敏度門檻（越低越容易觸發）', type: 'range', min: 0.2, max: 0.95, step: 0.05, default: 0.5 },
  { key: 'image', label: '圖片', type: 'image', default: null },
  { key: 'sound', label: '音效（mp3 / wav）', type: 'audio', default: null },
];

export function makeCustomReaction(c) {
  const all = [{ detector: 'customPose', params: { tpl: c.tpl } }];
  if (c.tpl?.uses?.includes('pose')) all.push({ detector: 'poseReady' });
  return {
    id: c.id, name: c.name || '自訂動作', asset: c.name, custom: true, teach: false, category: 'custom',
    trigger: { all, holdMs: presetOf(c.tpl)?.hold ?? 250, cooldownMs: 1500 },
    effect: { type: 'customShow', params: { mode: c.mode || 'popup', size: c.size ?? 0.6, durationMs: c.durationMs ?? 2200, side: c.side || 'right', label: c.name }, image: 'image', sound: 'sound', fallbackSound: { popup: 'boom', full: 'neonDing', fly: 'poof', follow: 'bubblePop' }[c.mode || 'popup'] },
    settings: customSettingsFields,
  };
}

export const newCustomId = () => 'custom-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
