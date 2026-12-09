'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { evaluate, compare, strength } = require('../src/cards');

const h = (s) => s.split(' ').map((t) => {
  const suit = t.slice(-1);
  const r = t.slice(0, -1);
  const rank = { J: 11, Q: 12, K: 13, A: 14 }[r] || Number(r);
  return { rank, suit };
});

test('categories', () => {
  assert.equal(evaluate(h('7♠ 7♥ 7♦')).name, 'Trail');
  assert.equal(evaluate(h('5♥ 6♥ 4♥')).name, 'Pure sequence');
  assert.equal(evaluate(h('5♥ 6♠ 4♥')).name, 'Sequence');
  assert.equal(evaluate(h('2♥ 9♥ K♥')).name, 'Color');
  assert.equal(evaluate(h('9♠ 9♥ K♦')).name, 'Pair');
  assert.equal(evaluate(h('2♠ 9♥ K♦')).name, 'High card');
});

test('ordering', () => {
  assert.ok(compare(h('2♠ 2♥ 2♦'), h('A♥ K♥ Q♥')) > 0, 'trail beats pure sequence');
  assert.ok(compare(h('A♠ K♥ Q♦'), h('A♠ 2♥ 3♦')) > 0, 'AKQ beats A23');
  assert.ok(compare(h('A♠ 2♥ 3♦'), h('K♠ Q♥ J♦')) > 0, 'A23 beats KQJ');
  assert.ok(compare(h('4♠ 3♥ 2♦'), h('A♥ K♥ 9♥')) > 0, 'sequence beats color');
  assert.ok(compare(h('9♠ 9♥ K♦'), h('9♣ 9♦ Q♠')) > 0, 'pair kicker');
  assert.ok(compare(h('A♠ 3♥ 2♦'), h('K♠ Q♥ 10♦')) > 0, 'A-high beats K-high');
  assert.equal(compare(h('A♠ K♥ 9♦'), h('A♣ K♦ 9♠')), 0);
});

test('strength percentile', () => {
  assert.ok(strength(h('A♠ A♥ A♦')) > 0.999);
  assert.ok(strength(h('5♠ 3♥ 2♦')) < 0.01);
  const pair = strength(h('9♠ 9♥ K♦'));
  assert.ok(pair > 0.75 && pair < 0.95, `pair percentile ${pair}`);
});
