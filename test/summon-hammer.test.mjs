// 雷神之鎚觸發器（合成關鍵點）：正面張開手掌停 2 秒＝召喚；握著往下揮＝雷擊；握拳後張開＝放開
// 用法：node test/summon-hammer.test.mjs
import summonHammer from '../src/detectors/summon-hammer.js';

let fail = 0;
const check = (name, ok, v) => { if (!ok) fail++; console.log(`${ok ? '✓' : '✗'} ${name.padEnd(24)} ${v}`); };
function face() {
  const pts = new Float32Array(478 * 3);
  for (const [i, [x, y]] of Object.entries({ 10: [0.4, 0.3], 152: [0.4, 0.55] })) { pts[i * 3] = x; pts[i * 3 + 1] = y; }
  return { pts, blend: {} };
}
// 手腕在 (x, y)，手指朝上；open＝四指伸直，否則握拳
function hand(x, y, open = true, s = 0.1) {
  const pts = new Float32Array(63);
  const set = (i, px, py) => { pts[i * 3] = px; pts[i * 3 + 1] = py; };
  const P = (along, side) => [x + side * s, y - along * s];
  set(0, ...P(0, 0));
  [[5, 0.3], [9, 0.1], [13, -0.1], [17, -0.3]].forEach(([b, side]) => {
    set(b, ...P(1, side));
    set(b + 1, ...P(open ? 1.35 : 1.3, side));
    set(b + 2, ...P(open ? 1.65 : 1.05, side));
    set(b + 3, ...P(open ? 1.9 : 0.85, side));
  });
  for (let i = 1; i <= 4; i++) set(i, ...P(0.3 + i * 0.1, 0.45));
  return { pts, side: 'Right' };
}
const fr = (hands) => ({ face: face(), aspect: 1, hands });

// 1. 伸手張開停 2.1 秒 → 召喚
let d = summonHammer.create(), r;
for (let t = 0; t <= 2100; t += 70) r = d.update(fr([hand(0.8, 0.6)]), t);
check('張手停 2 秒＝召喚', r.score === 1, r.score);
// 只停 1 秒還不會
d = summonHammer.create();
for (let t = 0; t <= 1000; t += 70) r = d.update(fr([hand(0.8, 0.6)]), t);
check('只停 1 秒還沒', r.score < 0.6, r.score.toFixed(2));
// 手放在臉旁邊不算
d = summonHammer.create();
for (let t = 0; t <= 2500; t += 70) r = d.update(fr([hand(0.45, 0.55)]), t);
check('手在臉旁不算', r.score < 0.6, r.score.toFixed(2));
// 握拳不算
d = summonHammer.create();
for (let t = 0; t <= 2500; t += 70) r = d.update(fr([hand(0.8, 0.6, false)]), t);
check('握拳不算', r.score < 0.6, r.score.toFixed(2));
// 兩隻手都張開伸出去不算
d = summonHammer.create();
for (let t = 0; t <= 2500; t += 70) r = d.update(fr([hand(0.8, 0.6), hand(0.05, 0.6)]), t);
check('兩手都伸出去不算', r.score < 0.6, r.score.toFixed(2));

// 2. 召喚後握拳，往下揮 → 雷擊
d = summonHammer.create();
let t = 0;
for (; t <= 2100; t += 70) d.update(fr([hand(0.8, 0.6)]), t);
for (const y of [0.6, 0.6, 0.6, 0.6]) { t += 70; r = d.update(fr([hand(0.8, y, false)]), t); }
check('握拳不動沒雷擊', r.score === 1 && !r.info.strike, `${r.score} ${!!r.info.strike}`);
for (const y of [0.65, 0.78, 0.92]) { t += 70; r = d.update(fr([hand(0.8, y, false)]), t); }
check('往下揮＝雷擊', r.info.strike?.id === 1, JSON.stringify(r.info.strike?.id));
// 慢慢往下移不算
d = summonHammer.create(); t = 0;
for (; t <= 2100; t += 70) d.update(fr([hand(0.8, 0.4)]), t);
let any = false;
for (let k = 0; k < 30; k++) { t += 70; r = d.update(fr([hand(0.8, 0.4 + k * 0.01, false)]), t); any ||= !!r.info.strike; }
check('慢慢往下不算', !any, any);
// 3. 握拳後張開停 0.5 秒 → 放開
let pushed = false;
for (let k = 0; k < 14; k++) { t += 70; r = d.update(fr([hand(0.8, 0.7)]), t); pushed ||= r.info.push; }
check('握拳後張開＝放開', pushed, pushed);
// 4. 手不見 → 分數掉下去
d = summonHammer.create(); t = 0;
for (; t <= 2100; t += 70) d.update(fr([hand(0.8, 0.6)]), t);
for (let k = 0; k < 25; k++) { t += 70; r = d.update(fr([]), t); }
check('手不見＝結束', r.score === 0, r.score);

