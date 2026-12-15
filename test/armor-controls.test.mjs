import test from 'node:test';
import assert from 'node:assert/strict';
import {armorControls} from '../src/preview/armor-controls.js';

function setup(){
  const face=new Float32Array(468*3),hand=new Float32Array(63),pose=new Float32Array(132);
  const set=(data,i,x,y)=>data.set([x/1000,y/1000,0],i*3);
  set(face,234,400,300);set(face,454,600,300);
  set(face,127,400,270);set(face,356,600,270);
  set(face,10,500,200);set(face,152,500,450);set(face,1,500,330);
  set(hand,0,320,440);set(hand,5,360,340);set(hand,17,280,340);set(hand,9,320,340);
  for(const i of [8,12,16,20]){
    set(hand,i-2,320,310);set(hand,i,320,250);
  }
  const frame={face:{pts:face},hands:[{pts:hand,side:'Left'}],pose:{pts:pose}};
  const controls=armorControls();
  return {frame,hand,face,pose,set,run:t=>controls(frame,1000,1000,t)};
}

test('palm rejects back of hand and fist',()=>{
  const {run,frame,set,hand}=setup();
  assert.equal(run(0).palms.length,1);
  frame.hands[0].side='Right';
  assert.equal(run(50).palms.length,0);
  frame.hands[0].side='Left';
  for(const i of [8,12,16,20])set(hand,i,310,360);
  assert.equal(run(100).palms.length,0);
});
test('temple toggles once on withdrawal',()=>{
  const {run,set,hand}=setup();
  run(0);set(hand,8,400,270);
  assert.equal(run(50).tap,false);
  set(hand,8,320,250);
  assert.equal(run(150).tap,true);
  assert.equal(run(200).tap,false);
});
test('eyes need down then up',()=>{
  const {run,set,face}=setup();
  run(0);set(face,1,500,360);
  assert.equal(run(150).eyes.length,0);
  set(face,1,500,330);
  assert.equal(run(350).eyes.length,2);
  assert.equal(run(1000).eyes.length,0);
});
test('display requires sustained stance and visible wrists',()=>{
  const {run,pose}=setup();
  for(const i of [11,12,13,14,15,16,23,24])
    pose.set([.5+(i%2?1:-1)*(i===13||i===14 ? .23:.12),i<15 ? .3:.7,0,1],4*i);
  assert.equal(run(0).show,false);
  run(250);
  assert.equal(run(500).show,true);
  pose[63]=0;
  assert.equal(run(550).show,false);
});
