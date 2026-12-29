# 能力目錄（自動生成，勿手改：node scripts/catalog.mjs）

## 觸發器 detectors/

| name | 需要 | 說明 | 參數 |
| --- | --- | --- | --- |
| oneBrowRaise | face | 只挑一邊眉毛（另一邊不動） | `geoFull`：眉毛抬高多少（相對兩眼距離）算滿分，預設 0.06；`blendFull`：表情係數左右差多少算滿分，預設 0.35；`eyeFull`：兩眼開合差多少（相對兩眼距離）算滿分，預設 0.03 |
| mouthOpen | face | 嘴巴張開（驚訝、尖叫） | `full`：jawOpen 到多少算滿分，預設 0.35 |
| smile | face | 笑（嘴角上揚） | `full`：左右嘴角平均到多少算滿分，預設 0.5 |
| handsOnHead | hands | 雙手放在頭上（抱頭） | `minHands`：要幾隻手才算滿分，預設 2；`oneHand`：只抓到一隻手時最高分，預設 0.75 |
| pointingUp | hands | 食指朝上、其他手指收起 |  |
| handToEar | hands | 一隻手張開放在耳朵旁邊（在聽） | `near`：離耳朵多近（幾個臉長）算滿分，預設 0.35；0.7 以外為 0 |
| shaka | hands | 🤙 拇指＋小指伸出，其他三指收起 |  |
| handsUp | hands | 雙手張開舉在頭兩側（離頭有段距離） | `minHands`：至少幾隻手，預設 2 |
| headTiltUp | face | 頭往後仰、臉朝上 | `full`：鼻眼距離少多少（相對兩眼距離）算滿分，預設 0.15 |
| laugh | face | 大笑：嘴巴張開而且嘴角上揚 | `openFull`：jawOpen 滿分，預設 0.3；`smileFull`：嘴角平均滿分，預設 0.35 |
| pointAtSelf | hands | 食指指著自己（臉或胸口） |  |
| fistPunch | hands | 握拳朝鏡頭推出去（拳頭變大） | `near`：手掌大小 ÷ 臉長到多少算滿分，預設 0.75 |
| snap | hands | 彈響指：拇指捏中指 → 聽到「啪」（或鬆開） | `window`：捏住之後多久內聽到「啪」都算（毫秒），預設 1500；`latch`：成立後分數維持多久（毫秒），預設 600 |
| twoFingersForehead | hands | 食指＋中指併攏點額頭（瞬間移動手勢）；放上去才算一次 | `latch`：放上去之後多久內算成立（毫秒），預設 1200；之後要放下再放上去 |
| kamehameha | hands | 龜派氣功：一手在上、一手在下捧球＝集氣；兩手腕靠攏掌心相對往前推＝發射（info.push） | `window`：集氣姿勢放掉後多久內換成發射姿勢還算（毫秒），預設 1500 |
| thumbBlow | hands | 三檔：大拇指放嘴巴吹氣（四指握拳）；吹夠久後拇指離開嘴巴＝info.push（拳頭變大） | `minBlow`：至少吹多久，拇指離開才算（毫秒），預設 600；`window`：吹氣停下後多久內離開嘴巴還算（毫秒），預設 1200 |
| spiderWeb | hands | 蜘蛛人手勢（食指＋小指伸直、中間兩指彎）揮一下＝往揮的方向射出蜘蛛絲（info.shot） | `swing`：揮多遠才算（幾個手掌長，0.35 秒內），預設 1.3；`gap`：兩發之間至少隔多久（毫秒），預設 350；`push`：往鏡頭推：手掌變大幾倍才算（0.35 秒內），預設 1.35 |
| fingerGun | hands | 手槍手勢（食指／拇指伸直、其他三指彎）往上一翹＝開槍（info.shot：槍口位置與方向） | `prepareMs`：L 形預備時間（毫秒），預設 140；`flick`：槍管往上抬幾度才算開槍（0.35 秒內），預設 12；`gap`：兩槍之間至少隔多久（毫秒），預設 150 |
| mouthClosed | face | 嘴巴閉著（不能張嘴） | `closed`：jawOpen 低於多少算滿分，預設 0.08；`open`：jawOpen 到多少就算張嘴（0 分），預設 0.22 |
| handsBehindHead | pose | 雙手抱在頭後面（手肘張開抬高、手腕在頭旁邊），用身體姿勢模型 | `near`：手腕離頭中心多近（幾個肩寬）算滿分，預設 0.7；1.0 以外為 0 |
| handsNotInFront | hands | 看得到的手都貼在頭邊（不在臉前面、下巴以下、離頭很遠或舉很高）；沒看到手＝滿分 |  |
| fingerFrame | hands | 兩手拇指、食指尖互碰後拉開＝用四個指尖框出四邊形（info.quad）；拇指捏食指或手放開＝結束 | `touch`：開始時指尖要多近（幾個手掌長）才算互碰，預設 0.4；`lostMs`：框跑掉多久就要重新互碰才能再開始（毫秒），預設 600 |
| handsOverlapBack | hands | 雙手交疊、手背朝鏡頭（手指伸直）；兩隻手都看到時掌心要疊在一起；反應設定 needBack 關掉就不看手背 |  |
| wristsTogether | pose | 兩隻手腕靠在一起、放在胸前（不在臉上、不舉高），用身體姿勢模型 | `near`：兩手腕多近（幾個肩寬）算滿分，預設 0.45；`far`：多遠以外為 0（幾個肩寬），預設 near + 0.3 |
| clawFlick | hands | 握拳停住一下再往下快速甩＝伸出金屬爪（一直留在手上）；爪子伸出時，握拳停住→往下甩→彈回＝收回（info.push；揮爪不會誤收） | `swing`：往下甩多遠才算（幾個手掌長，0.3 秒內），預設 0.9；`gap`：兩次切換之間至少隔多久（毫秒），預設 700 |
| okBubble | hands | 吹泡泡：比 OK＝圈圈裡出現泡泡膜；嘴巴靠近鼓嘴吹氣＝泡泡變大；嘴巴離開／圈圈合起來＝放出去（info.release） | `growMs`：吹多久泡泡長到最大（毫秒），預設 3000；`lifeMs`：泡泡放出去後最多飄多久（毫秒），預設 9000；這段時間內效果不會結束（才戳得破）；`minBlow`：至少吹多久才會放出泡泡（毫秒），預設 250 |
| armsCircle | pose | 雙手在頭上圍成大圈（比 O），用身體姿勢模型；有抓到手時手部模型也幫忙判斷 | `close`：兩手腕多近（幾個肩寬）算滿分，預設 0.7；close + 0.5 以外為 0 |
| armsCross | pose | 雙手前臂在胸前交叉成 X（比叉叉），用身體姿勢模型；雙手抱胸不算 | `cross`：手腕交叉多少（幾個肩寬）算滿分，預設 0.12 |
| headBonk | hands | 手從頭上快速往下敲到頭頂（拳頭、手掌都可以），敲到停住才算；成立後分數維持 latch 毫秒 | `drop`：0.35 秒內至少往下多少（幾個臉長），預設 0.35；`latch`：成立後分數維持多久（毫秒），預設 2500 |
| crossSign | hands | 結十字印（兩手食指交叉成十字，中指一起伸也可以）；結一次算一次，要放開再結才會再觸發 | `latch`：結好之後多久內算成立（毫秒），預設 1200；之後要放開再結一次 |
| poseReady | pose | 輔助用：永遠 1 分，讓同一個反應的手部觸發器可以讀身體姿勢模型 | — |
| customPose | hands | 自訂動作：跟錄好的姿勢模板比對（手形＋手的位置、表情、身體） | `tpl`：錄製時產生的模板 |
| deathBall | hands | 死亡球：單手食指朝上舉過頭＝集氣；手用力一甩＝往甩的方向丟出去（往鏡頭推＝丟向螢幕）（info.push、info.aim） | `swing`：甩多遠才算丟出去（幾個手掌長，0.35 秒內），預設 1.4；`grow`：往鏡頭丟：0.35 秒內手掌變大幾倍，預設 1.35；`window`：食指放下後多久內甩出去還算（毫秒），預設 800 |
| spiritBomb | hands | 元氣彈：雙手張開高舉過頭（明顯比頭頂高、兩手分開）＝集氣；兩手一起用力往下揮＝砸向螢幕（只有往下揮才算，info.push、info.aim）；手超出畫面時用身體姿勢備援（反應要加 poseReady） | `swing`：揮多遠才算丟出去（幾個手掌長，0.4 秒內），預設 1.5；`window`：手放下後多久內揮出去還算（毫秒），預設 900 |
| summonHammer | hands | 召喚雷神之鎚：手臂伸出去、手掌正面張開停住 hold 毫秒＝鎚子飛過來握在手上；往下揮＝雷擊（info.strike）；舉過頭停 2 秒＝集雷（info.charged），再往下揮＝大雷擊；頭頂畫圈＝甩鎚（info.spinning），甩著張手＝丟出去打鏡頭再飛回來（info.throw）；握拳後張開停住＝放開（info.push） | `hold`：手掌張開要停多久才召喚（毫秒），預設 2000；`swing`：雷擊：0.45 秒內往下揮多遠（幾個手掌長），預設 0.9；`gap`：兩次雷擊之間至少隔多久（毫秒），預設 900；`lostMs`：握著時手不見多久就算放掉（毫秒），預設 1500；`releaseMs`：握拳之後張開手停多久算放開（毫秒），預設 700；`chargeHold`：舉高停多久開始集雷（毫秒），預設 1200；舉越久畫面越暗、雷越多（info.chargeMs） |
| doubleV | hands | 雙手比 YA（✌️✌️）：兩隻手都是食指＋中指張開成 V、無名指和小指收起；兩手要分開 |  |
| circleDraw | hands | 一手比兩指停住、另一手畫圈（同一個方向約一圈）；成立後要停一下才能再觸發 | `turns`：要畫幾圈，預設 1；`restMs`：再次觸發前要停多久，預設 500 |

