'use strict';
// TellReader: turns a stream of SmartSpectra samples into "tells".
//
// A tell is a change from YOUR OWN baseline in a short window right after a
// game moment (peeking at cards, betting, raising). It is a game mechanic,
// not a lie detector: a jump only means "something changed", and the AI
// players have to learn over the session what your changes actually mean.
//
// Sample shape (any field may be missing):
//   { t: ms, pulse: bpm, breathing: breaths/min, blink: bool, expr: {neutral, happy, surprise, fear, ...} in 0..1 }

const WEIGHTS = { pulse: 0.35, blink: 0.25, breathing: 0.15, expr: 0.25 };
// Change that counts as a "full" tell for each signal.
const FULL_SCALE = { pulse: 8, blink: 3, breathing: 4, expr: 0.35 };

const median = (xs) => {
  if (!xs.length) return null;
  const s = xs.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const clamp01 = (x) => Math.max(0, Math.min(1, x));

// Non-neutral expression intensity: how far the face is from neutral.
function exprIntensity(expr) {
  if (!expr) return null;
  const neutral = expr.neutral ?? 0;
  let other = 0;
  for (const [k, v] of Object.entries(expr)) if (k !== 'neutral') other = Math.max(other, v);
  return clamp01(other * 0.7 + (1 - neutral) * 0.3);
}

class TellReader {
  constructor({ windowMs = 5000, baselineMs = 45000, keepMs = 180000 } = {}) {
    this.windowMs = windowMs;
    this.baselineMs = baselineMs;
    this.keepMs = keepMs;
    this.samples = [];
    this.blinkTimes = [];
    this.events = [];
    this._lastBlink = false;
    this._nextId = 1;
  }

  push(sample) {
    const s = { ...sample, exprI: exprIntensity(sample.expr) };
    this.samples.push(s);
    if (sample.blink === true && !this._lastBlink) this.blinkTimes.push(s.t);
    if (sample.blink !== undefined) this._lastBlink = sample.blink === true;
    const cutoff = s.t - this.keepMs;
    while (this.samples.length && this.samples[0].t < cutoff) this.samples.shift();
    while (this.blinkTimes.length && this.blinkTimes[0] < cutoff) this.blinkTimes.shift();
  }

  now() { return this.samples.length ? this.samples[this.samples.length - 1].t : 0; }

  _inEventWindow(t) {
    return this.events.some((e) => t >= e.t && t < e.t + this.windowMs);
  }

  // Calm reference: samples in the last baselineMs before `before`,
  // skipping time that was inside an earlier event window.
  baseline(before = this.now()) {
    const from = before - this.baselineMs;
    const calm = this.samples.filter((s) => s.t >= from && s.t < before && !this._inEventWindow(s.t));
    const pick = (k) => median(calm.map((s) => s[k]).filter((v) => typeof v === 'number'));
    const calmBlinks = this.blinkTimes.filter((t) => t >= from && t < before && !this._inEventWindow(t));
    const calmSpan = calm.length > 1 ? (calm[calm.length - 1].t - calm[0].t) : 0;
    return {
      pulse: pick('pulse'),
      breathing: pick('breathing'),
      exprI: pick('exprI'),
      // blinks per windowMs
      blinkRate: calmSpan > 3000 && calm.some((x) => x.blink !== undefined)
        ? (calmBlinks.length / calmSpan) * this.windowMs : null,
      n: calm.length,
    };
  }

  // Compare [from, to) against the baseline taken before `from`.
  measure(from, to) {
    const base = this.baseline(from);
    const win = this.samples.filter((s) => s.t >= from && s.t < to);
    const val = (k) => mean(win.map((s) => s[k]).filter((v) => typeof v === 'number'));
    // Use the peak for pulse/expression: a tell is a spike, not an average.
    const peak = (k) => {
      const xs = win.map((s) => s[k]).filter((v) => typeof v === 'number');
      return xs.length ? Math.max(...xs) : null;
    };
    const blinks = this.blinkTimes.filter((t) => t >= from && t < to).length;
    const span = Math.max(1, to - from);
    const deltas = {
      pulse: base.pulse != null && peak('pulse') != null ? peak('pulse') - base.pulse : null,
      breathing: base.breathing != null && val('breathing') != null ? val('breathing') - base.breathing : null,
      blink: base.blinkRate != null ? (blinks / span) * this.windowMs - base.blinkRate : null,
      expr: base.exprI != null && peak('exprI') != null ? peak('exprI') - base.exprI : null,
    };
    let wsum = 0;
    let score = 0;
    const parts = {};
    for (const k of Object.keys(WEIGHTS)) {
      if (deltas[k] == null) continue;
      // Only increases count as tells (racing pulse, blink burst, a flash of expression).
      const p = clamp01(deltas[k] / FULL_SCALE[k]);
      parts[k] = p;
      score += WEIGHTS[k] * p;
      wsum += WEIGHTS[k];
    }
    const confidence = clamp01(win.length / 10) * clamp01(base.n / 30) * wsum;
    return { score: wsum ? score / wsum : 0, parts, deltas, base, confidence, samples: win.length };
  }

  // Mark a game moment. The window closes windowMs later.
  markEvent(label, t = this.now()) {
    const e = { id: this._nextId++, label, t };
    this.events.push(e);
    if (this.events.length > 50) this.events.shift();
    return e.id;
  }

  readEvent(id) {
    const e = this.events.find((x) => x.id === id);
    if (!e) return null;
    return { label: e.label, ...this.measure(e.t, e.t + this.windowMs) };
  }

  // Live "tension" gauge: the last few seconds against the calm baseline.
  live(spanMs = 4000) {
    const t = this.now();
    return this.measure(t - spanMs, t + 1);
  }
}

module.exports = { TellReader, exprIntensity, WEIGHTS, FULL_SCALE };
