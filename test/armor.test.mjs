import assert from 'node:assert/strict';
import { doubleClap, clapDistance } from '../src/preview/clap.js';
import { jointTrack } from '../src/preview/joint-track.js';
import { planExit, exitMatrix, exitTravel, EXIT_MS } from '../src/preview/armor-exit.js';
import { Vector3 } from 'three';

// 每 100ms 一格；bangs＝聽到「啪」的時間，null＝沒有麥克風
function run(samples, bangs = null) {
  const detect=doubleClap();
  return samples.filter((d,i)=>detect(d,i*100,bangs&&bangs.filter(t=>t<=i*100))).length;
}
// 有聲音：畫面＋聲音都要有
assert.equal(run([1,1,.2,.8,.2,.8,1],[180,380]),1);
assert.equal(run([1,1,.3,.45,.3,.6],[180,390]),1); // 第二下不用張很開
assert.equal(run([1,1,NaN,.3,.7,NaN,.3,.8],[180,480]),1); // 合掌那一下漏抓一格也算
assert.equal(run([1,1,.2,.8,.2,.8,1,1,1],[]),0); // 比手勢、合掌但沒聲音
assert.equal(run([1,.8,1,.7,1,.8,1],[180,380]),0); // 只有聲音（講話、敲桌子），手沒合起來
assert.equal(run([.3,.3,.3,.3,.3,.3,.3],[180,380]),0); // 手一直交握著，旁邊有聲音
assert.equal(run([1,1,.2,.8,1,1,1,1,1],[180]),0); // 只拍一下
assert.equal(run([1,1,.2,...Array(14).fill(1),.2,1],[180,1690]),0); // 兩下隔太久
assert.equal(run([1,1,.2,.8,.2,.8,.2,.8,.2,.8],[180,380,580,780]),1); // 連拍只算一次
// 沒有麥克風：只看畫面，比較嚴
assert.equal(run([1,.2,.2,.2,.2]),0);
assert.equal(run([1,.2,1,.2,1,.2,1,.2]),1);
assert.equal(run([1,.2,NaN,1,.2]),1);
assert.equal(run([1,.42,.8,.42,.8,.42]),0); // 0.20 以前：兩手靠近不到半個肩寬就算，講話比手勢會中
assert.equal(run([.3,.5,.3,.5,.3]),0);
assert.equal(run([1,.2,...Array(11).fill(1),.2]),0);

const hand=(x)=>{const pts=new Float32Array(63);pts.set([x,.6],0);pts.set([x,.5],27);return {pts};};
// 兩手疊在一起手部模型只剩一隻、身體手腕看不清，也要算拍到
{
  const pose=new Float32Array(132);
  pose.set([.6,.4,0,1],44);pose.set([.4,.4,0,1],48);
  const d=clapDistance(),c=doubleClap();let n=0,t=0;
  for(const hands of [[hand(.38),hand(.62)],[hand(.43),hand(.57)],[hand(.5)],[hand(.42),hand(.58)],[hand(.5)],[hand(.5)]])
    if(c(d({pose:{pts:pose},hands},1000,1000,t),t+=110))n++;
  assert.equal(n,1);
  // 另一隻手只是離開畫面（剩的那隻還在原位）→ 不能當成碰到
  const e=clapDistance(); e({pose:{pts:pose},hands:[hand(.43),hand(.57)]},1000,1000,0);
  assert.ok(Number.isNaN(e({pose:{pts:pose},hands:[hand(.57)]},1000,1000,100)));
}

// 關節追蹤：每 80ms 偵測一次、晚 90ms 到。跟「直接追最後一次偵測」比誤差
{
  for(const [hz,better,name] of [[.35,.5,'慢'],[.7,.75,'中']]){
  const U=500, truth=t=>640+(hz>.5?200:120)*Math.sin(t/1000*2*Math.PI*hz), samples=[];
  for(let t=0;t<4000;t+=80)samples.push([t,truth(t)]);
  const tr=jointTrack();let old=null,eNew=0,eOld=0,jump=0,last=null,n=0;
  for(let now=100;now<3900;now+=16){
    const s=samples.filter(([t])=>t+90<=now).pop(); if(!s)continue;
    tr.observe('a',s[1],0,s[0],U);const p=tr.read('a',now,16,U);
    old=old===null?s[1]:old+(s[1]-old)*(1-Math.exp(-16/30));
    if(now>600){eNew+=Math.abs(p.x-truth(now));eOld+=Math.abs(old-truth(now));n++;jump=Math.max(jump,Math.abs(p.x-last));}
    last=p.x;
  }
  console.log('關節誤差 px',name,'新',(eNew/n).toFixed(1),'舊',(eOld/n).toFixed(1),'最大一格',jump.toFixed(1));
  assert.ok(eNew<eOld*better); assert.ok(jump<60);
  }
  const U=500;
  // 靜止抖動要被壓下來
  const q=jointTrack();let lo=1e9,hi=-1e9;
  for(let now=0,i=0;now<4000;now+=16){ if(now%80===0)q.observe('b',100+[4,-4,3,-3,0][i++%5],0,now,U);
    const p=q.read('b',now,16,U); if(now>800){lo=Math.min(lo,p.x);hi=Math.max(hi,p.x);} }
  assert.ok(hi-lo<5,`抖動 ${hi-lo}`);
  // 漏抓：先留著、再放掉；換成猜的位置時不跳
  assert.ok(q.read('b',4200,16,U)); assert.equal(q.read('b',5000,16,U),null);
  q.blend('w',{x:0,y:0},true,0); assert.ok(Math.abs(q.blend('w',{x:100,y:0},false,16).x)<1);
  assert.ok(q.blend('w',{x:100,y:0},false,300).x>94);
}

// 飛走：時間到每一塊都在畫面外
for(const [w,h] of [[1280,720],[480,640]]){
  const parts=planExit([[640,600],[640,400],[500,380],[780,380],[420,200],[860,200],[600,60],[680,60]]
    .map(([x,y])=>({center:{x:x*w/1280,y:y*h/720},size:120})),w,h);
  for(const p of parts){
    const v=new Vector3(p.center.x,p.center.y,0).applyMatrix4(exitMatrix(p,EXIT_MS));
    assert.ok(v.x<=-119||v.x>=w+119||v.y>=h+119,JSON.stringify(v));
  }
}
assert.equal(exitTravel(0),0); assert.ok(exitTravel(150)>.02);
