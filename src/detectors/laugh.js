// 觸發器：大笑（嘴巴張開＋嘴角上揚，兩個都要有）
export default {
  name: 'laugh',
  needs: 'face',
  description: '大笑：嘴巴張開而且嘴角上揚',
  params: { openFull: 'jawOpen 滿分，預設 0.3', smileFull: '嘴角平均滿分，預設 0.35' },
  create({ openFull = 0.3, smileFull = 0.35 } = {}) {
    return {
      update(frame) {
        const b = frame.face?.blend;
        if (!b) return { score: 0, info: { text: '笑 —' } };
        const o = (b.jawOpen || 0) / openFull;
        const s = ((b.mouthSmileLeft || 0) + (b.mouthSmileRight || 0)) / 2 / smileFull;
        return { score: Math.min(o, s), info: { text: `大笑 張嘴${o.toFixed(2)}／嘴角${s.toFixed(2)}` } };
      },
    };
  },
};
