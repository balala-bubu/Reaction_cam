// 診斷資料只保留手、身體關節與相對時間。不可把整份 frame 寫入（含臉、音訊與遮罩）。
import { Tracking3D } from './tracking-3d.js';
import gun from '../detectors/finger-gun.js';
import claws from '../detectors/claw-flick.js';

export function snapshot(frame, now, start) {
  return {
    t: Math.round(now - start), aspect: frame.aspect || 1,
    hands: (frame.hands || []).map(h => ({
      side: h.side || '', sampleAt: Math.round((h.sampleAt ?? now) - start), pts: Array.from(h.pts),
    })),
    pose: frame.pose ? { sampleAt: Math.round((frame.pose.sampleAt ?? now) - start), pts: Array.from(frame.pose.pts) } : null,
  };
}

export function validateClip(data) {
  const vector = (a, n) => Array.isArray(a) && a.length === n && a.every(x => Number.isFinite(x) && Math.abs(x) <= 20);
  const ok = data?.version === 1 && Array.isArray(data.frames) && data.frames.length > 0 &&
    data.frames.length <= 600 && data.frames.every((f, i, frames) =>
      Number.isFinite(f.t) && f.t >= (i ? frames[i-1].t : 0) && f.t <= 15000 &&
      Number.isFinite(f.aspect) && f.aspect >= 0.2 && f.aspect <= 5 &&
      (!f.pose || (vector(f.pose.pts, 132) && (f.pose.sampleAt == null || Number.isFinite(f.pose.sampleAt)))) &&
      Array.isArray(f.hands) && f.hands.length <= 2 && f.hands.every(h =>
        ['', 'Left', 'Right'].includes(h.side) && Number.isFinite(h.sampleAt) && vector(h.pts, 63)));
  if (!ok) throw Error('請選擇有效的 Reaction Cam 動作紀錄');
  return data.frames;
}

// 每次重播建立獨立判斷器；不呼叫會議中的引擎、音效或攝影機。
export function analyze(frames, settings) {
  const tracker = new Tracking3D();
  const g = gun.create(), c = claws.create();
  let previous = 0, shot = 0;
  return frames.map(f => {
    const a = g.update(f, f.t, settings?.reactions?.['finger-gun']);
    const b = c.update(f, f.t, settings?.reactions?.claws);
    const events = [];
    if (a.info.shot && a.info.shot.id !== shot) { shot = a.info.shot.id; events.push('指槍'); }
    if (b.score !== previous) events.push(b.score ? '金屬爪伸出' : '金屬爪收回');
    previous = b.score;
    return { anchors: tracker.update(f, f.t), events, gun: a.info.text, claws: b.info.text, active: !!b.score };
  });
}
