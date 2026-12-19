// Raw camera coordinates. Mirroring is handled by the preview canvas.
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
const point=(data,w,h,stride=3)=>i=>({
  x:data[i*stride]*w,y:data[i*stride+1]*h
});

export function armorControls(){
  let last=-Infinity, contact=null, away=false, lock=0;
  let neutral, down=null, lightUntil=0, hips=null;
  return (frame,w,h,now)=>{
    if(now-last>400){
      contact=down=hips=null;
      neutral=undefined;
      away=false;
      lightUntil=0;
    }
    last=now;
    const face=frame.face?.pts, pose=frame.pose?.pts;
    const f=face&&point(face,w,h), p=pose&&point(pose,w,h,4);
    const width=f&&dist(f(234),f(454));
    const palms=[];
    let tap=false, nearest=Infinity;
    for(const hand of frame.hands||[]){
      const q=point(hand.pts,w,h), wrist=q(0), index=q(5), pinky=q(17);
      const size=dist(wrist,q(9));
      if(!(size>6))continue;
      const extended=i=>dist(q(i),wrist)>1.12*dist(q(i-2),wrist);
      if(width>10 && extended(8)){
        for(const i of [127,356])nearest=Math.min(nearest,dist(q(8),f(i))/width);
      }
      const cross=(index.x-wrist.x)*(pinky.y-wrist.y)-(index.y-wrist.y)*(pinky.x-wrist.x);
      // 手背朝鏡頭時模型的左右標籤會標反 → 先看離身體哪個手腕近（15 左、16 右），沒有才用標籤（'Left'＝真正的右手）
      const near=[15,16].map(i=>p&&pose[4*i+3]>.5?dist(p(i),wrist):Infinity);
      const body=Math.min(...near)<size*1.5 ? (near[0]<near[1]?1:-1) : 0;
      const sign=body || (hand.side==='Left'?-1:hand.side==='Right'?1:0);
      if(sign*cross>.34*size*size && [8,12,16,20].filter(extended).length>=3){
        // 掌心法線在畫面上的分量：0＝正對鏡頭，越大越往旁邊（發射方向）
        const z=i=>(hand.pts[i*3+2]-hand.pts[2])*w;
        const u={x:index.x-wrist.x,y:index.y-wrist.y,z:z(5)}, v={x:pinky.x-wrist.x,y:pinky.y-wrist.y,z:z(17)};
        const n={x:(u.y*v.z-u.z*v.y)*-sign,y:(u.z*v.x-u.x*v.z)*-sign,z:cross};
        const len=Math.hypot(n.x,n.y,n.z)||1;
        palms.push({...mid(wrist,q(9)),r:size*.42,side:sign,dx:n.x/len,dy:n.y/len});
      }
    }
    // Require an approach, short contact and visible withdrawal.
    if(!Number.isFinite(nearest)){contact=null;away=false;}
    else if(nearest>.29){
      if(contact!==null && now-contact<=550 && now>=lock){
        tap=true; lock=now+800;
      }
      contact=null; away=true;
    }else if(nearest<.17 && away){
      contact=now; away=false;
    }

    if(width>10){
      const top=f(10),chin=f(152);
      const pitch=(f(1).y-top.y)/Math.max(1,chin.y-top.y);
      neutral??=pitch;
      if(down===null && pitch>neutral+.075)down=now;
      if(down!==null && (pitch<neutral+.032 || now-down>1600)){
        if(now-down>=100 && now-down<=1600)lightUntil=now+3000;
        down=null;
      }
      if(down===null)neutral+=.04*(pitch-neutral);
    }else {neutral=undefined;down=null;}

    const visible=p && [11,12,13,14,15,16,23,24].every(i=>pose[4*i+3]>.5);
    const span=visible&&dist(p(11),p(12));
    const stance=span>20 && [0,1].every(i=>
      dist(p(15+i),p(23+i))<.42*span &&
      (p(13+i).x-p(15+i).x)*(i?-1:1)>.16*span);
    hips=stance?(hips??now):null;
    return {tap,palms,nearFace:nearest<.29,show:hips!==null&&now-hips>=450,
      eyes:width>10 && now<lightUntil?[mid(f(33),f(133)),mid(f(362),f(263))]:[],width};
  };
}

export function drawControls(c,state,now,closed,reduced){
  const {palms,show,eyes,width}=state; // palms 的位置由 armor.js 換成每格平滑過的
  if(!show&&!palms.length&&!(closed&&eyes.length))return;
  c.canvas.hidden=false;
  c.save();
  c.globalCompositeOperation='lighter';
  c.fillStyle='#dafaff';
  c.strokeStyle='#31dcff';
  c.shadowColor='#00caff';
  c.shadowBlur=12;
  if(show){
    const {width:w,height:h}=c.canvas;
    c.lineWidth=2;
    for(const x of [w*.08,w*.92])for(const y of [h*.1,h*.9]){
      c.beginPath();
      c.moveTo(x+Math.sign(w/2-x)*w*.07,y);
      c.lineTo(x,y);
      c.lineTo(x,y+Math.sign(h/2-y)*h*.08);
      c.stroke();
    }
    const y=h*(reduced ? .5:.5+.39*Math.sin(now/600));
    c.fillRect(w*.08,y,w*.84,2);
  }
  if(closed)for(const {x,y} of eyes){
    c.beginPath();
    c.ellipse(x,y,width*.105,width*.028,0,0,Math.PI*2);
    c.fill();c.stroke();
  }
  c.shadowBlur=0;
  for(const {x,y,r} of palms){
    // 掌心推進器的光：放射漸層疊加（平塗圓＋描邊看起來像貼紙）
    const pulse=reduced?1:1+.06*Math.sin(now/90);
    for(const [R,stops] of [[r*2.4,[[0,'rgba(120,220,255,.45)'],[.35,'rgba(40,150,255,.18)'],[1,'rgba(0,80,255,0)']]],
                            [r*.85,[[0,'rgba(255,255,255,.95)'],[.3,'rgba(205,248,255,.8)'],[.7,'rgba(70,200,255,.25)'],[1,'rgba(0,140,255,0)']]]]){
      const g=c.createRadialGradient(x,y,0,x,y,R*pulse);
      for(const [o,col] of stops)g.addColorStop(o,col);
      c.fillStyle=g;c.fillRect(x-R*pulse,y-R*pulse,R*2*pulse,R*2*pulse);
    }
    c.fillStyle='#bdf3ff';
    for(let i=0;i<14;i++){
      const t=(i*.618+(reduced?0:now/850))%1;
      const a=i*2.4+t, radius=r*(1+1.3*t);
      c.globalAlpha=1-t;
      c.fillRect(x+radius*Math.cos(a),y+radius*Math.sin(a),3,3);
    }
    c.globalAlpha=1;
  }
  c.restore();
}
