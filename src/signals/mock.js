'use strict';
// Mock signals for developing without a camera or API key.
// Hold the N key (or set nervousness) to fake a tell: pulse climbs,
// blinks speed up, breathing quickens and the face leaves neutral.
// Mock mode is clearly labelled in the UI and never used in the demo video.

function createMockSource({ onSample, onStatus, hz = 10, rand = Math.random }) {
  let timer = null;
  let nervous = 0;      // 0..1 target
  let level = 0;        // smoothed
  let pulse = 72;
  let nextBlink = 0;
  let blinkUntil = 0;
  const api = {
    kind: 'mock',
    setNervous(v) { nervous = Math.max(0, Math.min(1, v)); },
    start() {
      onStatus && onStatus({ kind: 'processing', name: 'Running (mock)' });
      onStatus && onStatus({ kind: 'validation', ok: true, name: 'Ok', hint: 'mock signals' });
      timer = setInterval(() => {
        const t = performance.now();
        level += (nervous - level) * 0.15;
        pulse += ((72 + level * 14) - pulse) * 0.08 + (rand() - 0.5) * 0.6;
        if (t >= nextBlink) {
          blinkUntil = t + 150;
          const gap = 4200 - level * 3200;
          nextBlink = t + gap * (0.6 + rand() * 0.8);
        }
        const surprise = Math.min(1, level * 0.7 + rand() * 0.05);
        onSample({
          t,
          pulse,
          breathing: 14 + level * 5 + (rand() - 0.5) * 0.4,
          blink: t < blinkUntil,
          expr: { neutral: 1 - surprise, surprise, happy: 0.03 },
        });
      }, 1000 / hz);
      return Promise.resolve();
    },
    stop() { clearInterval(timer); timer = null; return Promise.resolve(); },
  };
  return api;
}

module.exports = { createMockSource };