## 效果 effects/

| name | 說明 | 參數 |
| --- | --- | --- |
| popupImage | 圖片彈出蓋滿畫面＋震動，最後淡出 | `durationMs`：總長度，預設 2200；`shake`：震動強度 0~2，預設 1；`cover`：預設顯示方式："cover" 蓋滿（會裁切）或 "contain" 完整顯示；使用者在設定頁調整過就以設定為準 |
| dust | 化成灰消失（第一次觸發）／從灰聚回來（第二次觸發）；中間一直隱形 | `spreadMs`：從開始碎到全身碎完要多久，預設 2000；`backMs`：回來時從開始聚到拼完要多久，預設 1600；`wind`：粒子被吹走的力道 0.5~2，預設 1 |
| teleport | 瞬間移動：線條往下刷、人變輪廓後快速消失（第一次觸發）／從輪廓閃回來（第二次觸發） | `outMs`：消失要多久，預設 700；`inMs`：回來要多久，預設 600 |
| kamehameha | 龜派氣功：集氣時兩掌間藍色能量球變大、粒子吸入、畫面微震；往前推→飛到畫面中央爆炸（越久越大）；手放開→縮小取消 | `chargeMs`：集氣多久到最大，預設 3000；`fireMs`：發射＋爆炸要多久（最大能量時），預設 2200；`cancelMs`：取消時縮小要多久，預設 500 |
| gearThird | 三檔：吹氣時臉頰鼓起來、手慢慢脹大；拇指離開嘴巴 → 拳頭維持巨大、跟著手移動，往鏡頭打會「打到螢幕」爆炸；時間到或手張開就噴蒸氣縮回 | `blowMs`：吹氣多久手臂脹到最大，預設 4000（吹越久越大；拇指離開後維持當下的大小）；`bigMs`：拇指離開後維持多久（含縮回），預設 9000；`scale`：手臂最大放大幾倍，預設 4.5；`cancelMs`：沒吹夠就放掉時，臉頰消下去要多久，預設 400；`punchGrow`：拳頭 0.35 秒內變大幾倍算「往鏡頭打」，預設 1.3 |
| spiderWeb | 蜘蛛絲：比蜘蛛人手勢揮一下，往揮的方向射出蜘蛛絲，落點張開蜘蛛網，停一下再慢慢淡掉；手勢比著可以一直連發 | `shootMs`：絲飛出去要多久，預設 160；`stayMs`：網停留多久才開始淡掉，預設 2000；`fadeMs`：淡掉要多久，預設 1500；`webSize`：網的大小（畫面高度的幾倍），預設 0.13 |
| fingerGun | 手槍開槍：比手槍手勢往上一翹，槍口噴出火光與火花、冒煙，槍口前方留下彈孔，停一下再淡掉；手勢比著可以一直連發 | `stayMs`：彈孔停留多久才開始淡掉，預設 3000；`fadeMs`：彈孔淡掉要多久，預設 1000；`holeSize`：彈孔大小（畫面高度的幾倍），預設 0.09 |
| floatUp | 圖片在畫面裡慢慢往上飄到定點停住、輕輕浮動，最後淡出（可配背景音樂） | `durationMs`：總長度，預設 6000（matchSound 且有音樂時改用音樂長度）；`matchSound`：true＝有上傳音樂時，圖片停留到音樂播完（3～30 秒），預設 true；`size`：圖片大小（畫面的幾倍），預設 0.55；`fromY`：一開始的位置（圖片中心在畫面高度的幾成），預設 0.72；`toY`：飄到的定點（畫面高度的幾成），預設 0.42；`riseMs`：飄到定點要多久，預設 1800 |
| otherWorld | 異世界之框：兩手四個指尖圍成的四邊形裡變成另一種色調（背景藍、人變紅），邊緣白線，框跟著手指；手指捏起來或手放開就淡掉 | `look`：框內背景的濾鏡（CSS filter 字串），預設 偏藍冷色；`lookPerson`：框內人身上的濾鏡（CSS filter 字串），預設 偏紅暖色；`lineWidth`：白線粗細（畫面高度的幾倍），預設 0.005；`fadeMs`：結束時框和顏色淡掉要多久，預設 280；`cancelMs`：結束時螢光粒子散完要多久，預設 1200 |
| claws | 金屬爪：握拳往下甩一下，指節間伸出三片金屬爪、一直黏在手上跟著拳頭轉；揮動時爪尖噴火花、劃過的地方留下一下子的刀痕；再甩一下收回 | `clawLen`：爪子長度（幾個手掌長），預設 1.45；`outMs`：伸出來要多久，預設 150；`inMs`：收回去要多久，預設 200；`leadMs`：往前預測多久，補償偵測延遲（毫秒），預設 32；爪子落後手就調大，會超過手就調小；`lostMs`：偵測暫時抓不到手時，爪子留著多久（毫秒），預設 420；`minTravel`：一刀至少劃多遠才出聲（畫面高的幾倍），預設 0.12；`stab`：往鏡頭刺穿螢幕：true 開、false 關，預設 false（0.10.3 使用者：太容易觸發，先關掉）；`stabGrow`：往鏡頭刺：0.3 秒內手掌變大幾倍才算，預設 1.3；`holeMs`：刺穿的洞留多久（毫秒），預設 1600；`slashSpeed`：爪尖每秒移動幾個畫面高才算「揮」（出現火花、刀痕），預設 1.4；`markMs`：刀痕停留多久，預設 450 |
| bubble | 吹泡泡：比 OK 圈圈裡出現泡泡膜，靠近嘴巴吹氣泡泡越吹越大，嘴巴離開或圈圈合起來泡泡就飄走；手指戳到會破掉 | `minR`：最小的泡泡半徑（畫面高的幾倍），預設 0.05；`maxR`：吹到最久時的泡泡半徑（畫面高的幾倍），預設 0.17；`lifeMs`：泡泡最多飄多久（毫秒），預設 9000（要跟觸發器的 lifeMs 一樣）；`rise`：往上浮的速度（每秒幾個畫面高），預設 0.06 |
| neonMark | 螢光 O／X：畫面中間一筆畫出霓虹 O 或 X，噴出螢光粒子，畫面四邊亮起同色光暈 | `mark`："O" 或 "X"；`color`：主色 [r, g, b]，預設 O 螢光綠、X 螢光紅；`durationMs`：總長度，預設 2000；`size`：符號大小（畫面高的幾倍），預設 0.62 |
| headSquash | 敲頭 → 頭被壓扁：頭頂往下壓、左右撐寬，冒出腫包和繞圈的星星，過一下像彈簧一樣彈回來 | `squash`：壓扁到原本高度的幾倍，預設 0.52；`squashMs`：壓扁維持多久才彈回來（毫秒），預設 1500；`bump`：腫包大小 0～1.5，預設 1（0＝不要腫包）；`cancelMs`：結束時星星淡掉要多久，預設 250 |
| shadowClone | 影分身：結十字印，兩旁冒出跟著你動的分身，連續的煙帶纏繞著分身捲起來；再結一次印，分身冒煙消失 | `count`：分身幾個：2 或 4，預設 2；`spread`：分身離你多遠（人寬的幾倍），預設 0.9；`lag`：每個分身慢多少跟上（毫秒），預設 100；`outMs`：分身出現要多久，預設 700；`inMs`：分身消失要多久，預設 700 |
| customShow | 自訂動作的呈現方式：popup 彈出、full 全螢幕、fly 從旁邊飛進來、follow 跟著手 | `mode`：popup / full / fly / follow；`durationMs`：長度，預設 2200；`size`：圖片大小（畫面高的幾倍），預設 0.6；`side`：fly 從哪邊來：left / right / bottom；`label`：沒有圖片時顯示的文字 |
| deathBall | 死亡球：食指舉過頭，指尖上方集出越來越大的洋紅色發光能量球（照亮整個畫面、電弧、電漿流動）；手一甩就往那個方向丟出去爆炸，往鏡頭推就砸向螢幕；手放下沒甩→縮小散掉 | `chargeMs`：集氣多久長到最大，預設 7000；`maxR`：最大的球半徑（畫面高的幾倍），預設 0.42；`flyMs`：飛出去要多久（最大的球），預設 600；小球比較快；`boomMs`：爆炸多久，預設 2000；`cancelMs`：取消時散掉要多久，預設 500 |
| spiritBomb | 元氣彈：雙手高舉過頭，頭上集出越來越大的藍白色發光能量球；四面八方（尤其從下面）飛來發亮的晶點被吸進球裡、集中線指向球，球越大越多；兩手往下揮＝砸向螢幕、往旁邊揮＝往那邊丟出去爆炸；手放下沒揮→縮小散掉 | `chargeMs`：集氣多久長到最大，預設 8000；`maxR`：最大的球半徑（畫面高的幾倍），預設 0.85（直徑比畫面還高）；`flyMs`：飛出去要多久（最大的球），預設 700；小球比較快；`boomMs`：爆炸多久，預設 2200；`cancelMs`：取消時散掉要多久，預設 600 |
| mjolnir | 雷神之鎚：正面張開手掌停 2 秒，鎚子從畫面外飛過來握到手上（3D 模型，握柄藏在拳頭裡）；握著時鎚頭偶爾竄電，用力往下揮＝天上劈下雷擊；舉過頭停 2 秒＝集雷（閃電一直劈在鎚子上），再往下揮＝大雷擊；頭頂畫圈＝鎚子水平甩圈越甩越快，甩著張手＝飛向鏡頭砸一下再飛回來；握拳後張開手或手離開畫面＝鎚子掉下去 | `size`：鎚子全長（幾個手掌長），預設 3.8（0.15.1 使用者：太小像玩具）；`maxLen`：鎚子全長最多幾個畫面高（手很靠近鏡頭時不會大到整支跑出畫面），預設 0.85；`flyMs`：飛過來要多久（毫秒），預設 700；`strikeMs`：一次雷擊多久（毫秒），預設 1500；`dropMs`：放開後掉下去要多久（毫秒），預設 1000；`leadMs`：往前預測多久補偵測延遲（毫秒），預設 32；`throwMs`：丟出去到飛回手上要多久（毫秒），預設 1500 |
| fireworks | 放煙火：畫面變成夜晚，從畫面底部升空一整場 5 秒的煙火秀（菊花、垂柳、星塵、二次爆裂），煙火在你後面的天空綻放，顏色照亮人和房間 | `count`：煙火數量 4～36，預設 18（越多越熱鬧也越吃效能）；`night`：畫面變暗的程度 0～1，預設 0.8；`light`：煙火照亮畫面的強度 0～2，預設 1；`res`：煙火渲染寬度（像素），預設 960（電腦慢可以調低） |
| auroraGate | 極光之門：身後打開尖葉形光門，把人吸進去（第一次觸發）／從門裡回來（第二次觸發） | `openMs`：開門多久，預設 1000；`pullMs`：吸進去多久，預設 1000；`closeMs`：關門多久，預設 700 |

