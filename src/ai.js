'use strict';
// AI opponents. Each one plays its cards AND reads your tells.
//
// The key idea: they don't "know" what a tell means. They start with a hunch
// (most uncles assume a jumpy pulse on a raise means a bluff), then update it
// from every showdown where your cards get revealed. Keep a poker face and
// they have nothing to work with. Fake a tell on a monster hand and you can
// teach them the wrong lesson.

const PERSONAS = {
  bittu: {
    id: 'bittu',
    name: 'Bittu Mama',
    blurb: 'Retired bank cashier. Counts your heartbeats like he counted notes.',
    tightness: 0.55,   // how strong a hand he wants before putting chips in
    bluffRate: 0.08,
    readTrust: 0.9,    // how much the tell read moves his estimate
    favorite: 'pulse',
    lines: {
      readHigh: ['Arre, your pulse is doing bhangra.', 'Beta, I can see that vein from here.', 'Heart is running faster than the Rajdhani.'],
      readLow: ['Hmm. Ice cold. I don\'t like it.', 'Too calm. Suspicious.', 'Pulse flat like my pension.'],
      pack: ['Mama is out. Enjoy.', 'Pack. Not today.'],
      raise: ['Double it. Let us see your heart now.', 'Raise! Chalo, sweat a little.'],
      chaal: ['Chaal.', 'I am staying. For now.'],
      show: ['Show. Let us see who was lying.'],
      win: ['Hah! Read you like the Sunday paper.'],
      lose: ['Arre yaar. Next hand.'],
    },
  },
  dolly: {
    id: 'dolly',
    name: 'Dolly Aunty',
    blurb: 'Kitty-party champion. Reads faces for a living. Has never lost a staring contest.',
    tightness: 0.45,
    bluffRate: 0.18,
    readTrust: 0.75,
    favorite: 'expr',
    lines: {
      readHigh: ['That little smile? I saw it, beta.', 'You blinked like a tubelight.', 'Your face just told me everything.'],
      readLow: ['Poker face, haan? Very nice.', 'Not even one blink. Who taught you?', 'Stone face. Like my sister-in-law.'],
      pack: ['Fine, fine. Pack.', 'I will let you have this one, sweetie.'],
      raise: ['Raise, darling.', 'Let\'s make it interesting.'],
      chaal: ['Chaal, ji.', 'Okay, I\'m in.'],
      show: ['Show karo. Let me see.'],
      win: ['Aunty always knows.'],
      lose: ['Hmph. Beginner\'s luck.'],
    },
  },
};

const pick = (arr, rand = Math.random) => arr[Math.floor(rand() * arr.length)];
const sigmoid = (x) => 1 / (1 + Math.exp(-x));

// What the table has learned about one human across the session.
// Two Beta counters: P(strong hand | big tell) and P(strong hand | calm).
class TellModel {
  constructor() {
    // Prior: big tell on a bet usually means a weak hand (a bluff).
    this.high = { strong: 1, weak: 2 };
    this.low = { strong: 2, weak: 1.5 };
    this.history = [];
  }
  pStrong(tellScore) {
    const b = tellScore >= 0.45 ? this.high : this.low;
    return b.strong / (b.strong + b.weak);
  }
  learn(tellScore, humanStrength) {
    const b = tellScore >= 0.45 ? this.high : this.low;
    if (humanStrength >= 0.6) b.strong += 1; else b.weak += 1;
    this.history.push({ tellScore, humanStrength });
  }
  summary() {
    const jumpy = this.history.filter((h) => h.tellScore >= 0.45);
    const calm = this.history.filter((h) => h.tellScore < 0.45);
    const strong = (xs) => xs.filter((h) => h.humanStrength >= 0.6).length;
    return {
      bigTellMeansStrong: this.pStrong(1),
      calmMeansStrong: this.pStrong(0),
      samples: this.history.length,
      jumpy: { bets: jumpy.length, strong: strong(jumpy) },
      calm: { bets: calm.length, strong: strong(calm) },
    };
  }
}

