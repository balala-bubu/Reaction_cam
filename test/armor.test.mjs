import assert from 'node:assert/strict';
import { doubleClap } from '../src/preview/clap.js';
function run(samples) {
  const detect=doubleClap();
  return samples.filter((d,i)=>detect(d,i*100)).length;
}
assert.equal(run([1,.2,.2,.2,.2]),0);
assert.equal(run([1,.2,1,.2,1,.2,1,.2]),1);
assert.equal(run([1,.2,NaN,1,.2]),0);
assert.equal(run([1,.2,...Array(11).fill(1),.2]),0);
