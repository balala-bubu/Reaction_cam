import { armorControls, drawControls } from './armor-controls.js';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { fly, capturePose } from './flight-rig.js';
import { duration, plume, HOLD, advanceFlight } from './flight.js';
import { suitPoses, holdGesture } from './suit-poses.js';
import { doubleClap, clapDistance } from './clap.js';
import { bodyFit, LOOK } from './body-fit.js';
import { makeHand } from './armor-hands.js';
import { jointTrack } from './joint-track.js';
import { EXIT_MS, planExit, exitMatrix, drawExitJet } from './armor-exit.js';
import { palmBlast, drawBlast } from './palm-blast.js';
import { builtinSounds } from '../effects/sounds.js';
// 面罩掀開角度（弧度，約 83°）與掀開後的位移：0.18.3 由 0.8375（48°）加大，面罩要掀到額頭上方
const VISOR_OPEN=1.45, VISOR_LIFT=.1, VISOR_BACK=.03;

const vec = (x,y,z=0) => new T.Vector3(x,y,z);
const angle = (a,b) => Math.atan2(b.y-a.y,b.x-a.x);
const clamp = T.MathUtils.clamp;
const ease = (n) => T.MathUtils.smoothstep(n,0,1);

// Assign each detection once, by wrist proximity in unmirrored camera space.
function matchHands(hands, wrists, width, w, h, center) {
  const candidates=[];
  for(const {pts} of hands || []){
    if(!pts || pts.length<63)continue;
    const points=Array.from({length:21},(_,i)=>vec(pts[i*3]*w,(1-pts[i*3+1])*h,pts[i*3+2]*w));
    if(points.some(p=>!Number.isFinite(p.x+p.y+p.z)))continue;
    const span=points[5].distanceTo(points[17]);
    // 手靠近鏡頭時會比肩膀寬很多（0.18.4 以前超過 0.85 個肩寬就丟掉，手套只好畫在猜的位置）
    if(span<width*.045 || span>width*2.6)continue;
    wrists.forEach((p,i)=>{
      if(!p)return;
      const d=Math.hypot(p.x-points[0].x,p.y-points[0].y);
      if(d<Math.max(width*.38,span*1.2))candidates.push({d,i,points});
    });
    candidates.push({d:Infinity,i:-1,points});
  }
  const result=[];
  for(const {i,points} of candidates.sort((a,b)=>a.d-b.d)){
    if(i>=0){ if(!result[i]&&!result.includes(points))result[i]=points; continue; }
    if(result.includes(points))continue;
    // 身體模型的手腕抓不到或抓錯（特寫時常見）：看手在身體中線哪一邊
    const side=points[0].x>=center.x?0:1;
    if(!result[side])result[side]=points;
  }
  return result;
}

