# 共用 3D 追蹤

試鏡頁點右上角狀態 →「顯示 3D 定位」。紅、綠、藍分別代表局部 X、Y、Z 軸，白點為中心。這個開關只在本次試鏡生效，可能增加手部與身體模型的運算量。診斷圖層不送入 Meet。

## 新增特效

每次辨識由 Engine 更新一次 Tracking3D。判斷器讀 frame.anchors，特效讀 assets.anchors。不要改寫共用快照。每個定位點提供 position、quaternion、scale、matrix、source、stamp、seen、ageMs 和 opacity。位置單位為畫面高度，左上角為原點，X 向右、Y 向下、Z 遠離鏡頭。左右指使用者的解剖側，預覽鏡像只改顯示。

| 名稱 | 中心 | 比例尺 |
| --- | --- | --- |
| head | 臉部兩側中點 | 臉寬 |
| chest | 肩線中心下方 0.32 個肩寬 | 肩寬 |
| leftShoulder / rightShoulder | 肩關節 | 肩寬 |
| leftUpperArm / rightUpperArm | 肩肘中點 | 上臂長 |
| leftForearm / rightForearm | 肘腕中點 | 前臂長 |
| leftWrist / rightWrist | 手腕 | 前臂長 |
| leftPalm / rightPalm | 腕到中指根的中點 | 掌長 |
| left 或 right 加 ThumbTip、IndexTip、MiddleTip、RingTip、PinkyTip | 指尖 | 指尖到第二關節的距離 |

以 Three.js 正交相機為例，畫面高 1、寬 aspect、中心原點，相機朝 -Z。local 是校正模型原點、旋轉和單位的 Matrix4。

```js
import { attachmentMatrix } from '../lib/tracking-3d.js';

function attach(mesh, assets, aspect, local) {
  const anchor = assets.anchors?.chest;
  mesh.visible = !!anchor;
  if (!anchor) return;
  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(attachmentMatrix(anchor, aspect, 0, local));
  mesh.matrixWorldNeedsUpdate = true;
  // 如需淡出，另將材質原始透明度乘上 anchor.opacity。
}
```

## 限制與驗證

- 臉、身體、兩手各有自己的相對深度原點。不可直接比較不同來源的 Z 來判斷遮擋。骨段的軸向扭轉由畫面方向估算，非真實關節旋轉。
- 同一樣本不重複更新。漏偵測 100 毫秒後逐漸淡出，240 毫秒後在下一個辨識更新移除。解析度比例變化或長時間中斷會重置。
- 動作回放只儲存手與身體資料，沒有臉部座標。舊紀錄沒有身體時間戳時使用該格時間。載入 JSON 後重新計算定位點。
- npm test 執行回歸測試。npm run build 建置擴充，node scripts/build.mjs --web 建置網頁。
