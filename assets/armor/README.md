# 全身裝甲素材

- [ArmorVisor-lite.glb](ArmorVisor-lite.glb) 是出貨用壓縮版（貼圖轉 WebP、去重、頂點量化，4 MB；建置時複製成 models/ArmorVisor.glb）。
- 出貨版的 LHand／RHand 另外帶手指骨架權重（取自 ironman_mua3.glb，`scripts/armor-hand-skin.mjs` 產生）；重做壓縮後要再跑一次。
- [ArmorVisor.glb](ArmorVisor.glb) 是壓縮前的來源檔，包含 21 個獨立剛性部件，面罩與頭盔分開。無骨架、無內建動畫。
- [ironman_mua3.glb](ironman_mua3.glb) 是原始全身模型，含 119 個骨架關節。骨架尚未綁到分件版。
- [試鏡輕量版](../../extension/models/armor-fit.glb) 仍用於上身試穿。這個資料夾不會自動打包進擴充功能或網站。

## 分件名稱

- 頭部與軀幹 — Helmet, Visor, Neck, Chest, Back, Abdomen, Pelvis
- 手臂 — LShoulder, LUpperArm, LForearm, LHand, RShoulder, RUpperArm, RForearm, RHand
- 腿部 — LThigh, LShin, LFoot, RThigh, RShin, RFoot

## 來源

[Ironman MUA3](https://sketchfab.com/3d-models/ironman-mua3-86ac883d926d402e8aeb926bcde7abd8) 和 [Ironman Visor Up MUA3](https://sketchfab.com/3d-models/ironman-visor-up-mua3-9a382cd3f3bd4b47959430c55f9154ca) 由 [20062020year](https://sketchfab.com/20062020year) 提供，原檔標記 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。分件版經拆件、移除骨架、合併面罩及調整初始位置。