// 5. 0.15.1 往下揮時手糊掉（看起來張開）不會放開
const held = () => { const d = summonHammer.create(); let t = 0; for (; t <= 2100; t += 70) d.update(fr([hand(0.8, 0.5)]), t); for (let k = 0; k < 4; k++) { t += 70; d.update(fr([hand(0.8, 0.5, false)]), t); } return [d, t]; };
[d, t] = held(); pushed = false;
for (const y of [0.55, 0.7, 0.85, 0.95, 0.95]) { t += 70; r = d.update(fr([hand(0.8, y, true)]), t); pushed ||= r.info.push; }
for (let k = 0; k < 6; k++) { t += 70; r = d.update(fr([]), t); }
check('揮動中手糊掉不放開', !pushed && r.score === 1, `${pushed} ${r.score}`);
// 6. 集雷：舉過頭停 2 秒 → charged；往下揮＝大雷擊
[d, t] = held();
for (let k = 0; k < 32; k++) { t += 70; r = d.update(fr([hand(0.8, 0.25, false)]), t); }
check('舉過頭 2 秒＝集雷', r.info.charged === true, r.info.charged);
for (const y of [0.35, 0.5, 0.65]) { t += 70; r = d.update(fr([hand(0.8, y, false)]), t); }
check('集雷後往下揮＝大雷擊', r.info.strike?.big === true, JSON.stringify(r.info.strike));
// 7. 甩鎚：頭頂畫圈 → spinning；張手 → throw
[d, t] = held(); let spun = false;
for (let k = 0; k < 24; k++) { t += 50; const an = k * 0.55; r = d.update(fr([hand(0.75 + Math.cos(an) * 0.05, 0.25 + Math.sin(an) * 0.05, false)]), t); spun ||= r.info.spinning; }
check('頭頂畫圈＝甩鎚', spun && !r.info.strike, `${spun} ${JSON.stringify(r.info.strike)}`);
let thrown = null;
for (let k = 0; k < 5; k++) { t += 50; r = d.update(fr([hand(0.75, 0.25, true)]), t); thrown ||= r.info.throw; }
check('甩著張手＝丟出去', thrown?.id === 1 && r.score === 1, JSON.stringify(thrown));
for (let k = 0; k < 20; k++) { t += 70; r = d.update(fr([hand(0.75, 0.25, true)]), t); }
check('丟出去後還握著（會飛回來）', r.score === 1 && !r.info.push, r.score);

// 8. 0.17.1 放寬：舉到額頭高度 1.3 秒就集雷；往下揮 1 個手掌就雷擊；手舉出畫面上緣也繼續集雷、不放掉
[d, t] = held();
for (let k = 0; k < 19; k++) { t += 70; r = d.update(fr([hand(0.8, 0.37, false)]), t); }
check('舉到額頭 1.3 秒＝集雷', r.info.charged === true, r.info.charged);
[d, t] = held();
for (const y of [0.55, 0.6, 0.65]) { t += 70; r = d.update(fr([hand(0.8, y, false)]), t); }
check('往下揮 1 個手掌＝雷擊', r.info.strike?.id === 1, JSON.stringify(r.info.strike));
[d, t] = held();
for (let k = 0; k < 6; k++) { t += 70; r = d.update(fr([hand(0.8, 0.2, false)]), t); }
for (let k = 0; k < 40; k++) { t += 70; r = d.update(fr([]), t); }
check('手舉出畫面上緣還握著＋集雷', r.score === 1 && r.info.charged === true, `${r.score} ${r.info.charged}`);
for (const y of [0.3, 0.55]) { t += 70; r = d.update(fr([hand(0.8, y, false)]), t); }
check('從畫面外往下揮＝大雷擊', r.info.strike?.big === true, JSON.stringify(r.info.strike));

if (fail) { console.log(`\n${fail} 項失敗`); process.exit(1); }
console.log('\n全部通過');
