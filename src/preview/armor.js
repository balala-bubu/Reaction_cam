import { armorControls, drawControls } from './armor-controls.js';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { fly } from './flight-rig.js';
import { duration, plume } from './flight.js';
import { doubleClap } from './clap.js';

const vec = (x,y,z=0) => new T.Vector3(x,y,z);
const angle = (a,b) => Math.atan2(b.y-a.y,b.x-a.x);
const clamp = T.MathUtils.clamp;
const ease = (n) => T.MathUtils.smoothstep(n,0,1);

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
  let frame, seen, raf, previous, progress=0, opening=0, clap, smooth=[];
  let fx, elapsed=null, ready=false;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  launch.disabled=true;
  launch.onclick=()=>{
    if(!dressed || progress<1 || elapsed!==null || !ready)return;
    resetControls();
    elapsed=0;
    launch.disabled=true;
  };
  let controls=armorControls(), interaction;
  function resetControls(){
    controls=armorControls();
    interaction=null;
  }
  function toggle() {
    resetControls();
    video.style.translate=""; elapsed=null; launch.disabled=true; dressed = !dressed;
    start.textContent=dressed?'卸裝':'測試觸發';
  }

  visor.onclick = () => {
    opened = !opened;
    visor.textContent = opened ? '關閉面罩' : '開啟面罩';
  };
  async function load() {
    const gltf = await new GLTFLoader().loadAsync('models/ArmorVisor.glb');
    const gl = new T.WebGLRenderer({alpha:true,antialias:true});
    scene = new T.Scene();
    const env = new RoomEnvironment(), pm = new T.PMREMGenerator(gl);
    scene.environment = pm.fromScene(env).texture;
    scene.environmentIntensity = 1.5;
    env.dispose(); pm.dispose();
    camera = new T.OrthographicCamera(0,1,1,0,.1,10000);
    camera.position.z=5000;
    nodes = {};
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
    enabled=engine.armorPreview=false;
    cancelAnimationFrame(raf);
    if(renderer) renderer.domElement.hidden=true;
    for(const el of [visor,launch]) el.hidden=true;
    video.style.translate=""; elapsed=null; ready=false; launch.disabled=true;
    if(fx)fx.canvas.hidden=true;
    frame=null; smooth=[]; progress=opening=0;
    generation++; clap=doubleClap(); start.textContent='測試觸發'; status.textContent='';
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
      dressed=false; toggle(); previous=performance.now();
      raf=requestAnimationFrame(draw);
    } catch(e) {
      stop(); status.textContent='無法載入裝甲，請確認 WebGL 與模型檔'; console.warn(e);
    } finally {start.disabled=false;}
  };
  engine.listeners.add(f=>{
    if(!enabled && !engine.armorListening) return;
    const now=performance.now();
    if(enabled){frame=f; seen=now;}
    const p=f.pose?.pts,w=video.videoWidth,h=video.videoHeight;
    const dist=(i,j)=>Math.hypot((p[i*4]-p[j*4])*w,(p[i*4+1]-p[j*4+1])*h);
    const valid=p&&[11,12,15,16].every(i=>p[i*4+3]>.5);
    if(elapsed!==null || !video.srcObject || !engine.enabled)return;
    if(!enabled){
      if(!start.disabled && clap(valid?dist(15,16)/dist(11,12):NaN,now))start.click();
      return;
    }
    if(clap(valid?dist(15,16)/dist(11,12):NaN,now)) toggle();
    if(dressed && progress===1 && w && h){
      interaction=controls(f,w,h,now);
      if(interaction.tap)visor.click();
    }
  });

  function draw(now) {
    if(!enabled || !video.srcObject) return stop();
    raf=requestAnimationFrame(draw);
    const dt=clamp(now-previous,0,100); previous=now;
    const w=video.videoWidth,h=video.videoHeight,canvas=renderer.domElement;
    if(!w||!h||!frame||!engine.enabled||(now-seen>550 && elapsed===null)) {
      video.style.translate="";
      fx.canvas.hidden=canvas.hidden=true; launch.disabled=true; status.textContent='等待鏡頭辨識…';return;
    }
    if(canvas.width!==w||canvas.height!==h){
      fx.canvas.width=w; fx.canvas.height=h;
      renderer.setSize(w,h,false); camera.right=w; camera.top=h; camera.updateProjectionMatrix();smooth=[];
    }
    if(!fx.canvas.hidden)fx.clearRect(0,0,w,h);
    fx.canvas.hidden=true;
    opening=clamp(opening+(opened?1:-1)*dt/850,0,1);
    for(const {group} of Object.values(nodes)) group.visible=false;
    const point=(i,face=false)=>{
      const a=face?frame.face?.pts:frame.pose?.pts,k=i*(face?3:4),key=face?100+i:i;
      if(!a||(!face&&a[k+3]<.45)||!Number.isFinite(a[k]+a[k+1])) {smooth[key]=null;return null;}
      const v=vec(a[k]*w,(1-a[k+1])*h);
      if(!smooth[key])smooth[key]=v;
      return smooth[key].lerp(v,1-Math.exp(-dt/60));
    };
    const a=point(234,true),b=point(454,true),nose=point(1,true),eyes=point(168,true);
    let left=point(11),right=point(12);
    const tracked=left&&right&&left.distanceTo(right)>w*.045;
    if(!tracked && a && b){
      const d=a.distanceTo(b),mid=a.clone().lerp(b,.5);
      left=mid.clone().add(vec(1.47*d,-1.35*d));
      right=mid.clone().add(vec(-1.47*d,-1.35*d));
    }
    ready=!!(tracked || (a&&b&&a.distanceTo(b)>1));
    if(ready||!dressed)progress=clamp(progress+(dressed?1:-1)*dt/3100,0,1);
    launch.disabled=!ready||progress<1||elapsed!==null||!dressed;
    const width=left&&right?left.distanceTo(right):0;
    function place(name,anchor,target,scale,rot,delay,side,z=0,yaw=0,pitch=0) {
      const {group}=nodes[name],t=ease((progress-delay)/.34);
      if(t<=0||!(scale>0))return;
      group.visible=true;
      group.rotation.set(pitch,yaw,rot+side*(1-t)*.55,'ZXY');
      const front=name==='Visor', rest=1-t;
      // Orthographic projection needs explicit magnification for a frontal approach.
      if(front)scale*=1+4*rest*rest;
      group.scale.setScalar(scale);
      group.position.copy(target).sub(anchor.clone().multiplyScalar(scale).applyQuaternion(group.quaternion));
      const arc=side?h*.09*Math.sin(Math.PI*t):0;
      group.position.x+=side*w*rest;
      group.position.y+=(side||front?0:h)*rest+arc;
      group.position.z+=z+(front?700*rest:0);
      if(t<1 && dressed){
        fx.canvas.hidden=false;
        const center=nodes[name].base.clone().applyQuaternion(group.quaternion).multiplyScalar(scale).add(group.position);
        const jet=Math.min(w,h)*.19*Math.sin(Math.PI*t);
        if(front){
          for(const s of [-1,1])plume(fx,center.x+s*.06*scale,h-center.y,s>0?0:Math.PI,jet,now);
        }else plume(fx,center.x,h-center.y,side?Math.atan2(.09*h*Math.PI*Math.cos(Math.PI*t),side*w):-Math.PI/2,jet,now);
      }
    }
    if(ready && width>1){
      const mid=left.clone().lerp(right,.5),rot=angle(right,left),scale=width/.5*config().body/100;
      for(const name of ['Chest','Abdomen','Back','Neck','Pelvis'])place(name,vec(0,1.48),mid,scale,rot,({Chest:.29,Abdomen:.21,Back:.12,Neck:.36,Pelvis:.08})[name],name==='Back'?-1:1);
      for(const [side,id,prefix,shoulder] of [[1,13,'L',left],[-1,14,'R',right]]){
        place(prefix+'Shoulder',vec(.255*side,1.49),shoulder,scale,rot,.32,side,scale*.07);
        const fallback=(p,x,y)=>p.clone().add(vec(x*side*scale,y*scale));
        const elbow=point(id)??fallback(shoulder,.12,-.26);
        const wrist=point(id+2)??fallback(elbow,.07,-.25);
        function limb(name,a,b,start,end,delay){
          if(!a||!b)return;
          const len=a.distanceTo(b);
          if(len<width*.1||len>width*1.3)return;
          const size=clamp(len/start.distanceTo(end),scale*.65,scale*1.2);
          place(prefix+name,start,a,size,angle(a,b)-angle(start,end),delay,side,scale*.14);
        }
        limb('UpperArm',shoulder,elbow,vec(.25*side,1.48),vec(.45*side,1.28),.12);
        limb('Forearm',elbow,wrist,vec(.45*side,1.28),vec(.635*side,1.10),0);
        place(prefix+'Hand',vec(.635*side,1.1),wrist,scale,angle(elbow,wrist)-angle(vec(0,0),vec(.185*side,-.18)),.05,side,scale*.14);
        const hip=point(id+10)??fallback(mid,.115,-.56);
        const knee=point(id+12)??fallback(hip,0,-.37);
        const ankle=point(id+14)??fallback(knee,0,-.37);
        const joint=y=>vec(.115*side,y);
        limb('Thigh',hip,knee,joint(.92),joint(.55),.14);
        limb('Shin',knee,ankle,joint(.55),joint(.18),.07);
        place(prefix+'Foot',joint(.18),ankle,scale,0,.02,side);
      }
      if(!(a&&b&&nose&&eyes&&a.distanceTo(b)>1)){
        for(const n of ['Helmet','Visor'])place(n,vec(0,1.48),mid,scale,rot,n==='Helmet'?.41:.66,0,scale*.14);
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
      mesh.rotation.x=-.8375*u;
      mesh.position.copy(base).sub(pivot).applyQuaternion(mesh.quaternion).add(pivot);
      mesh.position.y+=.0894146*u; mesh.position.z+=.01512878*u+.022*Math.sin(u*Math.PI);
      nodes.Helmet.hole.visible=u>.12;
    }
    if(elapsed!==null){
      fx.canvas.hidden=false;
      const {dx,dy}=fly(nodes,fx,elapsed,w,h,reduced.matches);
      video.style.translate=dx||dy ? `${dx}px ${-dy}px` : '';
      elapsed=elapsed>=duration?null:Math.min(duration,elapsed+dt);
    }
    if(interaction && ready && elapsed===null && dressed && progress===1)
      drawControls(fx,interaction,now,!opened && opening===0,reduced.matches);
    canvas.hidden=progress===0;
    status.textContent=interaction?.show?'裝甲展示中 · 放下雙手退出':tracked?'拍手兩下切換著裝 · 著裝完成可起飛':ready?'依臉部估算身體位置，請讓雙肩入鏡':'請讓臉部或雙肩入鏡';
    if(!canvas.hidden)renderer.render(scene,camera);
  }
  return {start,visor,launch,status,sync(){
    const on=config().enabled!==false;
    if(!on && engine.armorListening)stop();
    if(on && !engine.armorListening)status.textContent='';
    engine.armorListening=on;
  }};
}
