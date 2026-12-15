import * as T from 'three';
import { flight, duration, plume, shock } from './flight.js';

const v = (...args) => new T.Vector3(...args);
const smooth = t => T.MathUtils.smoothstep(t,0,1);

export function capturePose(nodes) {
  const pose={};
  for(const [name,{group:g}] of Object.entries(nodes)){
    pose[name]={position:g.position.clone(),rotation:g.quaternion.clone(),size:g.scale.x,visible:g.visible,
      matrix:g.matrixAutoUpdate?null:g.matrix.clone()}; // 貼身拉伸過的部件，起飛時要照原樣
  }
  const chest=pose.Chest;
  const shoulder=v(0,1.48,0).multiplyScalar(chest.size).applyQuaternion(chest.rotation).add(chest.position);
  const floor=Math.min(pose.LFoot.position.y,pose.RFoot.position.y);
  return {pose,x:shoulder.x,floor,scale:chest.size};
}

// Orient each rigid section around its proximal joint in model coordinates.
export function fly(nodes,ctx,ms,w,h,reduced,anchor) {
  const f=flight(ms,Math.max(h,h-(anchor?.floor??0)),reduced), k=f.kneel;
  const blend=smooth(ms/300)*(1-smooth((ms-duration+490)/490));
  const scale=anchor?.scale??Math.min(h*.45,w*.54);
  const floor=anchor?.floor??h*.12;
  const origin=v((anchor?.x??w/2)+f.dx,floor-f.y-f.dy,0);
  if(anchor && ms<1100){
    for(const [name,snap] of Object.entries(anchor.pose)){
      const g=nodes[name].group;
      g.visible=snap.visible;
      g.position.copy(snap.position);
      g.position.y-=f.y;
      g.quaternion.copy(snap.rotation);
      g.scale.setScalar(snap.size);
      g.matrixAutoUpdate=!snap.matrix;
      if(snap.matrix){g.matrix.copy(snap.matrix);g.matrix.elements[13]-=f.y;}
    }
    for(const name of ['LFoot','RFoot']){
      const g=nodes[name].group;
      plume(ctx,g.position.x+nodes[name].base.x*g.scale.x,h-g.position.y,Math.PI/2,scale*.75*f.thrust,ms);
    }
    return f;
  }
  const hip=v(0,.96,0).lerp(v(-.04,.48,0),k);
  const torso=new T.Quaternion().setFromEuler(new T.Euler(1.07*k,-.35*k,.14*k));
  const upper=p=>p.sub(v(0,.96,0)).applyQuaternion(torso).add(hip);
  function set(name,base,joint,q=new T.Quaternion()) {
    const {group:g,base:center}=nodes[name];
    const size=anchor && (name==='Helmet'||name==='Visor') ? anchor.pose.Helmet.size : scale;
    const dest=center.clone().sub(base).applyQuaternion(q).multiplyScalar(size).addScaledVector(joint,scale).add(origin);
    // Blend around the mesh center so joint rotation never swings it offscreen.
    const fitted=g.visible&&!g.matrixAutoUpdate ? g.matrix.clone() : null;
    const live=center.clone().applyQuaternion(g.quaternion).multiplyScalar(g.scale.x).add(g.position);
    if(!g.visible) {
      if(blend<.01)return;
      g.scale.setScalar(0);
      live.copy(dest);
    }
    g.visible=true;
    g.quaternion.slerp(q,blend);
    g.scale.setScalar(T.MathUtils.lerp(g.scale.x,size,blend));
    g.position.copy(live.lerp(dest,blend)).sub(center.clone().applyQuaternion(g.quaternion).multiplyScalar(g.scale.x));
    // 落地後平順接回貼身的形狀
    g.matrixAutoUpdate=true;
    if(fitted && blend<1){
      g.updateMatrix();
      g.matrix.elements.forEach((e,i)=>{g.matrix.elements[i]=T.MathUtils.lerp(fitted.elements[i],e,blend);});
      g.matrixAutoUpdate=false;
    }
  }
  function bone(name,a,b,p,end) {
    const q=new T.Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(),end.clone().sub(p).normalize());
    set(name,a,p,q);
  }
  for(const name of ['Chest','Back','Abdomen','Neck'])set(name,v(0,.96,0),hip,torso);
  set('Pelvis',v(0,.96,0),hip);
  const head=v(0,1.71,.025);
  const tilt=new T.Quaternion().setFromAxisAngle(v(1,0,0),.38*k);
  for(const name of ['Helmet','Visor'])set(name,head,upper(head.clone()),tilt);
  for(const s of [-1,1]) {
    const id=s>0?'L':'R';
    const shoulder=v(.25*s,1.48,0), elbow=v(.45*s,1.28,0), wrist=v(.635*s,1.10,0);
    const a=upper(shoulder.clone());
    const b=a.clone().add(v(.085*s,-.27,0).lerp(s<0?v(-.04,-.324,.02):v(.18,.02,-.22),k));
    const c=b.clone().add(v(.04*s,-.255,0).lerp(s<0?v(-.045,-.295,.06):v(.14,-.2,-.09),k));
    set(id+'Shoulder',shoulder,a,torso);
    bone(id+'UpperArm',shoulder,elbow,a,b);
    bone(id+'Forearm',elbow,wrist,b,c);
    const palm=c.clone().add(v(.055*s,-.06,0));
    if(s<0)palm.y=T.MathUtils.lerp(palm.y,.098,k);
    set(id+'Hand',nodes[id+'Hand'].base,palm);
    const thigh=v(.115*s,.92,0), shin=v(.115*s,.55,0), foot=v(.115*s,.18,0);
    const p=hip.clone().add(v(.115*s,-.04,0));
    const knee=shin.clone().lerp(s<0?v(-.22,.095,.12):v(.30,.47,.27),k);
    const ankle=foot.clone().lerp(s<0?v(-.29,.292,-.25):v(.34,.175,.31),k);
    bone(id+'Thigh',thigh,shin,p,knee);
    bone(id+'Shin',shin,foot,knee,ankle);
    set(id+'Foot',foot,ankle,new T.Quaternion().setFromAxisAngle(v(1,0,0),s<0?k*1.15:0));
    plume(ctx,origin.x+ankle.x*scale,h-origin.y,Math.PI/2,scale*.75*f.thrust,ms);
  }
  shock(ctx,origin.x-.42*scale,h-origin.y,scale*1.55,f.age);
  return f;
}
