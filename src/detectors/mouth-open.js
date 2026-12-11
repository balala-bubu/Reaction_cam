// 觸發器：嘴巴張開（用 MediaPipe 表情係數 jawOpen）
export default {
  name: 'mouthOpen',
  needs: 'face',
  description: '嘴巴張開（驚訝、尖叫）',
  params: { full: 'jawOpen 到多少算滿分，預設 0.35' },
  create({ full = 0.35 } = {}) {
    return {
      update(frame) {
        const b = frame.face?.blend;
        if (!b) return { score: 0, info: { text: '嘴 —' } };
        const v = (b.jawOpen || 0) / full;
        return { score: v, info: { text: `張嘴 ${v.toFixed(2)}` } };
      },
    };
  },
};