export function mountArmor(video, engine, config) {
  const button=(label,style)=>{
    const el=document.createElement('button');
    el.className=style;
    el.textContent=label;
    return el;
  };
  const start=button('測試觸發','primary');
  const visor=button('開啟面罩','ghost'), launch=button('起飛','ghost');
  const status=document.createElement('div');
  status.className='msg';
  status.setAttribute('role','status');
  visor.hidden=launch.hidden=true;
  let generation=0;
  let renderer, scene, camera, nodes, enabled=false, dressed=false, opened=false;
  let hands3d, liners, overlay;
  let blast=palmBlast(), shots=[], chargeSound={};
  const sounds={}, held=[], body=bodyFit(), apart=clapDistance();
  let frame, seen, raf, previous, progress=0, opening=0, clap, smooth=[];
  const track=jointTrack();
  let leaving=null, posed=[]; // leaving：正在飛走的裝甲；posed：這一格畫的手（起飛走要用）
  let fx, elapsed=null, ready=false;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  launch.disabled=true;
  let anchor, background, person, composite, hinted=-Infinity, recalled=false;
  let takeoff=holdGesture(700), chestPose=holdGesture(300,200), chestGun=palmBlast(), chestShots=[], chestHeld=-Infinity, chestArmed=false;
  function endFlight(){
    elapsed=null; anchor=null; recalled=false; launch.textContent='起飛';
    if(composite)composite.canvas.hidden=true;

  }
  function surface(w,h){
    const canvas=document.createElement('canvas');
    canvas.width=w; canvas.height=h;
    return canvas.getContext('2d');
  }
  launch.onclick=()=>{
    if(elapsed!==null){ if(elapsed>=HOLD-1&&!recalled){recalled=true;launch.disabled=true;} return; }
    if(!dressed || progress<1 || elapsed!==null || !ready)return;
    resetControls();
    const now=performance.now(), source=engine.scene;
    const clean=source.locked?source.plate:source.filled(now);
    if(!source.hasMask(now)||!clean){
      status.textContent='等待去背資料，請先拍背景';
      return;
    }
    const w=video.videoWidth,h=video.videoHeight;
    if(!composite || composite.canvas.width!==w || composite.canvas.height!==h){
      composite?.canvas.remove();
      composite=surface(w,h); background=surface(w,h); person=surface(w,h);
      composite.canvas.className='skeleton armor-layer';
      renderer.domElement.before(composite.canvas);
    }
    background.globalCompositeOperation='copy';
    background.drawImage(clean,0,0,w,h);
    person.globalCompositeOperation='copy';
    person.drawImage(video,0,0,w,h);
    person.globalCompositeOperation='destination-in';
    person.drawImage(source.mask,0,0,w,h);
    anchor=capturePose(nodes);
    elapsed=0;
    launch.disabled=true;
  };
  let controls=armorControls(), interaction;
  function play(name){
    try{
      sounds[name]??=builtinSounds[name](engine.mixer.ensure());
      return engine.mixer.play(sounds[name]);
    }catch(e){console.warn('掌心炮音效播不出來',e);}
  }
  function hush(side){
    try{chargeSound[side]?.stop();}catch{/* 已經播完 */}
    delete chargeSound[side];
  }
  function recoil(){
    if(reduced.matches)return;
    video.parentElement.animate?.([0,7,-6,4,-3,0].map((y,i)=>({translate:`${i%2?-y*.6:y*.5}px ${y}px`,scale:'1.02'})),{duration:260});
  }
  function resetControls(){
    controls=armorControls();
    interaction=null;
    blast=palmBlast(); shots=[]; chestGun=palmBlast(); chestShots=[]; chestHeld=-Infinity; chestArmed=false; takeoff=holdGesture(700);
    for(const side of Object.keys(chargeSound))hush(side);
  }
  function dress() {
    resetControls();
    endFlight(); launch.disabled=true; progress=0; track.reset(); smooth=[];
    dressed=engine.armorDressed=true; // 著裝中：引擎不觸發別的反應（比照雷神 blocksOthers）
    start.textContent='卸裝';
  }
  // 卸裝、取消勾選、整類關閉都走這裡：從現在的位置自己飛出畫面，飛完才真的停。
  // 只看時間不靠偵測，所以人離開鏡頭或辨識停住也不會卡在畫面上。
  function undress() {
    if(leaving)return;
    const w=video.videoWidth,h=video.videoHeight;
    if(!enabled||!dressed||!renderer||renderer.domElement.hidden||!w||!h||!video.srcObject)return stop();
    resetControls(); endFlight();
    dressed=engine.armorDressed=false;
    launch.disabled=start.disabled=true;
    const parts=[];
    for(const [name,{group,mesh,base}] of Object.entries(nodes)){
      if(!group.visible)continue;
      if(group.matrixAutoUpdate)group.updateMatrix();
      const index=name==='LHand'?0:name==='RHand'?1:-1, hand=!mesh.visible&&posed[index];
      const matrix=group.matrix.clone(), size=Math.max(24,matrix.getMaxScaleOnAxis()*.45);
      const center=hand?hand[9].clone():base.clone().applyMatrix4(matrix);
      // 噴射只從手、前臂、小腿、腳和腰部後緣出來（每塊都噴會糊成一片）
      const jet=/Hand|Foot/.test(name)?.18:/Forearm|Shin/.test(name)?.32:name==='Pelvis'?.3:0;
      parts.push({group,matrix,center,size,hand,index,jet});
    }
    liners.visible=false;
    leaving={at:performance.now(),parts:planExit(parts,w,h)};
    status.textContent='裝甲離開中…';
  }
  const toggle=()=>dressed?undress():dress();
  function drawLeaving(now){
    const age=now-leaving.at,w=fx.canvas.width,h=fx.canvas.height;
    if(age>=EXIT_MS||!leaving.parts.length)return stop();
    fx.canvas.hidden=renderer.domElement.hidden=false;
    fx.clearRect(0,0,w,h);
    for(const hand of hands3d)hand.hide();
    for(const p of leaving.parts){
      const move=exitMatrix(p,age);
      if(p.hand)hands3d[p.index].draw(p.hand.map(v=>v.clone().applyMatrix4(move)));
      else {
        p.group.matrixAutoUpdate=false;
        p.group.matrix.copy(p.matrix).premultiply(move);
      }
      drawExitJet(fx,p,age,h,now);
    }
    paint();
  }
  function paint(){
    renderer.render(scene,camera);
    // 抓到的手另外畫一次、清掉深度：手舉到胸前或伸向鏡頭時不會被手臂或胸甲蓋住
    renderer.autoClear=false; renderer.clearDepth(); renderer.render(overlay,camera); renderer.autoClear=true;
  }

  visor.onclick = () => {
    opened = !opened;
    visor.textContent = opened ? '關閉面罩' : '開啟面罩';
  };
  // 預先下載＋解析（相機開啟後閒置時開始），按「測試觸發」時通常已經好了
  let gltfPromise;
  const fetchModel = () => gltfPromise || (gltfPromise = new GLTFLoader().loadAsync('models/ArmorVisor.glb').catch((e) => { gltfPromise = null; throw e; }));
  const prefetch = () => {
    if (renderer || gltfPromise || config().enabled === false) return;
    // 等相機穩定一下再開始（requestIdleCallback 在偵測器忙的時候會被拖很久，不用）
    setTimeout(() => fetchModel().catch(() => {}), 1000);
  };
  video.addEventListener('loadedmetadata', prefetch);
  async function load() {
    const gltf = await fetchModel();
    const gl = new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
    scene = new T.Scene();
    liners=new T.InstancedMesh(new T.SphereGeometry(1,16,12),
      new T.MeshStandardMaterial({color:0x412529,metalness:.65,roughness:.46}),12);
    liners.frustumCulled=false;
    scene.add(liners);
    const env = new RoomEnvironment(), pm = new T.PMREMGenerator(gl);
    scene.environment = pm.fromScene(env).texture;
    scene.environmentIntensity = 1.5;
    env.dispose(); pm.dispose();
    camera = new T.OrthographicCamera(0,1,1,0,.1,10000);
    camera.position.z=5000;
    nodes = {};
    gltf.scene.updateMatrixWorld(true);
    overlay=new T.Scene(); overlay.environment=scene.environment; overlay.environmentIntensity=scene.environmentIntensity;
    hands3d=[1,-1].map(side=>makeHand(overlay,gltf.scene.getObjectByName(side>0?'LHand':'RHand'),side));
    for (const mesh of [...gltf.scene.children]) {
      const group = new T.Group();
      group.add(mesh);
      scene.add(group);
      nodes[mesh.name] = {group,mesh,base:mesh.position.clone()};
    }
    const hole = new T.Mesh(new T.CircleGeometry(1,64),new T.MeshBasicMaterial({colorWrite:false}));
    hole.position.set(0,1.709,.056); hole.scale.set(.072,.105,1); hole.renderOrder=-10;
    nodes.Helmet.group.add(hole); nodes.Helmet.hole=hole;
    gl.domElement.className='skeleton armor-layer';
    gl.domElement.hidden=true;
    video.parentElement.querySelector('.skeleton').after(gl.domElement);
    const layer=document.createElement('canvas');
    layer.className='skeleton armor-layer';
    layer.hidden=true;
    gl.domElement.after(layer);
    fx=layer.getContext('2d');
    renderer=gl;
  }
  function stop() {
    resetControls();
    enabled=dressed=engine.armorPreview=engine.armorDressed=false;
    if(leaving){leaving=null;start.disabled=false;}
    track.reset(); posed=[];
    composite?.canvas.remove();
    composite=background=person=null;
    cancelAnimationFrame(raf);
    if(renderer) renderer.domElement.hidden=true;
    for(const el of [visor,launch]) el.hidden=true;
    endFlight(); ready=false; launch.disabled=true;
    if(fx)fx.canvas.hidden=true;
    body.reset(); frame=null; smooth=[]; progress=opening=0;
    generation++; start.textContent='測試觸發'; status.textContent='';
  }
  clap=doubleClap();
  video.addEventListener('emptied',stop);
  start.onclick=async()=>{
    if(!engine.armorListening){status.textContent='請先勾選鋼鐵人特效';return;}
    if(enabled) return toggle();
    const ticket=generation;
    if(!video.srcObject) {status.textContent='請先開啟鏡頭'; return;}
    start.disabled=true;
    try {
      status.textContent='載入裝甲…';
      if(!renderer) await load();
      if(ticket!==generation)return;
      if(!video.srcObject) return stop();
      enabled=engine.armorPreview=true;
      for(const el of [visor,launch]) el.hidden=false;

      opened=false; visor.textContent='開啟面罩';
      dress(); previous=performance.now();
      raf=requestAnimationFrame(draw);
    } catch(e) {
      stop(); status.textContent='無法載入裝甲，請確認 WebGL 與模型檔'; console.warn(e);
    } finally {start.disabled=false;}
  };
  // 拍手＝看到兩手合起來＋同時聽到「啪」
  function heard(f,w,h,now){
    const d=apart(f,w,h,now), sounds=engine.mixer.canHear?.(now)?engine.mixer.clicks.times:null;
    if(d<1.4)engine.armorAlertUntil=now+1200; // 兩手靠近時手部模型每次都跑，才看得到合掌那一下
    return {d,sounds,hit:clap(d,now,sounds)};
  }
  engine.listeners.add(f=>{
    if(leaving || !enabled && !engine.armorListening) return;
    const now=performance.now();
    if(enabled){frame=f; seen=now;}
    const w=video.videoWidth,h=video.videoHeight;
    // 起飛手勢：著裝完成時起飛；飛走後再做一次＝飛回來
    if(enabled && dressed && progress===1 && w && h && video.srcObject && engine.enabled){
      const g=suitPoses(f,w,h);
      if(takeoff(g.flight,now))launch.onclick();
      // 胸口砲：張開挺胸停 0.3 秒開始集氣，一直張著會連發
      if(chestPose(g.chest,now))chestArmed=true;
      if(g.chest<.35)chestArmed=false;
      if(elapsed===null && chestArmed && g.chest>=.6)chestHeld=now;
    }
    if(elapsed!==null || !video.srcObject || !engine.enabled)return;
    if(!enabled){
      if(start.disabled)return;
      const {d,sounds,hit}=heard(f,w,h,now);
      if(hit){start.click();return;}
      // 還沒著裝時告訴使用者現在看到什麼，才知道為什麼沒反應
      const hint=clap.count?'拍到一下，再拍一下！':clap.silent?'看到合掌了，但沒聽到「啪」，拍大聲一點':Number.isFinite(d)?sounds?'看到雙手了 · 拍手兩下著裝（要拍出聲音）':'看到雙手了 · 拍手兩下著裝（目前聽不到麥克風，只看動作）':'看不到雙手，請讓臉和雙手入鏡，或按「測試觸發」';
      if(now-hinted>(clap.count?0:clap.silent?200:900)){hinted=now;if(status.textContent!==hint)status.textContent=hint;}
      return;
    }
    if(heard(f,w,h,now).hit) return toggle();
    if(dressed && progress===1 && w && h){
      interaction=controls(f,w,h,now);
      if(interaction.tap)visor.click();
      const result=blast(interaction.palms,now,interaction.nearFace);
      shots=result.guns;
      for(const {type,side} of result.events){
        hush(side);
        if(type==='charge')chargeSound[side]=play('palmCharge');
        if(type==='fire'){play('palmBlast');recoil();}
      }
    }
  });

  function draw(now) {
    if(!enabled || !video.srcObject) return stop();
    raf=requestAnimationFrame(draw);
    if(leaving)return drawLeaving(now);
    if(!engine.enabled)return undress();
    const dt=clamp(now-previous,0,100); previous=now;
    const w=video.videoWidth,h=video.videoHeight,canvas=renderer.domElement;
    if(!w||!h||!frame||(now-seen>1500 && elapsed===null)) {
      endFlight();
      fx.canvas.hidden=canvas.hidden=true; launch.disabled=true; status.textContent='等待鏡頭辨識…';return;
    }
    if(canvas.width!==w||canvas.height!==h){
      endFlight();
      fx.canvas.width=w; fx.canvas.height=h;
      renderer.setSize(w,h,false); camera.right=w; camera.top=h; camera.updateProjectionMatrix();smooth=[];track.reset();body.reset();
    }
    if(!fx.canvas.hidden)fx.clearRect(0,0,w,h);
    fx.canvas.hidden=true;
    opening=clamp(opening+(opened?1:-1)*dt/850,0,1);
    for(const hand of hands3d)hand.hide();
    liners.count=0;
    liners.visible=false;
    for(const {group,mesh} of Object.values(nodes)){
      group.visible=false;
      group.matrixAutoUpdate=true;
      mesh.visible=true;
    }
    const unit=body.value?.U||h*.5;
    const point=(i,face=false)=>{
      const src=face?frame.face:frame.pose,a=src?.pts,k=i*(face?3:4),key=face?100+i:i;
      if(a&&(face||a[k+3]>=(track.alive(key,now)?.3:.5)))
        track.observe(key,a[k]*w,(1-a[k+1])*h,src.sampleAt??frame.sampleAt??seen,unit);
      const p=track.read(key,now,dt,unit);
      return p&&vec(p.x,p.y);
    };
    const a=point(234,true),b=point(454,true),nose=point(1,true),eyes=point(168,true);
    let left=point(11),right=point(12);
    const tracked=left&&right&&left.distanceTo(right)>w*.012;
    if(!tracked && a && b){
      const d=a.distanceTo(b),mid=a.clone().lerp(b,.5);
      left=mid.clone().add(vec(1.47*d,-1.35*d));
      right=mid.clone().add(vec(-1.47*d,-1.35*d));
    }
    if(left&&right){track.blend('ls',left,tracked,now);track.blend('rs',right,tracked,now);}
    ready=!!(tracked || (a&&b&&a.distanceTo(b)>1));
    if(ready)progress=clamp(progress+dt/3100,0,1);
    const prepared=engine.scene.hasMask(now) && engine.scene.plate;
    const away=elapsed!==null&&elapsed>=HOLD-1&&!recalled;
    launch.disabled=away?false:!prepared||!ready||progress<1||elapsed!==null||!dressed;
    if(away&&launch.textContent!=='飛回來')launch.textContent='飛回來';
    const pose=frame.pose?.pts, hips=[point(23),point(24)];
    const fit=left&&right ? body.update({left,right,hipL:tracked&&hips[0],hipR:tracked&&hips[1],
      dz:tracked&&pose?(pose[11*4+2]-pose[12*4+2])*w:0, face:a&&b?a.distanceTo(b):0},dt) : null;
    // width＝「正面時應該有的肩寬」，側身也不會變小
    const width=fit?fit.U*.39:0;
    function place(name,anchor,target,scale,rot,delay,side,z=0,yaw=0,pitch=0) {
      const {group}=nodes[name];
      if(side<0)delay+=.035;
      const t=ease((progress-delay)/.34);
      if(t<=0||!(scale>0))return;
      group.visible=true;
      group.rotation.set(pitch,yaw+side*.62*Math.sin(Math.PI*t),rot+side*(1-t)*.55,'ZXY');
      const front=name==='Visor', rest=1-t;
      // Orthographic projection needs explicit magnification for a frontal approach.
      if(front)scale*=1+4*rest*rest;
      group.scale.setScalar(scale);
      group.position.copy(target).sub(anchor.clone().multiplyScalar(scale).applyQuaternion(group.quaternion));
      // Stagger banks, brake near the joint and settle after contact.
      const lower=/Foot|Shin|Thigh|Pelvis/.test(name);
      const bend=(lower?-.23:.17)*h*(1+delay);
      const arc=side?bend*Math.sin(Math.PI*t):0;
      const settle=Math.sin(Math.PI*clamp((t-.78)/.22,0,1));
      group.position.z+=scale*.22*Math.sin(Math.PI*t);

      group.position.x+=side*(w*rest-scale*.023*settle);
      group.position.y+=(side||front?0:h)*rest+arc;
      group.position.z+=z+(front?700*rest:0);
      if(t<1 && dressed){
        fx.canvas.hidden=false;
        const center=nodes[name].base.clone().applyQuaternion(group.quaternion).multiplyScalar(scale).add(group.position);
        if(settle>0 && !reduced.matches){
          fx.save();
          fx.globalAlpha=settle;
          fx.strokeStyle='#ffdf91';
          fx.lineWidth=2;
          for(let i=0;i<9;i++){
            const angle=i*2.4+delay, r=scale*(.04+.08*settle);
            const x=Math.cos(angle)*r,y=Math.sin(angle)*r;
            fx.beginPath();fx.moveTo(center.x+x,h-center.y+y);
            fx.lineTo(center.x+x*1.35,h-center.y+y*1.35);fx.stroke();
          }
          fx.restore();
        }
        const jet=Math.min(w,h)*.19*Math.sin(Math.PI*t);
        if(front){
          for(const s of [-1,1])plume(fx,center.x+s*.06*scale,h-center.y,s>0?0:Math.PI,jet,now);
        }else plume(fx,center.x,h-center.y,side?Math.atan2(bend*Math.PI*Math.cos(Math.PI*t),side*w):-Math.PI/2,jet,now);
      }
    }
    if(ready && width>1){
      const size=config().body/116;
      const mid=left.clone().lerp(right,.5),rot=fit.roll,scale=fit.U*LOOK*size;
      // 軀幹：寬度照肩膀、高度從肩線拉到胯部，側身用轉的
      const wide=fit.wide*size, tall=fit.tall*(fit.hips?1:size);
      const torso=new T.Matrix4().makeTranslation(mid.x,mid.y,0)
        .multiply(new T.Matrix4().makeRotationZ(rot))
        .multiply(new T.Matrix4().makeScale(wide/scale,tall/scale,1))
        .multiply(new T.Matrix4().makeRotationZ(-rot))
        .multiply(new T.Matrix4().makeTranslation(-mid.x,-mid.y,0));
      const onTorso=(x,y)=>vec(x*wide*Math.cos(fit.yaw),y*tall).applyAxisAngle(vec(0,0,1),rot).add(mid);
      for(const name of ['Chest','Abdomen','Back','Neck','Pelvis']){
        place(name,vec(0,1.48),mid,scale,rot,({Chest:.29,Abdomen:.21,Back:.12,Neck:.36,Pelvis:.08})[name],name==='Back'?-1:1,0,fit.yaw);
        const g=nodes[name].group;
        if(!g.visible)continue;
        g.updateMatrix();
        g.matrixAutoUpdate=false;
        g.matrix.premultiply(torso);
      }
      const wrists=[point(15),point(16)];
      const hands=elapsed===null && progress>.43 && now-seen<180
        ? matchHands(frame.hands,wrists,width,w,h,mid) : [];
      for(const [side,id,prefix,shoulder] of [[1,13,'L',left],[-1,14,'R',right]]){
        place(prefix+'Shoulder',vec(.255*side,1.49),shoulder,scale,rot,.32,side,scale*.07,fit.yaw);
        const fallback=(p,x,y)=>p.clone().add(vec(x*side*scale,y*scale));
        const index=id-13, key=600+index;
        // 看不到的關節用猜的；看到↔猜的切換時滑過去，不要跳
        const joint=(name,seen,guess)=>track.blend(prefix+name,seen??guess(),!!seen,now);
        const elbow=joint('elbow',point(id),()=>fallback(shoulder,.12,-.26));
        const raw=hands[index], arm=wrists[index];
        if(raw){
          // 手的位置跟身體一樣往前補延遲；手指形狀（相對手腕）另外平滑
          track.observe(key,raw[0].x,raw[0].y,frame.hands[0]?.sampleAt??frame.sampleAt??seen,unit);
          const at=track.read(key,now,dt,unit), old=smooth[key];
          const root=at?vec(at.x,at.y,raw[0].z):raw[0], k=1-Math.exp(-dt/35);
          smooth[key]=raw.map((p,i)=>{
            const rel=p.clone().sub(raw[0]);
            if(old)rel.lerp(old[i].clone().sub(old[0]),1-k);
            return rel.add(root);
          });
          held[index]={at:now,offset:arm&&smooth[key][0].clone().sub(arm)};
        }else if(smooth[key]){
          // 手部模型偶爾漏一兩格：沿用剛才的手勢、跟著身體的手腕走，手才不會一直閃
          const last=held[index];
          if(elapsed!==null || !last || now-last.at>400)smooth[key]=null;
          else if(arm&&last.offset){
            const move=arm.clone().add(last.offset).sub(smooth[key][0]).setZ(0);
            for(const p of smooth[key])p.add(move);
          }
        }
        const hand=smooth[key];
        const seenWrist=hand?vec(hand[0].x,hand[0].y):wrists[index]?.clone();
        const wrist=track.blend(prefix+'wrist',seenWrist??fallback(elbow,.07,-.25),hand?'hand':!!seenWrist,now);
        const glove=hand?hand[0].distanceTo(hand[9])/.123:0; // 模型手掌長 .123
        function limb(name,a,b,start,end,delay,z=scale*.14,yaw=0,fat=scale){
          if(!a||!b)return;
          let len=a.distanceTo(b);
          if(len<width*.12){ // 手臂伸向鏡頭時畫面上幾乎沒有長度：保留最短長度，不要整塊消失
            const way=len>1?b.clone().sub(a).divideScalar(len):vec(0,-1);
            b=a.clone().addScaledVector(way,len=width*.12);
          }
          if(len>width*2)return; // 真人大腿約 1.2 個肩寬，太嚴整塊會消失
          const size=len/start.distanceTo(end);
          place(prefix+name,start,a,size,angle(a,b)-angle(start,end),delay,side,z,yaw);
          // Stretch along the projected bone only. Keep the proximal pivot fixed.
          const g=nodes[prefix+name].group;
          if(g.visible && progress>=delay+.375){
            const theta=angle(a,b);
            const thickness=clamp(fat/size,.55,4);
            g.updateMatrix();
            g.matrixAutoUpdate=false;
            g.matrix.premultiply(new T.Matrix4().makeTranslation(a.x,a.y,z)
              .multiply(new T.Matrix4().makeRotationZ(theta))
              .multiply(new T.Matrix4().makeScale(1.04,thickness,thickness))
              .multiply(new T.Matrix4().makeRotationZ(-theta))
              .multiply(new T.Matrix4().makeTranslation(-a.x,-a.y,-z)));
          }
        }
        limb('UpperArm',shoulder,elbow,vec(.25*side,1.48),vec(.45*side,1.28),.12,scale*.14,0,Math.max(scale*1.18,glove*.95));
        limb('Forearm',elbow,wrist,vec(.45*side,1.28),vec(.635*side,1.10),0,scale*.14,0,Math.max(scale*1.12,glove*1.08));
        place(prefix+'Hand',vec(.635*side,1.1),wrist,scale,angle(elbow,wrist)-angle(vec(0,0),vec(.185*side,-.18)),.05,side,scale*.14);
        // 抓到手：同一隻模型手改用骨架，手指跟著彎；沒抓到就用原本的姿勢
        if(hand && hands3d[index].ok && nodes[prefix+'Hand'].group.visible && progress>=.43){
          nodes[prefix+'Hand'].mesh.visible=false;
          hands3d[index].draw(posed[index]=hand.map(v=>vec(v.x,v.y,scale*.32-(v.z-hand[0].z))));
          // 掌心的光跟著每格平滑過的手走（偵測一秒只有十幾次）
          const x=(hand[0].x+hand[9].x)/2,y=h-(hand[0].y+hand[9].y)/2;
          for(const p of [...(interaction?.palms||[]),...shots])if(p.side===side)Object.assign(p,{x,y});
        }
        const hip=joint('hip',hips[index]?.clone(),()=>onTorso(.115*side,-.56));
        const knee=joint('knee',point(id+12),()=>fallback(hip,0,-.37));
        const ankle=joint('ankle',point(id+14),()=>fallback(knee,0,-.37));
        const rest=y=>vec(.115*side,y);
        limb('Thigh',hip,knee,rest(.92),rest(.55),.14,scale*.02,fit.yaw);
        limb('Shin',knee,ankle,rest(.55),rest(.18),.07,scale*.02,fit.yaw);
        place(prefix+'Foot',rest(.18),ankle,scale,0,.02,side,0,fit.yaw);
        // Recessed joint liners bridge the tracked hips and shoulders to the rigid torso.
        function liner(p,r,z,first,second,delay,local){
          if(elapsed!==null || progress<delay+.34+(side<0?.035:0) ||
             !nodes[first==='Pelvis'?first:prefix+first].group.visible || !nodes[prefix+second].group.visible)return;
          const end=local ? onTorso(local.x,local.y) : p;
          const span=end.distanceTo(p);
          if(span>width*.48)return;
          const part=new T.Object3D();
          part.position.copy(p).lerp(end,.5);
          part.position.z=z*scale;
          part.rotation.z=angle(p,end);
          part.scale.set(span*.5+r*scale,r*scale,r*scale*.76);
          part.updateMatrix();
          liners.setMatrixAt(liners.count++,part.matrix);
          liners.visible=true;
          liners.instanceMatrix.needsUpdate=true;
        }
        liner(shoulder,.069,.055,'Shoulder','UpperArm',.32,vec(.25*side,0));
        liner(elbow,.052,.105,'UpperArm','Forearm',.12);
        liner(wrist,.042,.115,'Forearm','Hand',.05);
        liner(hip,.078,-.07,'Pelvis','Thigh',.14,vec(.115*side,-.56));
        liner(knee,.06,-.03,'Thigh','Shin',.14);
        liner(ankle,.045,-.06,'Shin','Foot',.07);
      }
      if(!(a&&b&&nose&&eyes&&a.distanceTo(b)>1)){
        // 離遠時臉部模型會抓不到：改用身體模型的兩耳定位，大小跟有抓到臉時一致
        const ears=[point(7),point(8)], size=fit.U*config().head/110;
        const spot=ears[0]&&ears[1]?ears[0].clone().lerp(ears[1],.5):onTorso(0,.23);
        for(const n of ['Helmet','Visor'])place(n,vec(0,1.71,.025),spot,size,rot,n==='Helmet'?.41:.66,0,size*.14,fit.yaw);
      }
    }
    if(a&&b&&nose&&eyes&&a.distanceTo(b)>1){
      const d=a.distanceTo(b),center=a.clone().lerp(b,.5),roll=angle(a,b);
      const yaw=clamp((nose.x-center.x)/d*1.7,-.75,.75);
      const pitch=clamp(((eyes.y-nose.y)/d-.21)*2.4,-.55,.55);
      const size=d/.17*config().head/100/Math.max(.84,Math.cos(yaw));
      for(const n of ['Helmet','Visor'])place(n,vec(0,1.71,.025),center,size,roll,n==='Helmet'?.41:.66,0,size*.14,yaw,pitch);
    }
    {
      const {mesh,base}=nodes.Visor,u=ease(opening),pivot=vec(0,1.718153,.103771);
      mesh.rotation.x=-VISOR_OPEN*u;
      mesh.position.copy(base).sub(pivot).applyQuaternion(mesh.quaternion).add(pivot);
      mesh.position.y+=VISOR_LIFT*u; mesh.position.z+=VISOR_BACK*u+.022*Math.sin(u*Math.PI);
      nodes.Helmet.hole.visible=u>.12;
    }
    if(elapsed!==null){
      fx.canvas.hidden=false;
      const f=fly(nodes,fx,elapsed,w,h,reduced.matches,anchor);
      const layer=composite.canvas;
      layer.hidden=false;
      composite.globalCompositeOperation='copy';
      composite.drawImage(background.canvas,0,0);
      composite.globalCompositeOperation='source-over';
      if(elapsed<1000)composite.drawImage(person.canvas,0,f.y);
      layer.style.opacity=String(1-ease((elapsed-duration+440)/440));
      layer.style.translate=f.dx||f.dy ? [f.dx+'px',f.dy+'px'].join(' ') : '';
      if(elapsed>=duration)endFlight();
      else elapsed=advanceFlight(elapsed,dt,recalled);
    }
    if(interaction && ready && elapsed===null && dressed && progress===1){
      drawControls(fx,interaction,now,!opened && opening===0,reduced.matches);
      // 胸口砲：反應爐（模型座標 0,1.446,.15）跟著胸甲走
      const chest=nodes.Chest.group;
      if(chest.visible){
        chest.updateMatrixWorld();
        const c=vec(0,1.446,.15).applyMatrix4(chest.matrixWorld), edge=vec(.045,1.446,.15).applyMatrix4(chest.matrixWorld);
        const r=Math.max(8,c.distanceTo(edge))*2.4;
        const out=chestGun(now-chestHeld<250?[{side:'chest',x:c.x,y:h-c.y,r,dx:0,dy:0}]:[],now);
        chestShots=out.guns;
        for(const g of chestShots)Object.assign(g,{x:c.x,y:h-c.y,r});
        for(const {type} of out.events){
          hush('chest');
          if(type==='charge')chargeSound.chest=play('palmCharge');
          if(type==='fire'){play('palmBlast');recoil();}
        }
      }
      drawBlast(fx,[...shots,...chestShots],now,reduced.matches);
    }
    canvas.hidden=progress===0;
    status.textContent=elapsed!==null&&elapsed>=HOLD-1&&!recalled?'飛走了 · 再做一次起飛動作（或按「飛回來」）召回':dressed && progress===1 && !prepared && elapsed===null?'正在準備去背，建議先拍背景':interaction?.show?'裝甲展示中 · 放下雙手退出':tracked?'拍手兩下切換著裝 · 著裝完成可起飛':ready?'依臉部估算身體位置，請讓雙肩入鏡':'請讓臉部或雙肩入鏡';
    if(!canvas.hidden)paint();
  }
  return {start,visor,launch,status,sync(){
    const on=config().enabled!==false;
    if(!on && engine.armorListening){if(dressed)undress();else if(!leaving)stop();}
    if(on && !engine.armorListening)status.textContent='';
    engine.armorListening=on;
    engine.syncListen?.(); // 拍手要聽聲音
  }};
}
