import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { doubleClap } from './clap.js';

const vec = (x,y,z=0) => new T.Vector3(x,y,z);
const angle = (a,b) => Math.atan2(b.y-a.y,b.x-a.x);
const clamp = T.MathUtils.clamp;
const ease = (n) => T.MathUtils.smoothstep(n,0,1);

export function mountArmor(video, engine) {
  const bar = document.createElement('div');
  bar.className = 'armor-bar';
  bar.innerHTML = `<button class="ctl">上身裝甲試穿</button>
    <button class="ctl" hidden>卸裝</button><button class="ctl" hidden>開啟面罩</button>
    <label hidden>胸甲 <input type="range" min="80" max="135" value="106"></label>
    <label hidden>頭盔 <input type="range" min="80" max="140" value="110"></label>
    <small role="status"></small>`;
  document.getElementById('controls').after(bar);
  const [start, wear, visor, body, head, status] = bar.children;
  let renderer, scene, camera, nodes, enabled=false, dressed=false, opened=false;
  let frame, seen, raf, previous, progress=0, opening=0, clap, smooth=[];
  function toggle() {
    dressed = !dressed;
    wear.textContent = dressed ? '卸裝' : '著裝';
  }
  wear.onclick = toggle;
  visor.onclick = () => {
    opened = !opened;
    visor.textContent = opened ? '關閉面罩' : '開啟面罩';
  };
  async function load() {
    const gltf = await new GLTFLoader().loadAsync('models/armor-fit.glb');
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
    renderer=gl;
  }
  function stop() {
    enabled=engine.armorPreview=false;
    cancelAnimationFrame(raf);
    if(renderer) renderer.domElement.hidden=true;
    for(const el of [wear,visor,body,head]) el.hidden=true;
    frame=null; smooth=[]; progress=opening=0;
    start.textContent='上身裝甲試穿'; status.textContent='';
  }
  video.addEventListener('emptied',stop);
  start.onclick=async()=>{
    if(enabled) return stop();
    if(!video.srcObject) {status.textContent='請先開啟鏡頭'; return;}
    start.disabled=true;
    try {
      status.textContent='載入裝甲…';
      if(!renderer) await load();
      if(!video.srcObject) return stop();
      enabled=engine.armorPreview=true;
      for(const el of [wear,visor,body,head]) el.hidden=false;
      start.textContent='結束試穿';
      opened=false; visor.textContent='開啟面罩';
      dressed=false; toggle(); clap=doubleClap(); previous=performance.now();
      raf=requestAnimationFrame(draw);
    } catch(e) {
      stop(); status.textContent='無法載入裝甲，請確認 WebGL 與模型檔'; console.warn(e);
    } finally {start.disabled=false;}
  };
  engine.listeners.add(f=>{
    if(!enabled) return;
    const now=performance.now();
    frame=f; seen=now;
    const p=f.pose?.pts,w=video.videoWidth,h=video.videoHeight;
    const dist=(i,j)=>Math.hypot((p[i*4]-p[j*4])*w,(p[i*4+1]-p[j*4+1])*h);
    const valid=p&&[11,12,15,16].every(i=>p[i*4+3]>.5);
    if(clap(valid?dist(15,16)/dist(11,12):NaN,now)) toggle();
  });

  function draw(now) {
    if(!enabled || !video.srcObject) return stop();
    raf=requestAnimationFrame(draw);
    const dt=clamp(now-previous,0,100); previous=now;
    const w=video.videoWidth,h=video.videoHeight,canvas=renderer.domElement;
    if(!w||!h||!frame||!engine.enabled||now-seen>550) {
      canvas.hidden=true; status.textContent='等待鏡頭辨識…';return;
    }
    if(canvas.width!==w||canvas.height!==h){
      renderer.setSize(w,h,false); camera.right=w; camera.top=h; camera.updateProjectionMatrix();smooth=[];
    }
    progress=clamp(progress+(dressed?1:-1)*dt/1850,0,1);
    opening=clamp(opening+(opened?1:-1)*dt/850,0,1);
    for(const {group} of Object.values(nodes)) group.visible=false;
    const point=(i,face=false)=>{
      const a=face?frame.face?.pts:frame.pose?.pts,k=i*(face?3:4),key=face?100+i:i;
      if(!a||(!face&&a[k+3]<.45)||!Number.isFinite(a[k]+a[k+1])) {smooth[key]=null;return null;}
      const v=vec(a[k]*w,(1-a[k+1])*h);
      if(!smooth[key])smooth[key]=v;
      return smooth[key].lerp(v,1-Math.exp(-dt/60));
    };
    const left=point(11),right=point(12);
    const width=left&&right?left.distanceTo(right):0;
    function place(name,anchor,target,scale,rot,delay,side,z=0,yaw=0,pitch=0) {
      const {group}=nodes[name],t=ease((progress-delay)/.48);
      if(t<=0||!(scale>0))return;
      group.visible=true;
      group.rotation.set(pitch,yaw,rot+side*(1-t)*.55,'ZXY');
      group.scale.setScalar(scale);
      group.position.copy(target).sub(anchor.clone().multiplyScalar(scale).applyQuaternion(group.quaternion));
      group.position.x+=side*w*(1-t);
      group.position.y+=(side?0:h)*(1-t);
      group.position.z+=z;
    }
    if(width>w*.07){
      const mid=left.clone().lerp(right,.5),rot=angle(right,left),scale=width/.5*body.firstElementChild.value/100;
      for(const name of ['Chest','Abdomen'])place(name,vec(0,1.48),mid,scale,rot,name==='Chest'?.26:.16,0);
      for(const [side,id,prefix,shoulder] of [[1,13,'L',left],[-1,14,'R',right]]){
        place(prefix+'Shoulder',vec(.255*side,1.49),shoulder,scale,rot,.32,side,scale*.07);
        const elbow=point(id),wrist=point(id+2);
        function limb(name,a,b,start,end,delay){
          if(!a||!b)return;
          const len=a.distanceTo(b);
          if(len<width*.1||len>width*1.3)return;
          const size=clamp(len/start.distanceTo(end),scale*.65,scale*1.2);
          place(prefix+name,start,a,size,angle(a,b)-angle(start,end),delay,side,scale*.14);
        }
        limb('UpperArm',shoulder,elbow,vec(.25*side,1.48),vec(.45*side,1.28),.12);
        limb('Forearm',elbow,wrist,vec(.45*side,1.28),vec(.635*side,1.10),0);
      }
    }
    const a=point(234,true),b=point(454,true),nose=point(1,true),eyes=point(168,true);
    if(a&&b&&nose&&eyes){
      const d=a.distanceTo(b),center=a.clone().lerp(b,.5),roll=angle(a,b);
      const yaw=clamp((nose.x-center.x)/d*1.7,-.75,.75);
      const pitch=clamp(((eyes.y-nose.y)/d-.21)*2.4,-.55,.55);
      const size=d/.17*head.firstElementChild.value/100/Math.max(.84,Math.cos(yaw));
      for(const n of ['Helmet','Visor'])place(n,vec(0,1.71,.025),center,size,roll,.51,0,size*.14,yaw,pitch);
      const {mesh,base}=nodes.Visor,u=ease(opening),pivot=vec(0,1.718153,.103771);
      mesh.rotation.x=-.8375*u;
      mesh.position.copy(base).sub(pivot).applyQuaternion(mesh.quaternion).add(pivot);
      mesh.position.y+=.0894146*u; mesh.position.z+=.01512878*u+.022*Math.sin(u*Math.PI);
      nodes.Helmet.hole.visible=u>.12;
    }
    canvas.hidden=progress===0;
    status.textContent=width>w*.07?'試鏡限定 · 拍手兩下切換著裝，或使用按鈕':'請退後，讓雙肩和手肘入鏡';
    if(!canvas.hidden)renderer.render(scene,camera);
  }
}
