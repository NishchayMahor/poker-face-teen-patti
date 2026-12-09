'use strict';
const test = require('node:test');
const assert = require('node:assert');
// sampleFrom is pure; load it without the Electron renderer SDK.
const Module = require('node:module');
const orig = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@smartspectra/node-sdk/renderer') return { SmartSpectraSDK: class {}, ProcessingStatus: {}, ValidationCode: {}, breathingMetrics: [], cardioMetrics: [], faceMetrics: [] };
  if (req === '@smartspectra/node-sdk/messages') return { decodeMetrics: () => null };
  return orig.call(this, req, ...rest);
};
const { sampleFrom } = require('../src/signals/live');
Module._load = orig;

test('decoded Metrics payload becomes a flat sample', () => {
  const m = {
    cardio: { pulseRate: [{ value: 70 }, { value: 76.5 }], hrv: [{ rmssd: 41 }] },
    breathing: { rate: [{ value: 15 }] },
    face: {
      blinking: [{ detected: false }, { detected: true }],
      expression: [{ stable: true, scores: [{ type: 6, confidence: 60 }, { type: 8, confidence: 30 }] }],
    },
  };
  const s = sampleFrom(m, 123);
  assert.deepEqual(s, { t: 123, pulse: 76.5, breathing: 15, hrv: 41, blink: true, expr: { neutral: 0.6, surprise: 0.3 } });
});

test('empty payload gives only a timestamp', () => {
  assert.deepEqual(sampleFrom({}, 5), { t: 5 });
});
