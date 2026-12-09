'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { PERSONAS, TellModel, decide } = require('../src/ai');

const base = (over) => ({
  me: { chips: 1000 }, stake: 20, pot: 60, activeCount: 2, round: 1,
  humanAction: 'raise', canShow: false, rand: () => 0.99, model: new TellModel(), ...over,
});

test('model learns that your big tells mean a strong hand', () => {
  const m = new TellModel();
  const before = m.pStrong(0.9);
  for (let i = 0; i < 6; i++) m.learn(0.8, 0.9);
  assert.ok(m.pStrong(0.9) > before + 0.3);
});

test('a big tell on a raise makes Bittu call lighter (prior says bluff)', () => {
  const p = PERSONAS.bittu;
  const myStrength = 0.6;
  const noRead = decide(p, base({ myStrength, humanRead: null }));
  const bigTell = decide(p, base({ myStrength, humanRead: { score: 0.9, confidence: 1, deltas: { pulse: 10 } } }));
  assert.ok(bigTell.winP > noRead.winP);
  assert.equal(bigTell.thought.reading, 'bluffing');
  assert.match(bigTell.thought.evidence, /pulse \+10 bpm/);
});

test('low-confidence reads are ignored', () => {
  const d = decide(PERSONAS.dolly, base({ myStrength: 0.5, humanRead: { score: 1, confidence: 0.05, deltas: {} } }));
  assert.equal(d.thought, null);
});

test('broke AI packs', () => {
  const d = decide(PERSONAS.dolly, base({ myStrength: 0.99, me: { chips: 5 }, humanRead: null }));
  assert.equal(d.move, 'pack');
});
