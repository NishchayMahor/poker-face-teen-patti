'use strict';
// Teen Patti cards: deck, hand ranking, comparison and a strength percentile.
// Ranking (high to low): Trail, Pure sequence, Sequence, Color, Pair, High card.
// A-K-Q is the top sequence, A-2-3 the second, then K-Q-J down to 4-3-2.

const SUITS = ['♠', '♥', '♦', '♣'];
const RANK_LABEL = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const CATEGORY = ['High card', 'Pair', 'Color', 'Sequence', 'Pure sequence', 'Trail'];

function newDeck() {
  const deck = [];
  for (const suit of SUITS) for (let rank = 2; rank <= 14; rank++) deck.push({ rank, suit });
  return deck;
}

function shuffle(deck, rand = Math.random) {
  const d = deck.slice();
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

const label = (c) => `${RANK_LABEL[c.rank] || c.rank}${c.suit}`;

// Returns a sequence value or 0. AKQ=16, A23=15, otherwise the top rank.
function sequenceValue(ranksDesc) {
  const [a, b, c] = ranksDesc;
  if (a === 14 && b === 13 && c === 12) return 16;
  if (a === 14 && b === 3 && c === 2) return 15;
  if (a - b === 1 && b - c === 1) return a;
  return 0;
}

function evaluate(hand) {
  const r = hand.map((c) => c.rank).sort((x, y) => y - x);
  const flush = hand[0].suit === hand[1].suit && hand[1].suit === hand[2].suit;
  const seq = sequenceValue(r);
  let cat;
  let tiebreak;
  if (r[0] === r[1] && r[1] === r[2]) { cat = 5; tiebreak = [r[0]]; }
  else if (seq && flush) { cat = 4; tiebreak = [seq]; }
  else if (seq) { cat = 3; tiebreak = [seq]; }
  else if (flush) { cat = 2; tiebreak = r; }
  else if (r[0] === r[1] || r[1] === r[2]) {
    const pair = r[1];
    const kicker = r[0] === r[1] ? r[2] : r[0];
    cat = 1; tiebreak = [pair, kicker];
  } else { cat = 0; tiebreak = r; }
  return { cat, tiebreak, name: CATEGORY[cat] };
}

// Single sortable number for a hand.
function score(hand) {
  const e = evaluate(hand);
  let s = e.cat;
  for (let i = 0; i < 3; i++) s = s * 20 + (e.tiebreak[i] || 0);
  return s;
}

const compare = (a, b) => score(a) - score(b);

// Percentile of a hand among all 22,100 three-card hands (0..1).
let sortedScores = null;
function allScores() {
  if (sortedScores) return sortedScores;
  const deck = newDeck();
  const out = [];
  for (let i = 0; i < 52; i++)
    for (let j = i + 1; j < 52; j++)
      for (let k = j + 1; k < 52; k++) out.push(score([deck[i], deck[j], deck[k]]));
  sortedScores = Float64Array.from(out).sort();
  return sortedScores;
}

function strength(hand) {
  const s = score(hand);
  const arr = allScores();
  let lo = 0, hi = arr.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < s) lo = m + 1; else hi = m; }
  return lo / arr.length; // fraction of hands strictly beaten
}

module.exports = { SUITS, newDeck, shuffle, evaluate, score, compare, strength, label };
