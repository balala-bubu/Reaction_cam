# Reaction Cam（給 Claude 的專案說明）

Chrome 擴充（MV3），在 Google Meet 裡依表情/手勢觸發畫面特效與音效。Mac、Windows 都用同一份。
**擴充是主要產品**；另有試玩網站版（GitHub Pages），跟擴充同一份程式碼，見下面「GitHub 與網站版」。

## GitHub 與網站版（0.12.1）
- repo：balala-bubu/Reaction_cam（公開）。推到 main → GitHub Actions（`.github/workflows/build.yml`）自動：跑 test/*.test.mjs → 建置 → 擴充 zip 放到 Releases（tag = v＋manifest 版本，同版本會覆蓋檔案）→ 網站部署到 Pages。**Claude 不用自己打包、傳 zip、發布網站**，推上去就好。
- 擴充 zip 下載：https://github.com/balala-bubu/Reaction_cam/releases/latest/download/reaction-cam-extension.zip
- 網站版：`node scripts/build.mjs --web` → dist-web/（試鏡頁當首頁 index.html、設定頁 options.html、偵測器）。`src/web/chrome-shim.js` 是假的 chrome.* API（storage 存 IndexedDB），**其他程式不用為網站版改**。唯一的分支是建置旗標 `__WEB__`（目前只在 detector-client 的來源檢查用到）。
- **網站版不另外測試**（使用者決定）：只靠 Actions 確認建得起來。使用者回報網站版有問題才修。
- 0.12.2：試鏡頁手機排版（preview.css 最下面 `@media (max-width:720px)`）＋畫面全螢幕按鈕 `#fs`（按 F；iPhone 不支援元素全螢幕 → `.stage.fs` 用 CSS 蓋滿）。
- 0.12.4：試鏡頁狀態膠囊選單加「📷 拍背景」（`shootPlate()`，倒數顯示在 #cue），試鏡頁沒有 Meet 除錯面板。選單只更新數值、按鈕只建一次（以前每 0.2 秒整個重畫，手機點不到）。手機要在點擊當下啟動音效：`unlockAudio()`（開攝影機那一下＋之後每次點畫面），iPhone 靜音模式下網頁音效本來就沒聲音。
- 0.16.1：網站版被 GitHub Pages 擋「Rate limit exceeded」→ 原因是 bundled.js 每次載入把每個反應×每種副檔名（含大寫）都試一次，上千個 404。build --web 產生 `素材/清單.json`，網站版（`__WEB__`）只抓清單上有的檔案；擴充版照舊逐一試（本機檔案沒限制，使用者可直接丟檔案）。**新增素材相關請求時別再讓網站版大量試檔名。**
- 本機打包：`python3 scripts/package.py` → out/reaction-cam-extension.zip（Python zipfile，中文檔名不亂碼）。
接新需求時：先讀本檔案 + `CATALOG.md`（能力目錄），**不要**通讀整個 src。

## 架構（每一幀）
採集 → 感知 → 判定 → 渲染 → 輸出
- `src/page/main.js`（Meet 網頁 MAIN world，document_start）：換掉 `getUserMedia`。
- `src/page/video-pipeline.js`：MediaStreamTrackProcessor/Generator 包視訊軌；沒特效時原幀直送。
- `src/page/audio-mixer.js`：每條麥克風各自一個 MediaStreamDestination，音效混進去送給會議，並在本機小聲播放。
- `src/detector/detector.js`：跑在擴充自己的 iframe（`detector.html`），避開 Meet 的 CSP；MediaPipe FaceLandmarker（關鍵點 478 + 表情係數 52）。頁面用 MessageChannel 送 384px 寬 ImageBitmap，最多 15 次/秒。
- `src/page/engine.js`：分數 ≥ 門檻並維持 holdMs → 觸發；冷卻從效果結束起算；`teach()` 做「教它認我的動作」。
- `src/page/debug-panel.js`：Meet 右上角面板（Alt+Shift+R），只有本人看得到。
- `src/bridge/bridge.js`：隔離世界內容指令碼，插入偵測 iframe、轉送 chrome.storage 設定。
- `src/preview/preview.js` + `extension/preview.html`：試鏡頁，同一份 bridge + page 程式碼跑在擴充頁面裡，不用進 Meet。
- `src/popup/popup.js`：設定彈窗/分頁，**依 reactions/*.js 的 settings 欄位自動生成**。

## 三個可擴充的庫（新增功能 = 只動這裡）
- `src/reactions/*.js`：一個反應一個檔案（trigger + effect + settings），登記在 `reactions/index.js`。
- `src/detectors/*.js`：觸發器，`create(params) → { update(frame) → {score, info}, reset() }`；`frame.face = {pts: Float32Array(x,y,z…), blend: {名稱: 分數}, aspect}`。登記在 `detectors/index.js`。
- `src/effects/*.js`：效果，`draw(ctx, w, h, t毫秒, params, {image})` + `duration(params)`。登記在 `effects/index.js`。內建合成音在 `effects/sounds.js`。
需要手部/身體關鍵點時：在 `detector.js` 加 HandLandmarker / PoseLandmarker，把結果放進同一個回傳物件（`frame.hands`、`frame.pose`），並在 `build.mjs` 確認模型檔有複製。

## 規則
- **頁面裡（src/page）絕對不要用 innerHTML / outerHTML / insertAdjacentHTML**：Google Meet 有 Trusted Types，會直接擋掉（0.4.4 以前面板因此在 Meet 從來沒出現過）。建 DOM 用 `src/lib/dom.js` 的 `h()`。
- main.js 先接管攝影機（核心），面板、提醒這些選用功能放後面並各自 try/catch，出錯不能拖垮核心。
- 不要改 `src/page/main.js`、`video-pipeline.js`、`audio-mixer.js` 除非需求真的碰到採集/輸出。
- 使用者上傳的素材存在 chrome.storage（dataURL）。`extension/素材/` 裡的檔案是使用者自己要放的（0.12.1 起放在 GitHub repo，會一起打包進擴充和網站版）；Claude 不要自己找或加入圖片音效。
- 不用 `fetch(dataURL)`（Meet CSP 會擋），用 `src/lib/data-url.js`。
- 介面文字、註解、文件一律用繁體中文（台灣用語）。
- 新增後跑 `node scripts/build.mjs`（會自動重生 CATALOG.md）。

## 觸發器怎麼組合
反應的 `trigger.all: [{detector, params}, …]` = 幾個條件同時成立，分數取最低。每個觸發器回傳 0~1+ 的分數（用 `src/lib/math.js` 的 `ramp` 做軟性評分），`info.text` 會顯示在除錯面板。
位置一律用身體當尺：臉長（額頭 10 → 下巴 152）、兩眼距離、手掌大小（手腕 0 → 中指根 9）。
需要手的觸發器 `needs: 'hands'`：只要有啟用的反應需要手，偵測器才會跑手部模型（省電）。

## 多份共存保護
所有頁面訊息名稱、偵測器 iframe id、`window.__reactionCamApps` 都帶建置標記 EXT_ID（`src/lib/ext-id.js`）。**不要拿 EXT_ID 比對實際 origin／chrome.runtime.id**：使用者覆蓋資料夾更新時 Chrome 可能沿用舊 ID（0.4.2 因此出過「偵測器等待載入」的 bug）。偵測到另一份（舊版）時顯示紅色提醒（`conflict-banner.js`）。面板標題顯示版本號。

## 素材資料夾
`extension/素材/`（打包後在擴充資料夾裡）：使用者自己放圖片音效，檔名＝反應的 `asset`（中文）或 id。`src/lib/bundled.js` 讀取；bridge 送設定前補上、設定頁只拿來顯示，**不寫進 chrome.storage**。優先順序：上傳的 > 素材資料夾。zip 不附任何使用者素材（真人照片、卡通角色）。新增反應時記得填 `asset` 並更新 `素材/放這裡.txt`。

## 圖片顯示範圍
設定頁每張圖下面有 16:9 預覽（`viewEditor`），存在 `reactions[id][imageKey + 'View'] = {fit, zoom, x, y}`；效果與預覽共用 `src/effects/image-layout.js`。「▶ 預覽彈出效果」直接呼叫同一個效果的 draw()，並播放該反應的音效。

## 視訊管線兩種模式
高效模式（MediaStreamTrackProcessor/Generator）失敗或不存在時，自動改相容模式（video → canvas → captureStream）。視訊、麥克風分開 try；失敗原因寫進 `engine.errors`，面板「攝影機」那行與彈窗狀態都會顯示。**不要再「靜靜地」退回原始攝影機**（0.4.5 以前使用者的 Chrome 就是這樣，看起來完全沒反應）。

## 彈窗的分頁狀態
點擴充圖示時，彈窗最上面問目前分頁（popup → bridge → page，訊息 rc-status）：有沒有載入、版本、偵測器、攝影機模式、錯誤。沒載入就提供「重新整理這個分頁」。

## 偵測器載入
臉部模型好了就回報「就緒」，手部模型在背景載入（不擋住只看臉的反應）；每一步都有逾時，面板顯示目前階段。偵測器 iframe 放在畫面右下角 2px、透明度 0.01（放畫面外會被 Chrome 當成看不到的跨網域框架而降速）。

## 手部偵測
手部模型每 2 次偵測跑 1 次（中間沿用上次結果）以省效能；GPU 失敗自動改 CPU；面板「手：」顯示模型狀態與手數。

## 觸發規則（engine）
- 維持時間：設定頁全域 `holdMs`（預設 250ms）；只看臉的反應在有手勢反應快成立（分數 ≥ 門檻 3 成）時多等 200ms。
- 一次只放一個效果；效果結束後 0.8 秒內不觸發別的。
- 同時成立時選優先順序高的：用到手勢 +10、條件數 +1。更高優先的反應分數已達門檻 6 成時，籠統的先不放。

## 響指消失（0.6.0）
- 觸發器 `detectors/snap.js`（`event: true` 一次性事件，引擎不套維持時間；`usesAudio: true`）：捏（拇指尖 4 貼中指尖 12）之後 1.5 秒內聽到「啪」。「啪」由 `audio-mixer.js` 的 `_pollClicks`（高通 1800Hz → 峰值／RMS 夠尖、比背景大 9 倍）偵測，引擎把 `mixer.clicks` 放進 `frame.audio`。反應設定 `needSound: false` 時改成只看手（捏住 → 0.5 秒內彈開）。
- 觸發器的 `update(frame, now, cfg)` 第三個參數是該反應的使用者設定（任何觸發器都可以用）。
- 效果 `effects/dust.js` 是**切換型**（`toggle: true`）：引擎的 active 項目有 `phase`：out → gone（一直留著）→ 第二次觸發 in → 結束。隱形中只允許同一個反應觸發。`assets.state` 每次觸發一份，`assets.now` 是時間（測試用）。音效 `sound`／`soundBack`，內建 `dust`／`dustBack`。
- 人像遮罩：偵測器 iframe 的 ImageSegmenter（`models/selfie_segmenter.tflite`，從四個 GitHub LFS 來源比對 sha256 一致取得），只有效果 `needs: 'segmentation'` 的反應啟用時才跑：平常每 3 次偵測 1 次（學背景），特效進行中每次都跑。
- `src/page/scene.js`：遮罩（擴大過）＋背景圖。平常每 0.2 秒把「不是人」的地方混進背景；沒人超過 1.5 秒整張學；面板「拍背景」倒數 3 秒整張拍，之後 `locked`：不再自動學，drawEmpty 直接整張換成背景（0.6.1：自動學習會把人慢慢混進背景造成殘影）。沒看過的地方：縮到約 80 欄後一列一列用左右顏色漸變補。`engine.observe()` 由兩種視訊管線每幀呼叫。
- 特效出錯會被 engine.render 接住並結束該效果（不會讓攝影機掛掉），錯誤顯示在面板。
- 測試：`node test/detector.test.mjs`（響指＋切換邏輯）、`python3 test/vanish_offline.py <輸出夾>`（逐格畫面，不受電腦速度影響；看截圖確認）。雲端機器軟體繪圖很慢，`test/vanish_test.py`（即時假攝影機）的時間點不準，只當參考。

## 龜派氣功／持續型效果（0.7.0）
- 效果 `continuous: true`（`effects/kamehameha.js`）：引擎 active 的 `phase`：charge（dur Infinity，一直到推或放掉）→ fire／cancel → 結束。集氣中只更新它自己，其他反應暫停。
- 引擎每次偵測把觸發器的 info 放進 `a.live`（draw 的 `assets.live`，球的位置 `live.ball`）；`info.push` → `_release()` 發射（`state.chargedMs` 決定爆炸大小）；分數 < 門檻一半超過 `graceMs` → cancel。
- `mixer.play()` 回傳音源，集氣音效在發射／取消時 `stop()`。發射音效欄位 `soundFire`／`fallbackSoundFire`；欄位 `assetName` 可指定素材檔名（發射.mp3）。
- 觸發器 `detectors/kamehameha.js`：集氣＝一手在上一手在下捧球（掌心上下分開、左右對齊、手腕分開）；發射＝兩手腕靠攏掌心相對碗狀，集氣後 1.5 秒內看到一次（分數 0.35）就發射；發射後仍回報 ball／aim，引擎在 fire 階段繼續更新 a.live，效果用速度往前預估 0.12 秒跟上手。發射方向 info.aim＝手腕中點→指尖中點，長度用集氣時的手掌當尺（短＝朝鏡頭→中央）；引擎存到 state.aim。

## 可疊加效果／快速手部（0.9.6）
- 效果 `stackable: true`（spiderWeb、fingerGun、kamehameha）：畫面上只有可疊加效果時，別的可疊加反應可以同時開始（engine `stackOnly`）；同一個反應淡掉中可以再開一份新的（cancel 後冷卻只有 300ms）。非可疊加反應照舊一次一個。
- 效果 `blocksOthers: true`（kamehameha，0.9.8）：charge／fire 中引擎不觸發別的，其他正在 charge 的可疊加效果 live 不更新（不會射新的一發）。
- 觸發器 `fastHands: true`（fingerGun）：`engine.needsHands()` 回傳 'fast'，偵測器手部模型每次都跑（不隔一次）。手部模型 minTrackingConfidence 0.3。
- 持續型效果在 charge 中，引擎只在觸發器 info 有 `ball` 時更新 live。
- 0.9.11：翹的途中改用 gunPose.track＝max(loose, 兩指併攏)，因為使用者翹完中指會跟著伸直、拇指縮進去；剛比過手槍 1.5 秒內 track ≥ 0.6 也維持 0.45 分（不取消連發）。
- 開槍（0.9.9）一定要食指＋拇指 L 形（gunPose.pose）；翹的途中 0.6 秒內用寬鬆手勢（gunPose.loose，不看拇指）追仰角。兩指槍已拿掉。
- 開槍與蜘蛛人用小指分開：開槍要小指尖離掌心近（≤ 槍管 0.56、≤ 無名指 1.3 倍），蜘蛛人要小指尖 ≥ 食指 0.68 倍。測試 `node test/finger-gun.test.mjs`（真實截圖關鍵點）。

- 0.9.12 三檔：(1) 煙改成漫畫風「噴出來的蒸氣」（emit／jetCircles／drawSteam：沿往外再往上彎的路徑排一串圓，根部粗、越外越膨、邊緣交錯鼓起；深色框＋灰陰影＋白亮面，不用透明度；第一版一顆顆雲朵像爆米花、細尾巴像蝌蚪，都被否決）。(2) 鼓起避開臉：bulge 第 7 參數 avoid（臉頰算出的臉圓），每個方向的 R 碰到臉就停（最少 0.5R），拳頭本身在臉前面時不避。(3) 往鏡頭打：fire 中 0.35 秒內 ball.r（原始）變大 ≥ punchGrow 1.3 倍且 > 0.025h → 打到螢幕（反白衝擊格 90ms、白閃、集中線、星芒、衝擊波、玻璃裂痕 2.6 秒、ドン!!、震動；音效 soundPunch／三檔出拳.mp3，內建 boom），間隔 1.2 秒。(4) blowMs 4000、scale 4.5。
- 0.9.13 三檔蒸氣：一整條氣柱被嫌「像生火往上飄」→ 改成從放大拳頭整圈表面冒一小縷一小縷（偏上半圈，變大期間每秒 6 縷），飄到一半斷成 3 小團各自散開縮掉（jetCircles 的 PIECES／brk），外框改灰黑較細。

## 身體姿勢（0.9.11）
- 觸發器 `needs: 'pose'` → `engine.needsPose()` → 偵測器第一次被要求才載入 `models/pose_landmarker_lite.task`（GitHub LFS 三個來源 sha256 一致），每 2 次偵測跑 1 次；`frame.pose.pts` = 33 點 ×（x, y, z, visibility）。優先順序跟手勢一樣 +10。面板「手：」那行後面顯示「身體：有／沒看到」。
- `handsBehindHead`（手肘抬高張開、手腕在頭旁邊、手腕比手肘高）＋ `handsNotInFront`（看得到的手不能在臉前面、下巴下、離頭遠或舉很高）＋ `mouthClosed` ＝ 抱頭閉嘴。臉很近的特寫模型會把手肘猜低，所以手肘條件不嚴，排除比槍／舉手主要靠手腕距離和 handsNotInFront。

## 建置與測試
```
npm install
node scripts/build.mjs          # → dist/（使用者載入這個資料夾）
node scripts/build.mjs --test   # → dist-test/（多允許 localhost）
node test/detector.test.mjs        # 不開攝影機：合成關鍵點測判斷邏輯與反應速度（改觸發器後必跑）
python3 test/e2e_images.py 名稱=照片影片.y4m …   # 用照片當假攝影機，看每個反應的分數與是否觸發
python3 test/run_test.py <假攝影機.y4m> <輸出夾>
python3 test/strict_check.py dist-test [假攝影機.y4m]   # Meet 那種嚴格安全規則下也要能跑（改到 src/page 必跑）
#   RC_SETTINGS=設定.json   先寫入設定（例如低門檻或圖片）
#   RC_WATCH=60             觀察 12 秒內的分數與觸發次數
#   RC_NOFACE=1             影片裡沒有臉時用
```
測試用 Chrome for Testing 無頭模式 + 假攝影機；雲端機器偵測約 8 次/秒（軟體繪圖），實機會更快。
挑眉判斷＝幾何 × 表情係數（都要同意）＋眼睛開合加分、眨單眼降分、轉頭降分（見 detectors/one-brow-raise.js 開頭註解）。
合成影片做不出真實表情，門檻以使用者在面板裡「教它認我的動作」為準。

## 已知事項
- manifest.json 有固定的 `key`（擴充 ID 固定為 ddigjnajffcogpabfmekjcpkmlkhdbog），使用者換資料夾載入時設定不會不見。**不要刪掉或更換 key**。
- Meet 自己的畫面是映象，所以本人看到的圖左右相反，別人看到的是正的。
- Meet 的「降噪」可能把音效當噪音壓掉；別人聽不到時請使用者關閉降噪。
- 改設定後要重新開關攝影機（或重新整理 Meet）才會套用到已開啟的攝影機。

## 異世界之框（0.9.14）
- 觸發器 `fingerFrame`（fastHands）：兩手拇指尖互碰＋食指尖互碰＝上膛（真人照片：互碰時四個指尖幾乎擠在一點，每隻手拇指／食指也很近 → 兩手指尖還靠近時不看「捏住」）；上膛後分數＝四指尖圍成的四邊形品質（凸、食指伸出、拉開後拇指沒捏食指）。品質 < 0.3 超過 lostMs 600 → 解除上膛。info.quad＝[左食指, 右食指, 右拇指, 左拇指]，info.ball 讓引擎更新 live。
- 效果 `otherWorld`（continuous、不可疊加）：框內用 ctx.filter（預設 saturate 0.3＋sepia＋hue-rotate 150°）＋淡冷光，白線框＋角點；cancel 淡掉 350ms。框進行中別的反應不觸發（照持續型規則）。
- 0.9.15：框內的人變紅、背景變藍。效果 `needs: 'segmentation'`，用 `scene.core`（沒擴大的遮罩）把紅色濾鏡層（LOOK_PERSON）只疊在人身上；沒遮罩時整框藍色。注意：啟用這個反應平常也會慢速跑人像模型。
- 0.9.16：結束（cancel）時框和顏色 fadeMs 280 淡掉，邊框沿四邊碎成螢光粒子（白／青／藍／粉紫，框內少量紅藍），lighter 疊加、往外飄並減速、閃爍，cancelMs 1200 散完（makeBurst／drawBurst）。

## 雙手交疊手背朝上（0.9.17）
- 反應 `hands-overlap`（asset 雙手交疊，效果 floatUp 同抱頭閉嘴）＝ `handsOverlapBack`（手部：看得到的手裡最像「手背朝鏡頭＋手指伸直」那隻；兩隻都抓到時掌心中心要疊 ≤0.7 掌長）× `wristsTogether`（身體：兩手腕 ≤0.45 肩寬、比鼻子低 0.35 肩寬、visibility ≥0.5），holdMs 300。
- 手背判斷＝外積 (0→5)×(0→17) 正負號 × 左右手標籤：餵模型的是沒翻的畫面，MediaPipe 標籤 'Left'＝真正的右手，右手手背朝鏡頭外積 > 0。**這個對應沒有用真人照片驗證過**；設定 `needBack` 關掉就不看手背。

## 金屬爪（0.10.0）
- 反應 `claws`（asset 金屬爪）＝ 觸發器 `clawFlick`（event、fastHands）× 效果 `claws`（continuous、stackable）。不用改引擎：觸發器自己記 armed（甩一下切換），armed 時分數一直 1＝引擎一直 charge（爪子留著）；收回那一下 info.push → `_release` → fire＝收回動畫。info.ball 一直給（不然 live 不更新），info.hands／aspect 給效果。
- 握拳＝四指尖離掌心 ≤0.72 手掌長（`fistPose`；使用者照片兩手都 1.00）；甩＝同一隻手 0.6 秒內看過握拳，掌心 0.3 秒內往下 ≥ swing（0.9）手掌長且往下 > 左右 1.3 倍；兩次切換隔 700ms。兩手共用開關。
- 效果用關鍵點 3D（z 乘 aspect）算手座標系 F（手腕→中指根）、N（手背：握拳時 PIP 在指根的掌心側，所以反過來）、A；刀刃是菱形橫切面的 3D 面，依法線打光（漫射＋高光＋假環境反射）、畫家演算法。爪尖速度 ≥ slashSpeed（1.4 畫面高／秒）→ 刀痕＋火花＋「唰」（內建 clawSlash，sfx）。伸出／收回音 snikt／sniktBack。
- 面板測試按鈕：觸發器沒 armed，graceMs 400 後自己收回（正常）。
- 0.10.1（使用者：爪子跟不上、一跟不上就整個消失）：效果自己追手——用位置配對手（不看左右標籤／順序）、最近兩次偵測算速度往前預測 leadMs 80（補偵測延遲）、抓不到手時照慣性留著 lostMs 700（300ms 後開始淡），抓回來接上；抓不到期間不算揮爪。模擬（15 次／秒偵測、晚 80ms）誤差從約 0.024 降到 0.008 畫面寬。
- 0.10.2（使用者：刮的聲音一直啪啪啪、要更爽、往畫面刺要有刺穿感、爪子會抖）：(1) 去抖：ingest 用 One Euro 濾波（cutoff 1.2Hz＋14×手速，z 0.6Hz），手慢時不預測（smooth01((spd-0.1)/0.35)），手掌長／方向 F、N 再平滑，手背方向連續 6 格不同意才翻面。模擬靜止抖動 7.2→1.3‰。(2) 揮爪：速度 EMA＋遲滯（掉到一半以下 100ms 才結束一刀），一刀劃過 minTravel 0.12h 才響一次、兩聲隔 350ms；新內建 clawSlash＝風切＋金屬摩擦＋清亮餘響。(3) 刺穿：0.3 秒內手掌變大 ≥ stabGrow 1.3 → 爪尖位置三道裂口＋放射裂痕＋白閃＋震 180ms，洞留 holeMs 1600；音效 soundStab（金屬爪刺穿.mp3，內建 clawStab）。
- 0.10.3（使用者：手感好很多；刺穿太容易觸發先關掉；揮一揮爪子會自己收回）：刺穿改成效果參數 stab（預設 false，程式還在）。收回改嚴：爪子伸出中要「握拳停住 ≥250ms（晃動 <0.35 掌）→ 0.35 秒內往下 ≥ swing 掌（幾乎垂直）→ 0.5 秒內彈回原位（回升 ≥ 一半、左右 <0.7 掌）」（retractFrom，歷史留 1.4 秒）；伸出還是原本的寬鬆規則。測試：揮來揮去、甩下不彈回都不收。
- 0.10.4（使用者：0.10.3 伸出太容易、收回太難）：伸出、收回共用 flickFrom。伸出也要先停住（200ms、晃動 <0.35 掌）再往下 ≥ swing；收回放寬（停 150ms 晃動 <0.5 掌、往下 ≥0.8×swing、0.6 秒內回升 ≥35%、左右 <1 掌）；甩的那一下抓不到的格子不影響（peak 用抓到的最低格）。

## 0.10.5：雙手交疊修正＋吹泡泡
- 雙手交疊（使用者真人照片）：(1) 手背朝鏡頭時手部模型的左右手標籤會標反 → 改用「手腕離身體模型哪個手腕近」決定左右（16＝右手、15＝左手），沒身體才用標籤。(2) 使用者的交疊是手指疊在一起、手腕分開（約 0.55～0.65 肩寬）→ wristsTogether near 0.7／far 1.1；加「橫過胸口」：上面那隻手的指尖（8、12、16）越過兩肩中線。照片正反兩個方向都 1.00；同一隻手左右翻成手心＝0。
- 吹泡泡 `bubble`（asset 吹泡泡）＝ `okBubble`（fastHands）× 效果 `bubble`（continuous、stackable），priority 3（OK 放嘴邊時「手放耳朵旁」0.85 會搶）。OK＝拇指尖碰食指尖＋洞（點 3,4,8,7,6,5；不含 2，會把中心往下拉）＋中指伸出（不然三檔握拳會被當 OK）；吹＝圈圈離嘴 ≤0.45 臉長 × max(cheekPuff, mouthPucker 0.3→0.55, mouthFunnel)。使用者照片嘟嘴 mouthPucker 0.48～0.62、平常 0.2，cheekPuff 0。放出去後觸發器分數 lifeMs（9 秒）內維持 1，引擎才不會結束效果（還能戳破）；info.release 一直留最後一顆，效果用 id 判斷新的。
- 效果畫法：彩虹膜畫在另一張 OffscreenCanvas（conic＋繞圈的色塊，destination-in 遮罩中間淡邊緣濃），再用 screen 疊上來（**一圈圈 stroke 的做法看起來像標靶，不要用**）。戳破要「手指從外面進來」（放出去時本來在裡面的要先離開）。內建音 bubblePop。

## 0.11.0：比 O／比 X、敲頭壓扁、影分身
- 比 O `mark-o`＝`armsCircle`（身體：手腕比鼻子高 ≥0.9 肩寬、兩手腕 ≤0.7 肩寬、手肘張開抬高；有兩隻手時手部備援＝兩手在額頭以上指尖碰在一起，取 max）；比 X `mark-x`＝`armsCross`（身體：沿肩膀方向左右手腕交叉、手肘還在各自那邊、手腕比手肘高 ≥0.3 肩寬＝排除雙手抱胸）。兩個都 priority 3（壓過 Absolute Cinema、雙手交疊）。效果 `neonMark`（params.mark）：霓虹一筆畫出＋閃兩下＋粒子＋四邊光暈；內建音 neonDing／neonBuzz。
- 敲頭 `head-bonk`＝`headBonk`（event、fastHands）× `headSquash`（continuous）。沒改引擎：觸發器敲到後分數 1 維持 latch 2500ms（＝動畫長度），info.ball／info.head 一直給臉；graceMs 0 → cancel 淡掉星星。敲＝手掌中心 0.35 秒內從額頭上 ≥0.35 臉長往下 ≥ drop（0.35）臉長、落在頭上，**下一次偵測沒有繼續往下（或手不見）才成立**（排除舉高的手放下經過臉）。效果：頭那一塊網格變形（垂直、水平各自分段線性＝單調不摺疊，乘平滑權重）、頭頂局部鼓起當腫包、星芒、繞圈星星，squashMs 後彈簧彈回＋sfx soundBack（內建 boing）。內建音 bonk。
- 影分身 `shadow-clone`＝`crossSign`（兩手食指＋中指伸出、方向夾角 55°～125°、兩段手指最近距離 ≤0.35 掌；latch＋spent 跟瞬移一樣，要放開再結）× `shadowClone`（toggle、segmentation）。out＝出現、gone＝分身一直在、in＝消失。分身＝環形暫存 10 格「遮罩切出來的你」（scene.core），每個分身慢 lag 100ms 的倍數，畫在原畫面上、本人再蓋最上面 → 不用背景圖。煙帶＝沿螺旋走 0.75～1 圈的連續帶子（寬度平滑起伏、尾巴捲漩渦），sin(角度)>0 那半圈畫在分身前面（front 層）、另一半在後面（back 層），切段時不描頭尾、多重疊一點避免接縫。**使用者要求：煙要連貫一條條纏繞，不要一坨一坨；第一版繞 1.3～1.7 圈像彈簧，改成 0.75～1 圈。**內建音 poof。
- 測試：`node test/new-gestures.test.mjs`（合成關鍵點）。只用合成畫面逐格預覽過，**待使用者實測**：比 X 手腕交叉時身體模型認不認得、敲頭靈敏度、十字印兩手交疊時手部模型抓不抓得到、分身效能。
- 0.11.1（使用者：煙霧做得更細緻）：煙帶加粗（W 0.03～0.042h）、邊緣改成沿弧長排的雲朵小弧（上緣大下緣小，|sin|^0.5）、寬度像帶子扭轉起伏、漩渦保持粗只有最後 7% 收細；三層上色（下移的灰陰影、白本體、下半淡灰、上緣亮面）＋一條慢慢流動的斷續細線＋淡灰外框；每條主煙帶後半段分出一條細煙絲自己捲；冒出時噴小碎石往下掉；煙層先畫一次 blur 當柔光再畫清楚的。第一版太細太灰、小弧太碎 → 加粗調白放大小弧。
- 0.11.2（使用者照片：十字印是兩手各一根食指交叉，一直一橫）：crossSign 改用 signFinger（食指必伸、中指可伸可彎、無名＋小指彎；中指有伸就用兩指中線）。照片太近（手被切到）手部模型只抓到 0～1 隻手，無法用照片驗證 → 請使用者在正常距離實測並截面板。**同一張照片身體模型讓比 O 誤觸 1.00**（鏡頭在下、手在臉前）→ armsCircle 加「兩手腕都比自己的手肘高 ≥0.6 肩寬」、手肘張開改 ≥0.7 肩寬，照片兩方向都 0。
- 0.11.2 續：使用者說他的十字印其實也是食指＋中指，但實際用偵測不到 → 最可能是兩手疊著手部模型只抓到一隻。crossSign 加身體備援（反應 trigger.all 加 `poseReady`＝永遠 1 分、needs pose 的輔助觸發器，讓 frame.pose 進來）：抓到的那隻手有結印手指（或 0.8 秒內看過）＋身體兩手腕 ≤0.7～1.0 肩寬、在臉／胸前、兩手方向（手腕→點 19／20）接近垂直 → 0.95 分。無名＋小指彎曲判斷放寬（1.5→1.12）。照片真模型：抓到的上面那隻手（食指＋中指橫的）結印手指 1.00，但身體模型手腕 visibility 0.1（太近、手在畫面上半）所以照片還是 0；**等使用者在正常距離截面板「十字印」那行**。

## 0.12.0：新版試鏡頁、自訂動作、存檔資料夾
- **試鏡頁改版**（`extension/preview.html`＋`preview.css`＋`src/preview/preview.js`）：上面畫面、下面類別卡片（CATS：meme／fx／person／custom，每類一組背景色 CSS 變數，body class `cat-*`）；沒列進 CATS 的新反應自動歸到 fx。卡片左上勾勾＝enabled；點卡片＝設定面板（左）＋畫面移右（View Transitions API：stage／hero 兩個 view-transition-name），下方 HUD 即時分數。右上狀態膠囊＝原本面板的摘要；舊除錯面板在試鏡頁預設不顯示（body `data-rc-no-debug`），膠囊裡「進階面板」呼叫 `app.panel.toggle()`（main.js 把 panel 掛到 app）。新內建反應：在 CATS 加 id、在 ICON 加 emoji。美編之後再做（使用者：先求順暢）。
- **自訂動作**：`settings.custom = [{id, name, tpl, mode, size, durationMs, side, quality, warn}]`，門檻／圖片／音效放 `settings.reactions[id]`（mergeSettings 會保留）。`lib/custom.js` makeCustomReaction → 觸發器 `customPose`（＋tpl 用到身體時加 poseReady）× 效果 `customShow`（popup／full／fly／follow；follow 讀 `assets.frame`＝engine.lastFrame）。引擎 `_syncCustom()` 在 applySettings 依清單增減 states（建構子的 state 產生抽成 `_makeState`）；非持續型 active 也有 `state: {}`。除錯面板沒有自訂那幾列（update 時跳過）。
- **錄製**（`lib/pose-features.js`）：extract(frame)＝手（轉正後 21 點、以手掌長為單位＋方向 ang＋手掌相對臉位置）、臉（18 個表情係數）、身體（手肘手腕相對肩）。buildTemplate(做動作 3×2 秒, 平常 5 秒)：手出現 ≥50% 才用手（數量取多數）；表情只用跟平常差 ≥0.18 且穩定的；身體只在跟平常差很多且沒有手的位置時用。每組 near＝樣本 p90×1.1、far＝往平常距離靠 60%（上限 near+0.3）。手距離＝每根手指（指尖權重大）的「0.4 平均＋0.6 最大」＋方向差超過 25° 扣分＋位置。錄製時 `engine.force={hands,pose}`（模型全開）、`engine.recording=true`（只算分不觸發）、`engine.listeners` 收每格偵測；錄的時候別的反應也成立 → warn 互搶。測試 `node test/custom-pose.test.mjs`（合成關鍵點＋引擎）。**待使用者實測：真實雜訊下門檻是否太嚴／太鬆。**
- **存檔資料夾**（`lib/save-folder.js`）：使用者說「圖片關掉就不見」——chrome.storage 在「移除擴充」時會被清空。File System Access：試鏡頁最下面選資料夾（handle 存 IndexedDB），每次 save 後 1.5 秒寫 `reaction-cam-存檔.json`（跟舊的備份檔同格式）；重開瀏覽器可能要按「允許」；storage 是空的時候顯示「從存檔資料夾找回素材」。只有擴充頁面能寫（Meet 面板改的門檻在下次開試鏡頁時同步）。
- 0.12.15：點詳細頁左上角的圖（或設定裡的按鈕）→ 跳出視窗（openViewModal）編輯大小位置，取代內嵌的編輯器。
- 0.12.12：試鏡頁的反應設定加回「彈出圖片的大小與位置」（lib/view-editor.js，跟設定頁同格式 reactions[id][圖片欄位+View]；▶ 預覽彈出效果＋音效）。

## 0.13.0：死亡球（弗力札大招）
- 反應 `death-ball`（asset 死亡球，priority 3 壓過猴子）＝觸發器 `deathBall`（fastHands：食指朝上＋手掌中心比額頭高＝集氣；集氣後 0.8 秒內同一隻手 0.35 秒移動 ≥1.4 掌＝往那方向丟 aim k1；手掌變大 1.35 倍＝往鏡頭 k0；甩太快手不見、不見前已移動 ≥0.7 掌也算）× 效果 `deathBall`（continuous、blocksOthers）。測試 `node test/death-ball.test.mjs`。
- 0.13.1 效果重做（使用者不滿意 0.13.0）：0.13.0 把使用者給的 2D 教學圖 6 層（平塗、描邊、火焰尾巴、手畫橢圓環）硬拼進去 → 像泡泡糖／漫畫貼紙，沒有攻擊感也沒螢光。改成跟龜派氣功同一路線：全部 lighter 疊加（白熱核心→粉紅→洋紅→紫色光霧、電漿光團、輪廓光、三層 glowStroke 電弧、繞球能量流），畫面變暗＋用球當光源照亮人和背景；飛行只留光的殘影，沒有火焰。maxR 0.42、核心亮度要壓低（疊太多層會整顆過曝變白看不到顏色）。

## 特效設計原則（0.13.1 使用者明確要求，做新特效前先看）
- **先還原原作／參考物本來的樣子**，再決定畫法；使用者給的參考圖（教學、公仔）是拿來「理解拆層思路」，不是把每個元素都塞進去。原作沒有的元素（例如死亡球沒有火焰）不要加。
- **能量類特效＝光，不是物體**：用 lighter／screen 疊加、放射漸層、粗淡＋細亮多層描線做發光，**不要描邊、不要平塗色塊、不要硬邊陰影**（看起來像假的貼紙／SVG 漫畫）。龜派氣功（effects/kamehameha.js）是好的範本。
- **要融進畫面**：特效要影響環境（畫面變暗或染色、特效當光源照亮人和背景、震動），不是浮在畫面上的一張圖。
- 先畫一張逐格總覽自己挑毛病（過曝、顏色不見、像貼紙）再交付，避免使用者花 token 退件。

## 0.14.0：元氣彈
- 反應 `spirit-bomb`（asset 元氣彈，priority 3）＝`spiritBomb`（fastHands；兩手張開、手掌中心比額頭高 ≥0.75 臉長、兩手指尖分開 ≥0.95 臉長＝排除 Absolute Cinema／比 O；手超出畫面時身體備援：手腕比鼻子高 ≥1.1 肩寬、手肘比肩高、分開 ≥1 肩寬）＋`poseReady`。丟出去＝兩手中點 0.4 秒內移動 ≥1.5 掌：主要往下＝砸螢幕（k 0）、往旁邊＝往那邊（k 1）；手不見時先用手的歷史判斷，不馬上換身體。效果 `spiritBomb`：死亡球同架構換藍白色，晶點（預畫 sprite、二次貝茲被吸進球、越近越亮）＋集中線（光楔）。逐格預覽 `test/spirit_offline.html`（window.shot(phase, t, aim)）。**待使用者實測**：高舉時手在畫面外的比例、往下揮的靈敏度。
- 0.14.1（使用者：效果不錯、球要更大甚至大過畫面；有點太容易觸發但別改太硬；只有往下揮才丟）：maxR 0.85（越大本體越透明，避免整個過曝），球心可以到畫面外 0.5r；只剩往下揮（往下 ≥ 左右 0.8 倍）會丟，拿掉往旁邊和手掌變大；舉高門檻 0.5→0.9 臉長、身體 0.9→1.2 肩寬、holdMs 500、預設門檻 0.65。
- 0.14.2（使用者：「大過畫面」是指比手大、往上長，不是往下蓋）：球下緣貼在手上方往上長，手在畫面最上緣時下緣最多到 0.4h（越大露越多），球心在畫面外。

## 0.14.3～0.14.4：品牌外觀、畫面下方控制
- 試鏡頁換新 Logo（preview.html `.logo`：Reacti＋鏡頭 o＋n、藍色 Cam 相機徽章）與品牌色：品牌藍 #2F7BFF、按鈕藍 #1F6AE8（白字對比夠）、墨色 #23263A、點綴黃 #FFC93C／珊瑚 #FF6B57、方格筆記本底（body 格線 26px）、Fredoka 圓體（Google Fonts）。各類別只換卡片底色（--bg／--tint），按鈕一律 --main。
- 畫面下方 `.controls`：開關鏡頭（`closeCam()` 真的停掉軌道、清 engine.pipelines 給膠囊判斷）、鏡像、音效音量拉桿（sfxVolume）；狀態選單裡的鏡像／音量已拿掉。
- 0.14.5：擴充 icon／分頁小圖示（`extension/icons/icon-16/32/48/128.png`，藍底白相機＋笑臉鏡頭；48 以下拿掉觀景窗，16 只留鏡頭），manifest `icons`＋`action.default_icon`，三個頁面加 favicon。「拍背景」從狀態選單移到控制列鏡像旁邊（`#plate`，鏡頭沒開時 disabled）。
- 0.14.6：控制列統一＝平常白底、開著（鏡頭、鏡像）或倒數中（拍背景）才變藍，不用珊瑚色；畫面中間的「開啟攝影機」只在第一次出現（或開失敗時），之後開關都用控制列。

## 0.15.0：雷神之鎚（3D 模型）＋試鏡頁亮度
- 反應 `mjolnir`（asset 雷神之鎚，priority 2）＝`summonHammer`（fastHands；正面張開手掌、離臉 ≥0.9 臉長、只有一隻手，停 hold 2000ms——**維持時間在觸發器裡算**，等待中分數 0.5×進度；之後追同一隻手分數 1；握著 0.35 秒往下 ≥ swing 1.3 掌＝info.strike {id}；看過握拳後張開 450ms＝info.push 放開；手不見 600ms＝0）× 效果 `mjolnir`（continuous、blocksOthers）。測試 `node test/summon-hammer.test.mjs`。
- 效果用使用者給的 GLB（Sketchfab「Mjolnir」by TheDevilsEye，CC-BY-4.0，README 有註明）：`effects/mjolnir-model.js` 是轉出來的頂點／索引＋512 JPEG 貼圖（base64，貼圖用 createImageBitmap(Blob) 解碼，不經過網址＝不受 Meet CSP 影響）。WebGL2 畫在 OffscreenCanvas 再 drawImage 回來（模組共用一個 renderer）。
- 握在手裡：手座標系 U＝17→5（握柄、鎚頭在食指那邊）、F＝0→9、握點＝指根和第二指節中間；**遮擋＝用手部關鍵點畫看不見的膠囊（只寫深度，片段著色器算膠囊深度）**，握拳時深度往鏡頭推 bias（≈握柄半徑×2），握柄一定藏在拳頭裡；手張開（掌心朝鏡頭）不遮。大小＝min(2.6 掌, 0.62h)（手靠近鏡頭時鎚頭才不會跑出畫面）。
- 閃電照死亡球路線（lighter 四層描線、畫面變暗偏藍、鎚頭當光源、閃白、震動）；雷擊＝天上主幹劈到鎚頭（終點跟著鎚頭）＋往下三道分岔劈到地上，0／110／240ms 三次閃光。新內建音 hammerWhoosh／thunderCatch／thunderStrike。
- 逐格預覽 `test/mjolnir_offline.html`（window.shot(背景圖, 手部關鍵點, {fist, tEnd, strikeAt, drop})；**先 draw 一次再等 400ms 讓貼圖載入**，不然整支鎚子不見）。使用者照片裡手掌側對鏡頭、手指平伸的 2 張手部模型抓不到 → 使用者決定用「正面張開」。**待使用者實測**：伸手時抓不抓得到、往下揮靈敏度、真實握拳時遮擋邊緣。
- 試鏡頁控制列加「亮度」拉桿（`previewBrightness`，預設 1.15，CSS filter 只改試鏡頁顯示，Meet 畫面不變）。

## 0.16.0：雷神之鎚加強（使用者實測 0.15.0 後）
- 使用者：(1) 鎚子太小像玩具 → size 3.8 掌、maxLen 0.85h。(2) 往下揮時鎚子跟不上、還會觸發掉落 → 效果追手：手快時往前預測最多 0.22 秒（leadMs 110）、平滑時間常數 35→8ms；觸發器：手不見 lostMs 600→1500、引擎 graceMs 700；放開改成「握拳過＋張開停 700ms＋這段時間手幾乎沒動」（揮動中手糊掉會被看成張開）。
- 集雷：握著舉過頭頂（手掌中心比額頭高 0.2 臉長）停 chargeHold 2 秒 → info.charged → 天上閃電一直劈在鎚頭（每 70ms 換形狀、閃爍）、畫面變暗；這時往下揮＝strike.big：三道主幹匯到鎚頭、更粗、往下五道、閃五次、整片天空亮、strikeMs×1.6、震 0.055。新內建音 thunderCharge（soundCharge）。
- 甩鎚：手在頭頂附近 1 秒內繞 ≥0.9 圈（spinOf：對最近 1 秒手掌中心的平均點算角度累積，半徑 ≥0.15 掌）→ info.spinning（甩著不算雷擊、不算放開）；效果 spinPose＝柄尾在手上、在傾斜 0.32 的水平面繞圈，越甩越快（7→27 rad/s，3.5 秒），鎚頭走過的弧留光帶（**用 butt 端點一段段畫，圓端點會疊成一顆顆珠子**）。甩著張手 150ms → info.throw → throwPose：380ms 飛向鏡頭變大、鎚面正對鏡頭砸到畫面中央（白閃、兩圈衝擊波、螢幕裂痕細光線、往外竄的閃電、震 0.05、soundThrow 內建 thunderStrike）→ 彈開 → 1500ms 飛回手上（握住的電光＋thunderCatch）。丟出去 2.6 秒內觸發器不算放開。
- 測試 `node test/summon-hammer.test.mjs` 加了：揮動中手糊掉不放開、集雷＋大雷擊、畫圈甩鎚、甩著張手丟出去後還握著。逐格預覽 shot() 多了 big／chargeAt／spinFrom／throwAt。**待使用者實測**：畫圈的靈敏度（真人轉手腕的半徑）、舉高集雷時手部模型抓不抓得到。

## 0.17.0：雙手比 YA → 放煙火（第一個用 Three.js 的特效）
- 反應 `fireworks`（asset 放煙火，priority 3）＝`doubleV`（兩隻手都是食指＋中指伸直張開成 V、無名＋小指彎，兩手掌心分開 ≥0.9～1.3 掌；holdMs 1000）× 效果 `fireworks`（needs segmentation，5.7 秒）。測試在 `test/new-gestures.test.mjs` 最後。
- 煙火本體＝使用者給的 00GameDevs 匯出檔 `effects/vendor/fireworks-bloom.js`（MIT，檔頭授權保留；`extension/第三方授權.txt` 放 00GameDevs＋Three.js 的 MIT 全文，README 有註明）。npm 加 `three@0.187.0`。**之後再接 00gamedevs.com 的特效照這個做**：檔案原封放 vendor/，效果檔建 WebGLRenderer(OffscreenCanvas) 共用一份、`fx.setTime(t)`＋`fx.render(renderer, scene, camera)`，黑底結果用 lighter 疊回。
- 因為加了 Three.js，build.mjs 改成 `minify: true, keepNames: true`（page.js 2.7MB→1.46MB）；strict_check 通過。
- 融進畫面：multiply 變夜晚 → 煙火縮 16×9 再 64×36 模糊放大當環境光（直接放大會一格一格）→ 用遮罩把人切出來 → 煙火 lighter → 人蓋回最上面（煙火在人後面的天空）。沒遮罩時煙火直接疊上去、淡一點。相機 fov 21、地面在畫面下緣外；畫面比較窄時加大垂直視角。數量 18、glow 0.6、burstSize 0.9（24 發 glow 0.8 高潮會整片過曝白掉）。
- 內建音 `fireworks`：照效果 24 發的時間表（開場晚 0.2 秒）合成升空咻聲＋碰＋劈啪；效果數量改了聲音不會跟著變。
- **待使用者實測**：雙手比 YA 的抓取率、第一次觸發編譯著色器的卡頓、Meet 裡的效能。

## 0.17.1：雷神之鎚再加強（使用者：揮動難觸發、舉高少觸發、要雷雨、甩鎚帶電、砸鏡頭要更多閃電和碰撞感）
- 觸發器：雷擊 swing 1.3→0.9 掌、0.45 秒內、往下 > 左右 0.8 倍，**加「直直往下」：位移 ≥ 0.8 × 走過的路徑**（不然放寬後畫圈甩鎚的半圈會被當雷擊）；手剛不見過就拿 0.8 秒內的位置比。集雷：手掌中心到額頭高度（+0.1 臉長）就算、chargeHold 2000→1200；手舉出畫面上緣（最後看到 y<0.2）繼續算舉高、4 秒才算放掉；集雷後放下來沒揮 1.5 秒散掉。info.chargeMs、strike.power（集雷越久越大）。
- 效果：雷雨 storm＝smooth(chargeMs, 0, 3500)：另一層 multiply 把畫面壓到接近黑（中間留一點亮）、滿天往下的閃電樹（每道 260ms 閃兩下、70% 劈到地上噴火花、雲裡亮一片）、空中電火花、偶爾雷聲（soundStrike，至少隔 2.2 秒）；大雷擊分岔數＋震動跟 power 加大。甩鎚 spinLvl>0.2 起 spinElec：沿殘影圈竄閃電＋鎚頭到手的電弧。砸到鏡頭：22 道閃電樹劈到畫面邊（竄 0.9 秒）、三次閃光、撞擊點爆光、大量火花、震 0.09／900ms。
- 測試加了：舉到額頭 1.3 秒集雷、往下揮 1 個手掌、手舉出畫面上緣還握著＋集雷、從畫面外往下揮＝大雷擊。

## 0.17.2：鋼鐵人裝甲載入變快
- 出貨的 `models/ArmorVisor.glb` 改用 `assets/armor/ArmorVisor-lite.glb`（貼圖轉 WebP q88＋去重＋頂點量化，8.9→4.0 MB，畫面差異平均 <1/255）；原檔 ArmorVisor.glb 留作來源和測試。重做壓縮：gltf-transform（textureCompress webp、dedup、prune、quantize）。
- `src/preview/armor.js` 相機開啟（loadedmetadata）1 秒後背景預載＋解析模型（`fetchModel` 共用同一個 promise），按「測試觸發」時直接用。**不要用 requestIdleCallback**：偵測器忙時會被拖很久。
- 0.17.3：試鏡頁「背景拍好了」提示不消失 → .cue 的 display:flex 蓋過 hidden 屬性，加 .cue[hidden]{display:none}。**有 display 的元素要用 hidden 屬性切換時，一定要加 [hidden] 規則。**

## 0.18.0：鋼鐵人手部還原＋掌心炮
- **手一律用模型自己的手，不要用球體／膠囊自己拼**（PR #10 曾經這樣換掉，使用者不要）。手指權重由 `scripts/armor-hand-skin.mjs` 從 ironman_mua3.glb 烘進 ArmorVisor-lite.glb 的 LHand／RHand（重新壓縮模型後要再跑）；`src/preview/armor-hands.js` 照 21 點帶動 16 個關節。沒抓到手就顯示原本姿勢，漏抓 400ms 內沿用。
- 掌心炮 `src/preview/palm-blast.js`：手掌張開朝鏡頭 700ms → 發射，一直張著會連發；方向＝掌心法線（正對鏡頭＝往鏡頭爆開）；敲太陽穴時不集氣。內建音 palmCharge／palmBlast。
- 手背朝鏡頭時左右標籤會標反 → armorControls 先用身體手腕判斷左右，再判斷手心手背。
- 逐格預覽 `python3 test/armor_offline.py <輸出夾>`（假人＋假關鍵點）。測試 `test/palm-blast.test.mjs`。**待使用者實測：真人手的貼合、集氣時間、平常說話比手勢會不會誤射。**

## 0.18.1：裝甲貼合整個骨架
- 使用者：離遠時裝甲會自己縮小、沒貼合骨架。原因：大小只看兩肩的畫面寬度（側身、偵測變窄就縮），軀幹等比縮放對不到胯，腿超過 1.3 個肩寬整塊消失。
- `src/preview/body-fit.js`：U（模型一公尺＝幾像素）取肩寬（用深度還原側身）、肩到胯、臉寬推算的最大值，慢慢跟；軀幹寬度照肩膀、高度拉到胯，側身用轉的（yaw）不用縮的。**不要再直接用兩肩距離當大小。**抓不到臉時頭盔用身體模型的兩耳定位。
- 裝甲啟用時身體模型每次偵測都跑（needsPose 回傳 'fast'）。起飛／落地會記住貼身拉伸的矩陣再接回來。
- 預覽 `python3 test/armor_offline.py <輸出夾> fit`（近、遠、沒臉、側身、起飛、落地），測試 `test/body-fit.test.mjs`。

## 0.18.2：拍手兩下召喚不到裝甲
- 原因：只看身體模型的手腕，拍手時兩手互擋、一格看不清就整個重來，而且兩下之間要張到 0.7 個肩寬。`src/preview/clap.js` 改成 `clapDistance`（手部模型優先、兩手靠近後剩一隻＝碰到、不然用身體手腕）＋`doubleClap`（容許漏抓 450ms、回彈 0.17 個肩寬就算張開、兩下間隔 130～1000ms；第一下要從張開 0.65 開始，交握不算）。
- 還沒著裝時鋼鐵人卡片會顯示「看到雙手了／看不到雙手／拍到一下」。
- 0.18.1 的「身體模型每次都跑」當時沒生效：detector-client 用 `!!wantPose` 把 'fast' 變成 true，這版修正。
- 雲端模擬拍手要固定 performance.now（機器太慢，真實時間間隔會超過 1 秒）。

## 0.18.3：鋼鐵人獨佔、面罩掀更高、類別總開關
- 鋼鐵人著裝中 `engine.armorDressed`（armor.js 的 toggle／stop 設定）：engine.onFrame 跟雷神一樣 return，不觸發別的反應（卸裝靠拍手，armor.js 自己處理）。
- 面罩掀開角度改成常數 `VISOR_OPEN=1.45`（約 83°，原 0.8375＝48° 會擋住眼睛）、`VISOR_LIFT`、`VISOR_BACK`（armor.js 最上面）。逐格看：臨時腳本照 test/armor_offline.py 做，開 `A.visor.onclick()` 後截圖。
- 試鏡頁每個大類別有總開關（`#catsw`）：關閉＝把這類每個反應的 enabled 存進 `settings.catStash[類別]` 再全部關掉；打開＝照存的還原（單獨關掉的維持關掉）。關閉期間勾勾不能點（會提示）。**狀態靠 catStash 是否存在判斷，不要另外存旗標。**

## 0.19.0：特寫時的手、起飛召回、胸口砲
- 使用者截圖：特寫時真手被裝甲前臂蓋住、手套比真手小又歪。原因：matchHands 丟掉掌寬 >0.85 肩寬的手（手靠近鏡頭一定超過）→ 手套只好畫在身體模型猜的手腕。改成上限 2.6 肩寬、身體手腕對不上時看手在身體中線哪邊。
- 抓到的手另外放 `overlay` 場景，render 主場景後 clearDepth 再畫，手套永遠在手臂／胸甲上面。前臂／上臂粗細取 max(1.12～1.18×scale, 手套大小)。
- 掌心指示改成放射漸層光（原本平塗圓＋描邊像貼紙）。
- `src/preview/suit-poses.js`：起飛＝兩手臂打直往下、手腕微張（drop ≥1.25 肩寬、手肘夾角接近 180°）停 700ms；胸口砲＝兩手往兩側張開（手腕在肩膀外 ≥0.55 肩寬、不往下垂）停 300ms，一直張著連發（共用 palmBlast 狀態機與 drawBlast，位置＝胸甲反應爐模型座標 0,1.446,.15）。`holdGesture` 要放開才算下一次。
- 起飛後停在 `HOLD`（1150ms，裝甲在畫面外），再做一次起飛手勢或按「飛回來」才降落（`advanceFlight`）。
- 這些手勢要看得到手肘和手腕，特寫坐著時做不出來。預覽 `python3 test/armor_offline.py <夾> close`；測試 `test/suit-poses.test.mjs`。

## 0.20.0：試鏡頁錄影
- `src/preview/recorder.js`（控制列 `#recbtn`）：鏡頭畫面＝video＋所有 `canvas.skeleton` 疊到一張 canvas 再 captureStream（所以 armor 的 WebGLRenderer 要 `preserveDrawingBuffer: true`，不然裝甲可能錄成空的；新的疊加層請沿用 `skeleton` class）；整個螢幕＝getDisplayMedia，有螢幕聲音時配原始麥克風，避免音效錄成兩份。
- 影片只放記憶體（Blob），**不要存進 storage／IndexedDB**：使用者要求沒存就下次不見。優先錄 MP4，不支援才 WebM。

## 0.20.1：試鏡頁不再卡頓
- 使用者：進試鏡頁卡、按錄影會頓。原因：試鏡頁和偵測器 iframe 同來源＝同一條主執行緒，模型載入（量到卡 2 秒）和每次辨識都擋住整頁。改成 bridge 在自己的頁面（擴充頁、網站版）用 **Web Worker** 跑同一份 `detector.js`，開不起來才退回 iframe；Meet 照舊用 iframe（不同來源＝另一個行程）。**detector.js 裡不能用 `chrome.*`、`document`、`window`**。
- 素材：擴充頁用 `chrome.runtime.getPackageDirectoryEntry` 列資料夾，不再上千次試讀（Meet 裡沒這個 API，照舊）。
- 錄影：選單打開就先暖編碼器（`prepare()`）、最多畫 30 格／秒、亮度不用 ctx.filter。
- 量卡頓：看 rAF 間隔和 longtask，不要用雲端機器的絕對秒數判斷實機。
- Worker 模式下重送的等待時間要長（15 秒）：原本 1 秒會在第一次辨識（著色器編譯）時越積越多、結果全被當過期丟掉，辨識停擺。

## 0.21.0：鋼鐵人拍手要有聲音、骨架跟得更順、關掉會自己飛走
- 使用者：太容易觸發、骨架綁在身上不順、關掉特效時裝甲卡在原地。
- 誤觸原因：0.20 以前**完全沒聽聲音**，只看兩手距離 <0.46 肩寬，另一隻手漏抓也會被當成碰到。現在 `clap.js`＝看到兩手從張開合起來＋同時聽到「啪」（`mixer.clicks.times`，跟響指共用原始麥克風；`engine.syncListen()` 在鋼鐵人啟用時也會開）。`mixer.canHear()` 為 false（沒麥克風、正在播自己的音效）時改用較嚴的純畫面判斷。只有聲音或只有動作都不算，**不要改回只看一種**。兩手靠近時 `armorAlertUntil` 讓手部模型每次都跑。
- 骨架：`joint-track.js` 每個關節濾雜訊＋照速度補偵測延遲（用 `sampleAt` 拍攝時間）＋漏抓留 450ms＋看到↔猜的切換用 `blend` 滑過去。參數是模擬動作調出來的（延遲與甩過頭的取捨，REACH .1）；舊的做法是直接追最後一次偵測。偵測中斷 1.5 秒才隱藏裝甲（原 0.55 秒）。
- 卸裝：`armor-exit.js`，拍手／按鈕／取消勾選／整類關閉／總開關都走 `undress()`，記下當下位置後只看時間飛出畫面（EXIT_MS 1150），飛完才 `stop()`。**不要再倒著播著裝動畫**（要 3 秒、要靠偵測，手和前臂最後才走，看起來像卡住）。關鏡頭是直接收掉。
- 預覽 `python3 test/armor_offline.py <夾> leave`；測試在 `test/armor.test.mjs`。**待使用者實測：真人拍手的收音靈敏度、裝甲跟手。**

## 0.22.0：極光之門（傳送門）
- 反應 `aurora-gate`（asset 極光之門，priority 4，人物類）＝`circleDraw`（fastHands；一手食指＋中指伸直停住，另一手食指尖同方向繞 ≥1 圈；用位置追手、容許漏抓 500ms；成立後要停 500ms 才能再算）× 效果 `auroraGate`（toggle、segmentation：開門 → 橫條往門中心吸 → 關門 → 隱形；再做一次從門裡出來）。內建音 gateOpen／gateBack。
- 門：直立尖葉形、青綠／藍／紫極光。人用 `scene.core` 切（背景壓暗時擴大的遮罩會變一圈灰邊）。
- 預覽 `python3 test/vanish_offline.py <夾> aurora-gate`，測試在 `test/new-gestures.test.mjs`。**待使用者實測：畫圈的抓取率、會不會跟別的手勢互搶。**

## 0.23.0：自訂特效重做（不會不見、不用錄、可以分享）
- **真正的大 bug**：手的門檻 near／far 以前掛在 `tpl.hands` 陣列的屬性上，chrome.storage／JSON 會丟掉 → 擴充版用手的自訂動作存檔後分數 NaN、永遠不觸發（網站版用 IndexedDB 沒事，單元測試沒過存檔也沒抓到）。現在放 `tpl.handsRange`；舊模板用 HANDS_FALLBACK 補。**要存進 storage 的東西一律只用純物件，測試要過一次 JSON。**
- 另一個不見的原因：設定頁用計數器略過自己的 onChanged，內容沒變時不會通知 → 漏接更新 → 之後用舊資料蓋掉自訂動作。改成 `stamp()`／`isMine()`（settings.js）；新的寫入頁面都要用它，不是設定頁寫的要 `delete s._by`。試鏡頁 save 排隊執行。
- 現成手勢 `lib/preset-gestures.js`（比讚、倒讚、YA、比三、張開、握拳）：`tpl = {preset, uses, handCount}`，看手指伸直不比對模板；加新手勢＝PRESETS 加一筆＋read() 加一個分數。比 YA 只有一隻手入鏡時才算（兩手 YA＝放煙火、另一手畫圈＝極光之門）。**只用合成關鍵點測過，待使用者實測。**
- 特效包 `lib/pack.js`：makePack／readPack（別人給的檔案，逐欄檢查）／addItems／mergeBackup。匯入鈕或把 .json 拖到頁面任何地方；備份檔也能匯入。
- 存檔資料夾：選到有舊存檔的資料夾＝合併（不再問要蓋哪邊）；開頁時瀏覽器是空的就自動找回，不會拿空的蓋掉備份；少了特效時先留 `reaction-cam-存檔-上一份.json`。測試可以用 `navigator.storage.getDirectory()` 的子資料夾頂替 showDirectoryPicker。
- 第一次安裝自動開試鏡頁（background.js）。測試 `node test/custom-pack.test.mjs`。

## 0.24.0：GIF／WebP 會動
- `src/lib/animated-image.js`：上傳用 `importImage()`（會動的保留原檔、上限 5MB，其他縮圖），載入用 `loadImageAsset()`，用 WebCodecs ImageDecoder 邊播邊解（最多留三格，不一次全解，省記憶體）。引擎 render 用 `frameOf()` 換成當下那一格，**效果程式不用改**，拿到的一樣是 ImageBitmap。沒有 ImageDecoder 的瀏覽器退回第一格。
- 測試 `python3 test/gif_test.py dist-test`（真的 Chromium＋擴充：上傳、播放、重播、靜態圖）。

## 0.25.0：Meet 控制台（小圓鈕）＋效果器
- `src/page/dock.js`：Meet 畫面旁的小圓鈕（可拖，位置存 `settings.dockPos`），外觀照試鏡頁。勾勾＝手勢開關、點卡片＝`engine.fire()` 直接播；持續型效果（`continuous`）要跟著手，只能開關，點了顯示怎麼比。試鏡頁（data-rc-no-debug）不顯示。`showDock` 可關；除錯面板 `showDebug` 新安裝預設關，從控制台「進階面板」開。
- 分類、圖示、類別總開關抽到 `src/lib/categories.js`，試鏡頁和控制台共用。**新反應要放哪一類、用什麼圖示改這裡。**
- 效果器 `src/board/`（index.js 清單、shots.js 特效、filters.js 濾鏡、sounds.js 合成音）＋ `src/page/board.js`（引擎裡獨立一層 `engine.board`，不佔 active、可以疊）＋ `src/page/board-ui.js`（按鈕，控制台與試鏡頁共用）。管線改看 `engine.needsDraw()`。素材檔走 `settings.boardFiles`（withBundled 補上，不寫進 storage）。
- 濾鏡只用 canvas 內建 filter／混色，不逐點算。做輪廓時邊緣要先用自己墊底，不然畫面最外圈會有一條線。
- 測試 `node test/board.test.mjs`。**待使用者在真的 Meet 實測：圓鈕位置、靜音提示、濾鏡一直開著的流暢度。**

## 0.26.0：我的最愛、快捷鍵、組合鍵
- `src/page/quick.js`（控制台和試鏡頁共用）：每個能按的東西有代號 r:／s:／x:／f:／c:。`settings.favs`＝代號清單（順序＝Alt+1～6，看 ev.code，capture 搶在 Meet 前面；帶 Shift 的不處理）；找不到或要用手比的自動跳過。滑到小圓鈕出現最愛列（`.strip`），面板沒開時的提示用 `.toast`。
- 組合鍵 `{id, icon, name, parts:[{ref, at}]}`：內建在 `src/board/index.js` COMBOS，自己組的在 `settings.combos`（備份合併 pack.js mergeBackup 也會補）；`board.combo()` 用計時器放晚一點的零件，stopAll 會取消。**換掉「鼓聲滾動」的聲音檔時，「揭曉」撒彩帶的時間點（2680ms）不會跟著變。**
- 測試都在 `test/board.test.mjs`。

## 0.27.0：試鏡頁新版面（資料夾標籤＋鏡頭固定）
- 使用者要求參考 Pinterest／Dribbble 改善 UI。寬 ≥1080：左邊動作資料夾（自己捲動）、右邊鏡頭固定；點卡片只換左欄，鏡頭不動。更窄就照舊上下排。樣式在 preview.css 最下面「0.27.0」段（蓋過前面的舊規則）。
- 類別箭頭＋圓點換成 `#tabs` 標籤（`goCat(i)`，←→ 鍵照舊），名稱用 categories.js 的 `tab` 欄位，顏色 `--c-類別`；新增類別要同時補 `tab`、`--c-*`、`.t-*`、`body.cat-*`。
- 沒圖片的卡片：emoji 後面用 mask 剪的色塊（--shape／--blob），不用黃色塊（黃 emoji 會看不見）。Meet 控制台（dock.js）還是舊外觀。
- 0.27.1：寬螢幕可以收合左邊清單（`#side`、html class `side-closed`，記在 localStorage `rc-side`）：首頁剩直的標籤（點了就展開並切過去），設定頁則整欄藏起來。