// Decide an AI move.
// ctx: { me, myStrength, stake, pot, activeCount, round, humanRead, humanAction, model,
//        canShow, canRaise, boot, aiRaises, rand }
// humanRead: null or { score, confidence, parts, deltas } from TellReader for the human's last action.
function decide(persona, ctx) {
  const rand = ctx.rand || Math.random;
  const { myStrength, stake, me } = ctx;

  // Belief about the human's hand, from the action alone.
  let humanBelief = ctx.humanAction === 'raise' ? 0.68 : ctx.humanAction === 'chaal' ? 0.55 : 0.5;
  let thought = null;

  if (ctx.humanRead && ctx.humanRead.confidence > 0.15) {
    const learned = ctx.model.pStrong(ctx.humanRead.score);
    const w = persona.readTrust * ctx.humanRead.confidence;
    humanBelief = humanBelief * (1 - w) + learned * w;
    const big = ctx.humanRead.score >= 0.45;
    const reading = big
      ? (learned < 0.5 ? 'bluffing' : 'holding something big')
      : (learned < 0.5 ? 'weak' : 'quietly strong');
    thought = {
      big,
      reading,
      line: pick(big ? persona.lines.readHigh : persona.lines.readLow, rand),
      evidence: describeEvidence(ctx.humanRead),
    };
  }

  // The other AI's raises are evidence too: each one says "I have something".
  const aiThreat = ctx.aiRaises ? Math.min(0.85, 0.6 + 0.08 * ctx.aiRaises) : 0;
  const oppBelief = Math.max(humanBelief, aiThreat);

  // Rough win chance vs. the strongest-looking opponent, discounted for extras.
  let winP = sigmoid((myStrength - oppBelief) * 7);
  if (ctx.activeCount > 2) winP *= 0.85;

  // Calling: weigh the price against the pot (pot odds), and stick with a hand
  // you've already put a lot into instead of folding a big investment.
  const boot = ctx.boot || 10;
  const potOdds = stake / Math.max(1, ctx.pot + stake);
  const invested = me.invested || 0;
  const committed = invested / Math.max(1, invested + me.chips);
  const callBar = persona.tightness * 0.6 + potOdds * 0.3 - committed * 0.3;
  // Every doubling already in the pot makes a re-raise need a stronger hand.
  const doublings = Math.log2(Math.max(1, stake / boot));
  const raiseBar = 0.72 - (1 - persona.tightness) * 0.1 + doublings * 0.05;
  const canRaise = ctx.canRaise ?? (me.chips >= stake * 2 && ctx.round < 4);

  let move;
  if (me.chips < stake) move = winP > callBar ? 'chaal' : 'pack'; // all-in or out
  else if (ctx.canShow && ctx.round >= 2 && winP > 0.5) move = 'show';
  else if (canRaise && winP > raiseBar) move = 'raise';
  else if (winP > callBar) move = 'chaal';
  // Bluff only while it's cheap, so a failed bluff doesn't end in a big fold.
  else if (canRaise && stake <= boot * 2 && rand() < persona.bluffRate) move = 'raise';
  else move = 'pack';

  return { move, line: pick(persona.lines[move], rand), thought, winP, humanBelief };
}

function describeEvidence(read) {
  const bits = [];
  const d = read.deltas || {};
  if (d.pulse != null && Math.abs(d.pulse) >= 2) bits.push(`pulse ${d.pulse > 0 ? '+' : ''}${d.pulse.toFixed(0)} bpm`);
  if (d.blink != null && Math.abs(d.blink) >= 1) bits.push(`blinks ${d.blink > 0 ? '+' : ''}${d.blink.toFixed(1)}`);
  if (d.breathing != null && Math.abs(d.breathing) >= 1.5) bits.push(`breathing ${d.breathing > 0 ? '+' : ''}${d.breathing.toFixed(0)}/min`);
  if (d.expr != null && d.expr >= 0.1) bits.push('a flicker on your face');
  return bits.length ? bits.join(', ') : 'nothing much';
}

// Plain-language notebook text. Only claims a pattern when there are at
// least MIN_BETS revealed bets on each side and the gap is big enough to see.
const MIN_BETS = 3;
const MIN_GAP = 0.25;
function notebookText(sum) {
  const { jumpy, calm } = sum;
  if (sum.samples === 0) {
    return { headline: 'Nothing written yet.', detail: 'They only learn when your cards are shown. Until then they assume a jumpy raise is a bluff.' };
  }
  const counts = `Seen at showdowns: ${jumpy.bets} jumpy bet${jumpy.bets === 1 ? '' : 's'} (${jumpy.strong} strong), ${calm.bets} calm (${calm.strong} strong).`;
  if (jumpy.bets < MIN_BETS || calm.bets < MIN_BETS) {
    const need = Math.max(0, MIN_BETS - jumpy.bets) + Math.max(0, MIN_BETS - calm.bets);
    return { headline: 'Too early to tell.', detail: `${counts} Needs ${need} more to trust a pattern.` };
  }
  const rj = jumpy.strong / jumpy.bets;
  const rc = calm.strong / calm.bets;
  if (Math.abs(rj - rc) < MIN_GAP) {
    return { headline: 'No clear pattern. Your tells are not giving you away.', detail: counts };
  }
  return {
    headline: rj > rc ? 'They have you: jumpy means you have it.' : 'They have you: jumpy means you are bluffing.',
    detail: `${counts} Strong ${Math.round(rj * 100)}% when jumpy vs ${Math.round(rc * 100)}% when calm.`,
  };
}

module.exports = { PERSONAS, TellModel, decide, describeEvidence, pick, notebookText, MIN_BETS };
