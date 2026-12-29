// 觸發器：自訂動作（0.12.0）。params.tpl＝錄製時做好的模板（src/lib/pose-features.js）。
// 分數＝每一組特徵（手／臉／身體）都跟模板夠像，取最低。
import { matchPreset } from '../lib/preset-gestures.js';
import { extract, match } from '../lib/pose-features.js';

const cache = new WeakMap(); // 同一格偵測結果只算一次特徵（好幾個自訂動作共用）
export const featuresOf = (frame) => { let f = cache.get(frame); if (!f) { f = extract(frame); cache.set(frame, f); } return f; };

export default {
  name: 'customPose',
  needs: 'hands',
  description: '自訂動作：跟錄好的姿勢模板比對（手形＋手的位置、表情、身體）',
  params: { tpl: '錄製時產生的模板' },
  create({ tpl } = {}) {
    return {
      update(frame) {
        if (!tpl) return { score: 0, info: { text: '自訂 —（還沒錄）' } };
        const r = tpl.preset ? matchPreset(tpl.preset, featuresOf(frame)) : match(tpl, featuresOf(frame));
        return { score: r.score, info: { text: `自訂 ${r.score.toFixed(2)}（${r.text}）` } };
      },
    };
  },
};
