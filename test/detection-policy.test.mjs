import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DetectionPolicy, handMode } from '../src/lib/detection-policy.js';
import { mergeSettings } from '../src/lib/settings.js';
import { DetectorClient } from '../src/page/detector-client.js';

test('舊設定預設使用自動模式，不顯示骨架', () => {
  const s = mergeSettings({ holdMs: 350 });
  assert.deepEqual([s.detectionWidth, s.handCadence, s.previewSkeleton, s.holdMs], ['auto', 'auto', false, 350]);
});

test('固定寬度保留比例，不放大小畫面', () => {
  const p = new DetectionPolicy();
  for (const width of [384, 640, 960, 1280]) {
    assert.deepEqual(p.size(1920, 1080, width), [width, width * 9 / 16]);
  }
  assert.deepEqual(p.size(320, 240, 960), [320, 240]);
  assert.deepEqual(p.size(1080, 1920, 640), [640, 1138]);
});

test('自動調整需足夠樣本，穩定時保持原檔，手動切換清除舊資料', () => {
  const p = new DetectionPolicy();
  const width = () => p.size(1280, 720, 'auto')[0];
  const feed = (ms, n = 20) => { for (let i = 0; i < n; i++) p.observe(ms); };
  assert.equal(width(), 640);
  feed(90, 19); assert.equal(width(), 640);
  feed(90, 1); assert.equal(width(), 384);
  feed(20); assert.equal(width(), 640);
  feed(20, 40); assert.equal(width(), 960);
  feed(48); assert.equal(width(), 960);
  p.size(1280, 720, 1280);
  feed(150); assert.equal(p.size(1280, 720, 1280)[0], 1280);
  assert.equal(width(), 640);
});

test('未啟用手勢時不額外推論，錄製時強制每次偵測', () => {
  assert.equal(handMode(false, 'every', false), false);
  assert.equal(handMode('fast', 'alternate', false), true);
  assert.equal(handMode(true, 'every', false), 'fast');
  assert.equal(handMode(true, 'auto', false), true);
  assert.equal(handMode('fast', 'auto', false), 'fast');
  assert.equal(handMode(true, 'alternate', true), 'fast');
});

test('延遲回傳不取代新結果，重用手部資料不計入手部頻率', () => {
  const d = Object.create(DetectorClient.prototype);
  let frames = 0;
  Object.assign(d, { _count: 0, _hands: 0, _fpsT: performance.now(), policy: new DetectionPolicy(),
    sentAt: 30, inflight: true, onResult: () => frames++ });
  d._onMessage({ type: 'result', id: 10, handFresh: true });
  assert.equal(d.inflight, true);
  d._onMessage({ type: 'result', id: 30, handFresh: true });
  d.inflight = true; d.sentAt = 50;
  d._onMessage({ type: 'result', id: 50, hands: [{}] });
  assert.deepEqual([frames, d._hands], [2, 1]);
});
