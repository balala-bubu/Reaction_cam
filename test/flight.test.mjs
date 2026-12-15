import test from 'node:test';
import assert from 'node:assert/strict';
import { flight, impact, duration } from '../src/preview/flight.js';

test('departure clears viewport and return reaches ground at impact', () => {
  for (const height of [480, 1080]) {
    for (const t of [900, 1200, 1400]) assert.ok(flight(t,height).y < -height);
    assert.ok(flight(impact-1,height).y < 0);
    assert.equal(flight(impact,height).y, 0);
    assert.equal(flight(impact,height).kneel, 1);
  }
});

test('shake respects reduced motion and all offsets settle', () => {
  assert.ok(flight(impact,640).dy > 0);
  assert.equal(flight(impact,640,true).dy,0);
  for (const t of [-1, 0, duration, duration+500]) {
    const {dx,dy,y,thrust,kneel}=flight(t,640);
    assert.ok([dx,dy,y,thrust,kneel].every(v=>v===0));
  }
});

import { readFileSync } from 'node:fs';
import { Group, Vector3 } from 'three';
import { fly } from '../src/preview/flight-rig.js';

test('all 21 model sections exit the frame and return with hand and knee down', () => {
  const glb=readFileSync(new URL('../assets/armor/ArmorVisor.glb',import.meta.url));
  const model=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
  assert.equal(model.nodes.length,21);
  const nodes={};
  for(const {name,translation} of model.nodes)
    nodes[name]={group:new Group(),base:new Vector3(...translation)};
  const ctx=new Proxy({},{get:()=>()=>{}});
  const height=480;
  const center=name=>{
    const {base,group}=nodes[name];
    return group.localToWorld(base.clone());
  };
  fly(nodes,ctx,1100,640,height,true);
  for(const name of Object.keys(nodes))assert.ok(center(name).y>height,name);
  fly(nodes,ctx,impact,640,height,true);
  const aboveFloor=(name,y)=>nodes[name].group.localToWorld(new Vector3(...y)).y-height*.12;
  assert.ok(Math.abs(center('RHand').y-height*.12-21)<2);
  assert.ok(Math.abs(aboveFloor('RShin',[-.115,.55,0])-20)<2);
  assert.ok(aboveFloor('LShin',[.115,.55,0])>90);
});

test('off-center takeoff preserves fit and returns to the captured floor',async()=>{
  const {capturePose}=await import('../src/preview/flight-rig.js');
  const glb=readFileSync(new URL('../assets/armor/ArmorVisor.glb',import.meta.url));
  const nodes={};
  for(const n of JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12))).nodes){
    const group=new Group();
    group.position.set(414,37,0); group.scale.setScalar(180);
    nodes[n.name]={group,base:new Vector3(...n.translation)};
  }
  const anchor=capturePose(nodes),ctx=new Proxy({},{get:()=>()=>{}});
  for(const ms of [0,500,1100,impact]){
    const f=fly(nodes,ctx,ms,640,480,true,anchor);
    assert.equal(nodes.Chest.group.scale.x,180);
    assert.ok(Math.abs(nodes.Pelvis.group.position.x-(414-(ms===impact ? .04*180:0)))<1e-5);
    if(ms<1100)assert.equal(nodes.Chest.group.position.y,37-f.y);
  }
  assert.ok(Math.abs(nodes.RHand.group.localToWorld(nodes.RHand.base.clone()).y-37-.098*180)<.01);
});
