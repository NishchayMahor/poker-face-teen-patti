'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { TellReader } = require('../src/tells');

// 10 Hz synthetic stream.
function feed(reader, fromMs, toMs, fn) {
  for (let t = fromMs; t < toMs; t += 100) reader.push({ t, ...fn(t) });
}
const calm = (t) => ({ pulse: 72 + Math.sin(t / 900), breathing: 14, blink: t % 4000 < 150, expr: { neutral: 0.9, happy: 0.05 } });

test('calm window scores low', () => {
  const r = new TellReader();
  feed(r, 0, 30000, calm);
  const id = r.markEvent('chaal', 30000);
  feed(r, 30000, 36000, calm);
  const read = r.readEvent(id);
  assert.ok(read.score < 0.2, `calm score ${read.score}`);
  assert.ok(read.confidence > 0.5);
});

test('pulse spike + blink burst + surprise scores high', () => {
  const r = new TellReader();
  feed(r, 0, 30000, calm);
  const id = r.markEvent('raise', 30000);
  feed(r, 30000, 36000, (t) => ({
    pulse: 72 + Math.min(10, (t - 30000) / 300),
    breathing: 18,
    blink: t % 800 < 150,
    expr: { neutral: 0.3, surprise: 0.6 },
  }));
  const read = r.readEvent(id);
  assert.ok(read.score > 0.7, `tell score ${read.score}`);
  assert.ok(read.deltas.pulse > 8);
});

test('event windows are excluded from later baselines', () => {
  const r = new TellReader();
  feed(r, 0, 20000, calm);
  r.markEvent('raise', 20000);
  feed(r, 20000, 25000, () => ({ pulse: 95, breathing: 14, expr: { neutral: 0.9 } }));
  feed(r, 25000, 40000, calm);
  const base = r.baseline(40000);
  assert.ok(base.pulse < 75, `baseline pulse ${base.pulse}`);
});

test('missing signals still give a score from what is present', () => {
  const r = new TellReader();
  feed(r, 0, 20000, () => ({ pulse: 70 }));
  const id = r.markEvent('peek', 20000);
  feed(r, 20000, 25000, () => ({ pulse: 80 }));
  const read = r.readEvent(id);
  assert.ok(read.score > 0.9);
  assert.deepEqual(Object.keys(read.parts), ['pulse']);
});