內建合成音效（fallbackSound）：gateOpen、gateBack、palmCharge、palmBlast、bubblePop、snikt、sniktBack、clawSlash、clawStab、thwip、webStick、gunshot、boom、dust、teleport、teleportBack、dustBack、charge、blast、blowUp、boing、neonDing、neonBuzz、bonk、poof、hammerWhoosh、thunderCatch、thunderCharge、thunderStrike、fireworks

## 反應 reactions/

| id | 名稱 | 觸發器 | 效果 | 設定項 |
| --- | --- | --- | --- | --- |
| rock-eyebrow | 挑眉 → 巨石強森 | oneBrowRaise（維持 100ms，冷卻 2500ms） | popupImage | threshold(range)、image(image)、sound(audio) |
| shocked-hands | 抱頭張嘴 → 驚嚇 | handsOnHead ＋ mouthOpen（維持 120ms，冷卻 2500ms） | popupImage | threshold(range)、image(image)、sound(audio) |
| monkey-point | 食指朝上＋笑 → 猴子 | pointingUp ＋ smile（維持 120ms，冷卻 2500ms） | popupImage | threshold(range)、image(image)、sound(audio) |
| ear-listen | 手放耳朵旁 → 在聽 | handToEar（維持 150ms，冷卻 2500ms） | popupImage | threshold(range)、image(image)、sound(audio) |
| shaka-cat | 🤙 手勢 → 酷貓咪 | shaka（維持 150ms，冷卻 2500ms） | popupImage | threshold(range)、image(image)、sound(audio) |
| cinema-hands | 雙手舉高 → Absolute Cinema | handsUp（維持 200ms，冷卻 2500ms） | popupImage | threshold(range)、image(image)、sound(audio) |
| laugh-up | 仰頭大笑 → 奶蛙大笑 | headTiltUp ＋ laugh（維持 150ms，冷卻 2500ms） | popupImage | threshold(range)、image(image)、sound(audio) |
| me-shocked | 指自己＋張嘴 → 我？ | pointAtSelf ＋ mouthOpen（維持 150ms，冷卻 2500ms） | popupImage | threshold(range)、image(image)、sound(audio) |
| punch-scream | 出拳＋尖叫 → 嘲諷貓咪 | fistPunch ＋ mouthOpen（維持 120ms，冷卻 2500ms） | popupImage | threshold(range)、image(image)、sound(audio) |
| snap-vanish | 彈響指 → 化成灰消失／再彈回來 | snap（維持 0ms，冷卻 1500ms） | dust | threshold(range)、needSound(toggle)、sound(audio)、soundBack(audio) |
| teleport-vanish | 兩指點額頭 → 瞬間移動消失／再點一次回來 | twoFingersForehead（維持 100ms，冷卻 1000ms） | teleport | threshold(range)、sound(audio)、soundBack(audio) |
| kamehameha | 雙手上下捧球集氣 → 龜派氣功（手腕靠攏往前推發射） | kamehameha（維持 250ms，冷卻 1500ms） | kamehameha | threshold(range)、sound(audio)、soundFire(audio) |
| gear-third | 大拇指放嘴巴吹氣 → 三檔（拳頭變巨大） | thumbBlow（維持 200ms，冷卻 1500ms） | gearThird | threshold(range)、sound(audio)、soundFire(audio)、soundPunch(audio) |
| spider-web | 蜘蛛人手勢揮一下 → 射出蜘蛛絲 | spiderWeb（維持 0ms，冷卻 300ms） | spiderWeb | threshold(range)、sound(audio)、soundStick(audio) |
| finger-gun | 手槍手勢往上翹 → 開槍（火花＋彈孔） | fingerGun（維持 0ms，冷卻 250ms） | fingerGun | prepareMs(range)、threshold(range)、flick(range)、sound(audio) |
| hands-head-calm | 抱頭閉嘴 → whistle baby | handsBehindHead ＋ handsNotInFront ＋ mouthClosed（維持 400ms，冷卻 2500ms） | floatUp | threshold(range)、image(image)、sound(audio) |
| finger-frame | 拇指食指互碰後拉開 → 異世界之框 | fingerFrame（維持 100ms，冷卻 300ms） | otherWorld | threshold(range) |
| hands-overlap | 雙手交疊手背朝上 → 飄起來＋背景音樂 | handsOverlapBack ＋ wristsTogether（維持 300ms，冷卻 2500ms） | floatUp | threshold(range)、needBack(toggle)、image(image)、sound(audio) |
| claws | 握拳停穩再下甩 → 伸出金屬爪／停穩下甩並彈回收起 | clawFlick（維持 0ms，冷卻 300ms） | claws | prepareMs(range)、swing(range)、clawLen(range)、spread(range)、sound(audio)、soundBack(audio)、soundSlash(audio)、soundStab(audio) |
| bubble | 比 OK 吹氣 → 吹泡泡（戳到會破） | okBubble（維持 150ms，冷卻 300ms） | bubble | threshold(range)、sound(audio) |
| mark-o | 雙手在頭上比大圈 → 螢光 O | armsCircle（維持 250ms，冷卻 1500ms） | neonMark | threshold(range)、sound(audio) |
| mark-x | 雙手在胸前交叉 → 螢光 X | armsCross（維持 250ms，冷卻 1500ms） | neonMark | threshold(range)、sound(audio) |
| head-bonk | 大力敲自己的頭 → 頭被壓扁 | headBonk（維持 0ms，冷卻 600ms） | headSquash | drop(range)、sound(audio)、soundBack(audio) |
| shadow-clone | 兩手食指交叉成十字 → 影分身／再結一次收回 | crossSign ＋ poseReady（維持 200ms，冷卻 800ms） | shadowClone | threshold(range)、sound(audio)、soundBack(audio) |
| death-ball | 食指舉過頭 → 死亡球（越集越大，手一甩丟出去） | deathBall（維持 300ms，冷卻 1500ms） | deathBall | threshold(range)、sound(audio)、soundFire(audio)、soundBoom(audio) |
| spirit-bomb | 雙手高舉過頭 → 元氣彈（越集越大，往下揮丟出去） | spiritBomb ＋ poseReady（維持 500ms，冷卻 1500ms） | spiritBomb | threshold(range)、sound(audio)、soundFire(audio)、soundBoom(audio) |
| mjolnir | 正面張開手掌停 2 秒 → 雷神之鎚飛過來（往下揮＝雷擊、舉高集雷、頭頂畫圈甩鎚） | summonHammer（維持 0ms，冷卻 1200ms） | mjolnir | threshold(range)、hold(range)、swing(range)、sound(audio)、soundCatch(audio)、soundStrike(audio)、soundCharge(audio)、soundThrow(audio) |
| fireworks | 雙手比 YA 停 1 秒 → 放煙火 | doubleV（維持 1000ms，冷卻 1500ms） | fireworks | threshold(range)、sound(audio) |
| aurora-gate | 一手比兩指＋另一手畫圈 → 極光之門把你傳走／再畫一次回來 | circleDraw（維持 0ms，冷卻 1000ms） | auroraGate | threshold(range)、sound(audio)、soundBack(audio) |
