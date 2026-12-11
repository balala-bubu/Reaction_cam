// 圖片要畫在畫面的哪裡、多大。效果和設定頁的「顯示範圍」預覽共用同一個算法，所見即所得。
// view = { fit: 'cover' 蓋滿 | 'contain' 完整顯示, zoom: 放大倍數, x, y: 圖片上哪一點對準畫面中心（0~1） }
export const DEFAULT_VIEW = { fit: 'cover', zoom: 1, x: 0.5, y: 0.5 };

// 回傳以畫面中心為原點的位置與大小
export function layoutImage(w, h, img, view = {}) {
  const v = { ...DEFAULT_VIEW, ...view };
  const k0 = v.fit === 'contain' ? Math.min(w / img.width, h / img.height) : Math.max(w / img.width, h / img.height);
  const k = k0 * v.zoom;
  const iw = img.width * k, ih = img.height * k;
  return { x: -v.x * iw, y: -v.y * ih, w: iw, h: ih };
}
