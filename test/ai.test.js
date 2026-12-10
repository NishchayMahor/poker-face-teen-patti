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

test('short-stacked AI goes all-in with a monster, packs junk', () => {
  const big = decide(PERSONAS.dolly, base({ myStrength: 0.99, me: { chips: 5 }, humanRead: null }));
  assert.equal(big.move, 'chaal');
  const junk = decide(PERSONAS.dolly, base({ myStrength: 0.1, me: { chips: 5 }, humanRead: null }));
  assert.equal(junk.move, 'pack');
});

test('the other AI raising makes a hand look worse', () => {
  const ctx = { myStrength: 0.7, humanAction: null, humanRead: null, activeCount: 2 };
  const quiet = decide(PERSONAS.bittu, base({ ...ctx, aiRaises: 0 }));
  const raised = decide(PERSONAS.bittu, base({ ...ctx, aiRaises: 3 }));
  assert.ok(raised.winP < quiet.winP);
});

test('re-raising needs a stronger hand as the stake climbs', () => {
  const ctx = { myStrength: 0.7, humanRead: null, humanAction: 'chaal', boot: 10, canRaise: true };
  assert.equal(decide(PERSONAS.bittu, base({ ...ctx, stake: 20, pot: 60 })).move, 'raise');
  assert.notEqual(decide(PERSONAS.bittu, base({ ...ctx, stake: 80, pot: 400 })).move, 'raise');
});

test('an AI that has put a lot in keeps calling instead of packing', () => {
  const ctx = { myStrength: 0.55, humanRead: null, humanAction: 'raise', stake: 80, pot: 600 };
  const fresh = decide(PERSONAS.bittu, base({ ...ctx, me: { chips: 1000, invested: 10 } }));
  const deep = decide(PERSONAS.bittu, base({ ...ctx, me: { chips: 500, invested: 400 } }));
  assert.equal(fresh.move, 'pack');
  assert.equal(deep.move, 'chaal');
});

test('no bluff raises once the stake is past double the boot', () => {
  const d = decide(PERSONAS.dolly, base({ myStrength: 0.05, humanRead: null, stake: 80, pot: 400, boot: 10, canRaise: true, rand: () => 0 }));
  assert.equal(d.move, 'pack');
});

const { notebookText } = require('../src/ai');
test('notebook stays quiet until there are enough bets', () => {
  const m = new TellModel();
  m.learn(0.8, 0.9); m.learn(0.1, 0.9);
  const nb = notebookText(m.summary());
  assert.equal(nb.headline, 'Too early to tell.');
  assert.match(nb.detail, /1 jumpy bet \(1 strong\), 1 calm \(1 strong\)/);
});
test('notebook says no pattern when the gap is small', () => {
  const m = new TellModel();
  for (let i = 0; i < 3; i++) { m.learn(0.8, i < 2 ? 0.9 : 0.2); m.learn(0.1, i < 2 ? 0.9 : 0.2); }
  assert.match(notebookText(m.summary()).headline, /No clear pattern/);
});
test('notebook names a real pattern', () => {
  const m = new TellModel();
  for (let i = 0; i < 4; i++) { m.learn(0.8, 0.9); m.learn(0.1, 0.2); }
  assert.match(notebookText(m.summary()).headline, /jumpy means you have it/);
});
