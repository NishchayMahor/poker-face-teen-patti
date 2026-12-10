'use strict';
// Calibration loop, kept free of the DOM so it can be tested.
// Counts down `seconds` of time with a fresh signal. If `needPulse` is set and
// no pulse reading has arrived when the count hits zero, it keeps waiting
// (pulse often needs ~30 s to appear) until `maxSeconds` of signal time have
// passed, then moves on without it.
async function runCalibration({ seconds, maxSeconds = seconds, needPulse = false, sleep, isFresh, hasPulse, onTick }) {
  let left = seconds;
  let elapsed = 0;
  onTick({ phase: 'count', left, progress: 0 });
  while (true) {
    await sleep(1000);
    if (!isFresh()) { onTick({ phase: 'noFace', left, progress: (seconds - left) / seconds }); continue; }
    elapsed += 1;
    if (left > 0) left -= 1;
    if (left > 0) { onTick({ phase: 'count', left, progress: (seconds - left) / seconds }); continue; }
    if (!needPulse || hasPulse()) { onTick({ phase: 'done', left: 0, progress: 1 }); return { pulse: true, elapsed }; }
    if (elapsed >= maxSeconds) { onTick({ phase: 'noPulse', left: 0, progress: 1 }); return { pulse: false, elapsed }; }
    onTick({ phase: 'waitPulse', left: 0, progress: 1, waited: elapsed - seconds, maxWait: maxSeconds - seconds });
  }
}

module.exports = { runCalibration };
