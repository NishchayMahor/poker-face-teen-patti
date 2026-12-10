'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { runCalibration } = require('../src/calibrate');

function run({ pulseAt = Infinity, freshFrom = 0, ...opts }) {
  let t = 0;
  const ticks = [];
  return runCalibration({
    sleep: async () => { t += 1; },
    isFresh: () => t > freshFrom,
    hasPulse: () => t >= pulseAt,
    onTick: (s) => ticks.push(s.phase),
    ...opts,
  }).then((r) => ({ ...r, t, ticks }));
}

test('mock mode: plain countdown, no pulse wait', async () => {
  const r = await run({ seconds: 8 });
  assert.equal(r.t, 8);
  assert.equal(r.ticks.at(-1), 'done');
});

test('live: waits past the countdown until the first pulse', async () => {
  const r = await run({ seconds: 20, maxSeconds: 45, needPulse: true, pulseAt: 31 });
  assert.equal(r.t, 31);
  assert.equal(r.pulse, true);
  assert.ok(r.ticks.includes('waitPulse'));
});

test('live: pulse already there, ends at 20 s', async () => {
  const r = await run({ seconds: 20, maxSeconds: 45, needPulse: true, pulseAt: 5 });
  assert.equal(r.t, 20);
});

test('live: gives up on pulse after 45 s of signal', async () => {
  const r = await run({ seconds: 20, maxSeconds: 45, needPulse: true });
  assert.equal(r.elapsed, 45);
  assert.equal(r.pulse, false);
  assert.equal(r.ticks.at(-1), 'noPulse');
});

test('time without a face does not count', async () => {
  const r = await run({ seconds: 20, maxSeconds: 45, needPulse: true, freshFrom: 10, pulseAt: 0 });
  assert.equal(r.t, 30);
  assert.ok(r.ticks.slice(1, 11).every((p) => p === 'noFace'));
});
