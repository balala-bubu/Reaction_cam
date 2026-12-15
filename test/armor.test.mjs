import assert from 'node:assert/strict';
import { doubleClap, clapDistance } from '../src/preview/clap.js';
function run(samples) {
  const detect=doubleClap();
  return samples.filter((d,i)=>detect(d,i*100)).length;
}
assert.equal(run([1,.2,.2,.2,.2]),0);
assert.equal(run([1,.2,1,.2,1,.2,1,.2]),1);
assert.equal(run([1,.2,NaN,1,.2]),1); // 拍手時手腕被擋住一格不重來
assert.equal(run([1,.3,.5,.3]),1); // 第二下不用張很開
assert.equal(run([.3,.5,.3,.5,.3]),0); // 交握著動來動去不算
assert.equal(run([1,.2,NaN,NaN,NaN,NaN,NaN,1,.2]),0);
assert.equal(run([1,.2,...Array(11).fill(1),.2]),0);

// 兩手疊在一起手部模型只剩一隻、身體手腕看不清，也要算拍到
{
  const pose=new Float32Array(132),hand=(x)=>{const pts=new Float32Array(63);pts.set([x,.6],0);pts.set([x,.5],27);return {pts};};
  pose.set([.6,.4,0,1],44);pose.set([.4,.4,0,1],48);
  const d=clapDistance(),c=doubleClap();let n=0,t=0;
  for(const hands of [[hand(.38),hand(.62)],[hand(.43),hand(.57)],[hand(.5)],[hand(.42),hand(.58)],[hand(.5)],[hand(.5)]])
    if(c(d({pose:{pts:pose},hands},1000,1000,t),t+=110))n++;
  assert.equal(n,1);
}
