import { readFileSync, writeFileSync, renameSync } from 'node:fs';

// Program time, not viewer time: a single clock for the stage and all its monitors.
const FOCUS = [16, 27, 32, 24, 35], BREAK = [9, 11, 8, 10], GOAL = 3600;
const dayOf = d => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
const fresh = day => ({day, mode:'focus', focusMs:0, breaks:0, elapsedMs:0});
const span = r => (r.mode === 'focus' ? FOCUS[r.breaks % FOCUS.length] : BREAK[(r.breaks-1) % BREAK.length]) * 1000;
const valid = (r, day) => r?.day === day && ['focus','break'].includes(r.mode)
  && [r.focusMs, r.breaks, r.elapsedMs].every(v => Number.isSafeInteger(v) && v >= 0)
  && (r.mode === 'focus' || r.breaks > 0) && r.elapsedMs < span(r);

export function makeShift(file, clock = Date.now) {
  let last = clock(), record = fresh(dayOf(new Date(last))), running = false;
  let dirty = false, lastSave = last;
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    if (valid(saved, record.day)) record = saved;
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('未读取到工位存档：'+error.message);
  }

  function save() {
    if (!dirty) return;
    try {
      writeFileSync(file+'.tmp', JSON.stringify(record), {mode:0o600});
      renameSync(file+'.tmp', file);
      dirty = false;
    } catch (error) {
      console.warn('工位统计保存失败：'+error.message);
    }
    lastSave = last;
  }
  function update(run) {
    const now = clock(), d = new Date(now), day = dayOf(d);
    let elapsed = now-last;
    // One-second heartbeat. A long suspension or wall clock jump isn't time spent performing.
    if (elapsed < 0 || elapsed > 10000) elapsed = 0;
    if (record.day !== day) {
      record = fresh(day); dirty = true;
      elapsed = Math.min(elapsed, now - new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime());
    }
    last = now;
    if (running && elapsed > 0) {
      dirty = true;
      while (elapsed > 0) {
        const limit = span(record), step = Math.min(elapsed, limit-record.elapsedMs);
        if (record.mode === 'focus') record.focusMs += step;
        record.elapsedMs += step;
        elapsed -= step;
        if (record.elapsedMs === limit) {
          record.elapsedMs = 0;
          if (record.mode === 'focus') { record.mode = 'break'; record.breaks++; }
          else record.mode = 'focus';
        }
      }
    }
    running = run;
    if (now-lastSave >= 30000 || now < lastSave) save();
    const focusSeconds = Math.floor(record.focusMs/1000);
    return {date:day, mode:record.mode, focusSeconds, breakCount:record.breaks,
      earned:Math.min(GOAL, focusSeconds), goal:GOAL, paused:!running,
      durationSeconds:span(record)/1000, remainingSeconds:Math.ceil((span(record)-record.elapsedMs)/1000)};
  }
  return {update, save};
}
