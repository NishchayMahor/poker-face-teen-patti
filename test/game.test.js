'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Game } = require('../src/game');
const { TellReader } = require('../src/tells');

function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Headless table with a fake clock: each wait() advances simulated time and
// feeds the reader, with a "nervous" human on raises.
function harness(seed, humanPolicy) {
  const tells = new TellReader({ windowMs: 5000 });
  let t = 0;
  let nervous = false;
  const tick = (ms) => {
    const end = t + ms;
    for (; t < end; t += 100) {
      tells.push({ t, pulse: nervous ? 84 : 72, breathing: 14, blink: t % 4000 < 150, expr: { neutral: nervous ? 0.4 : 0.9, surprise: nervous ? 0.5 : 0.02 } });
    }
  };
  tick(30000);
  const events = [];
  const io = {
    emit: (type, payload) => events.push({ type, payload }),
    waitPeek: async () => {},
    wait: async (ms) => { tick(ms); nervous = false; },
    humanTurn: async ({ options }) => {
      const m = humanPolicy(options);
      nervous = m === 'raise';
      return m;
    },
  };
  const game = new Game({ tells, io, rand: seeded(seed) });
  return { game, events };
}

test('plays 20 hands without breaking chip conservation', async () => {
  const { game } = harness(7, (opts) => (opts.includes('raise') ? 'raise' : opts.includes('chaal') ? 'chaal' : 'pack'));
  for (let i = 0; i < 20; i++) {
    const r = await game.playHand();
    if (!r) break;
    const total = game.players.reduce((a, p) => a + p.chips, 0);
    assert.equal(total, 3000);
  }
  assert.ok(game.handNo >= 3);
});

test('AIs leave thoughts that cite your signals', async () => {
  const { game, events } = harness(3, (opts) => (opts.includes('raise') ? 'raise' : 'chaal'));
  for (let i = 0; i < 5; i++) await game.playHand();
  const thoughts = events.filter((e) => e.type === 'thought');
  assert.ok(thoughts.length > 0);
  assert.ok(thoughts.some((e) => /pulse/.test(e.payload.thought.evidence)));
});

test('the table learns from showdowns', async () => {
  const { game } = harness(11, (opts) => (opts.includes('show') ? 'show' : opts.includes('raise') ? 'raise' : 'chaal'));
  for (let i = 0; i < 12; i++) { if (!(await game.playHand())) break; }
  assert.ok(game.model.summary().samples > 0);
});

test('no AI raise wars: stake stays under the cap, no big raise-then-pack', async () => {
  for (const seed of [1, 2, 5, 9, 13, 21]) {
    const { game, events } = harness(seed, (opts) => (opts.includes('chaal') ? 'chaal' : 'pack'));
    for (let i = 0; i < 12; i++) { if (!(await game.playHand())) break; }
    let raised = {};
    for (const { type, payload } of events) {
      if (type === 'dealt') raised = {};
      if (type !== 'move') continue;
      assert.ok(payload.state.stake <= game.stakeCap);
      if (payload.move === 'raise') raised[payload.who] = true;
      if (payload.move === 'pack' && payload.who !== 'you' && raised[payload.who]) {
        assert.ok(payload.state.stake <= game.boot * 8, `seed ${seed}: ${payload.who} packed at stake ${payload.state.stake} after raising`);
      }
    }
  }
});
