// 觸發器：笑（用表情係數 mouthSmileLeft / Right 的平均）
export default {
  name: 'smile',
  needs: 'face',
  description: '笑（嘴角上揚）',
  params: { full: '左右嘴角平均到多少算滿分，預設 0.5' },
  create({ full = 0.5 } = {}) {
    return {
      update(frame) {
        const b = frame.face?.blend;
        if (!b) return { score: 0, info: { text: '笑 —' } };
        const v = ((b.mouthSmileLeft || 0) + (b.mouthSmileRight || 0)) / 2 / full;
        return { score: v, info: { text: `笑 ${v.toFixed(2)}` } };
      },
    };
  },
};
