'use strict';
// Teen Patti table loop: you vs. Bittu Mama vs. Dolly Aunty.
// Simplified house rules: everyone plays "seen", boot of 10, chaal pays the
// current stake, raise doubles it up to a stake limit (boot x 16), show only
// when two players are left, automatic showdown after maxRounds orbits.

const cards = require('./cards');
const { PERSONAS, TellModel, decide, pick } = require('./ai');

class Game {
  // io: { emit(type, payload), humanTurn(options) -> Promise<move>, waitPeek() -> Promise, wait(ms) -> Promise }
  constructor({ tells, io, rand = Math.random, boot = 10, startChips = 1000, maxRounds = 4, stakeCap, windowMs }) {
    this.tells = tells;
    this.io = io;
    this.rand = rand;
    this.boot = boot;
    this.maxRounds = maxRounds;
    this.stakeCap = stakeCap ?? boot * 16;
    this.windowMs = windowMs ?? tells.windowMs;
    this.model = new TellModel();
    this.players = [
      { id: 'you', name: 'You', chips: startChips, human: true },
      { id: 'bittu', name: PERSONAS.bittu.name, chips: startChips, persona: PERSONAS.bittu },
      { id: 'dolly', name: PERSONAS.dolly.name, chips: startChips, persona: PERSONAS.dolly },
    ];
    this.handNo = 0;
    this.log = [];
  }

  emit(type, payload = {}) {
    this.io.emit(type, { ...payload, state: this.snapshot() });
  }

  snapshot() {
    return {
      handNo: this.handNo,
      pot: this.pot,
      stake: this.stake,
      round: this.round,
      players: this.players.map((p) => ({
        id: p.id, name: p.name, chips: p.chips, active: !!p.active, lastMove: p.lastMove || null,
        hand: p.human || this.revealed ? p.hand : null,
      })),
      model: this.model.summary(),
    };
  }

  active() { return this.players.filter((p) => p.active); }

  pay(p, amount) {
    const paid = Math.min(amount, p.chips);
    p.chips -= paid;
    p.invested = (p.invested || 0) + paid;
    this.pot += paid;
    return paid;
  }

  async playHand() {
    this.handNo += 1;
    this.revealed = false;
    this.pot = 0;
    this.stake = this.boot;
    this.round = 1;
    this.humanRead = null;
    this.humanAction = null;
    this.betEvents = [];
    const deck = cards.shuffle(cards.newDeck(), this.rand);
    for (const p of this.players) {
      p.lastMove = null;
      p.invested = 0;
      p.raises = 0;
      p.active = p.chips >= this.boot;
      if (!p.active) { p.hand = null; continue; }
      p.hand = [deck.pop(), deck.pop(), deck.pop()];
      this.pay(p, this.boot);
    }
    const you = this.players[0];
    if (!you.active) { this.emit('gameOver', { reason: 'You are out of chips.' }); return null; }
    if (this.active().length < 2) { this.emit('gameOver', { reason: 'The uncles and aunties are broke. You cleared the table!' }); return null; }

    this.emit('dealt');
    // Peeking at your cards is the first tell moment.
    await this.io.waitPeek();
    const peekId = this.tells.markEvent('peek');
    this.emit('peeked', { handName: cards.evaluate(you.hand).name, strength: cards.strength(you.hand) });
    this.emit('reading', { ms: this.windowMs, label: 'They watch you look at your cards...' });
    await this.io.wait(this.windowMs);
    this.humanRead = this.tells.readEvent(peekId);
    this.emit('read', { read: this.humanRead, label: 'peek' });

    let turn = 0;
    let winner = null;
    while (!winner) {
      const p = this.players[turn % 3];
      if (p.active) {
        const result = p.human ? await this.humanTurn(p) : await this.aiTurn(p);
        if (result && result.winner) { winner = result.winner; break; }
        if (this.active().length === 1) { winner = { players: this.active(), by: 'pack' }; break; }
      }
      turn += 1;
      if (turn % 3 === 0) {
        this.round += 1;
        if (this.round > this.maxRounds) { winner = this.showdown(this.active(), 'pot limit'); break; }
      }
    }
    return this.finish(winner);
  }

  options(p) {
    const opts = ['pack'];
    if (p.chips >= this.stake) opts.push('chaal');
    if (p.chips >= this.stake * 2 && this.stake * 2 <= this.stakeCap && this.round < this.maxRounds) opts.push('raise');
    if (this.active().length === 2 && p.chips >= this.stake) opts.push('show');
    if (opts.length === 1 && p.chips > 0) opts.push('chaal'); // all-in chaal
    return opts;
  }

  async humanTurn(p) {
    const move = await this.io.humanTurn({ options: this.options(p), stake: this.stake });
    p.lastMove = move;
    this.humanAction = move;
    if (move === 'pack') {
      p.active = false;
      this.emit('move', { who: p.id, move });
      return null;
    }
    if (move === 'raise') { this.stake *= 2; p.raises += 1; }
    this.pay(p, this.stake);
    const id = this.tells.markEvent(move);
    this.emit('move', { who: p.id, move, amount: this.stake });
    if (move === 'show') {
      const other = this.active().find((x) => x !== p);
      return { winner: this.showdown([p, other], 'you asked for a show') };
    }
    this.emit('reading', { ms: this.windowMs, label: `They study you after that ${move}...` });
    await this.io.wait(this.windowMs);
    this.humanRead = this.tells.readEvent(id);
    this.betEvents.push({ move, read: this.humanRead });
    this.emit('read', { read: this.humanRead, label: move });
    return null;
  }

  async aiTurn(p) {
    await this.io.wait(700 + this.rand() * 600);
    const humanIn = this.players[0].active;
    const opts = this.options(p);
    const d = decide(p.persona, {
      me: p,
      myStrength: cards.strength(p.hand),
      stake: this.stake,
      pot: this.pot,
      activeCount: this.active().length,
      round: this.round,
      humanRead: humanIn ? this.humanRead : null,
      humanAction: humanIn ? this.humanAction : null,
      model: this.model,
      canShow: this.active().length === 2,
      canRaise: opts.includes('raise'),
      boot: this.boot,
      // Raises by the other AIs still in the hand. The human's raises are
      // already in humanAction and the tell read.
      aiRaises: this.active().filter((x) => x !== p && !x.human).reduce((a, x) => a + x.raises, 0),
      rand: this.rand,
    });
    let move = d.move;
    if (move === 'show' && !opts.includes('show')) move = 'chaal';
    if (move === 'raise' && !opts.includes('raise')) move = 'chaal';
    if (move === 'chaal' && p.chips <= 0) move = 'pack';
    p.lastMove = move;
    if (d.thought) this.emit('thought', { who: p.id, thought: d.thought });
    if (move === 'pack') {
      p.active = false;
      this.emit('move', { who: p.id, move, line: d.line });
      return null;
    }
    if (move === 'raise') { this.stake *= 2; p.raises += 1; }
    this.pay(p, this.stake);
    this.emit('move', { who: p.id, move, line: d.line, amount: this.stake });
    if (move === 'show') {
      const other = this.active().find((x) => x !== p);
      return { winner: this.showdown([p, other], `${p.name} asked for a show`) };
    }
    return null;
  }

  showdown(contenders, reason) {
    this.revealed = true;
    const best = contenders.reduce((a, b) => (cards.compare(b.hand, a.hand) > 0 ? b : a));
    const ties = contenders.filter((c) => cards.compare(c.hand, best.hand) === 0);
    return { players: ties, by: 'show', reason };
  }

  finish(winner) {
    const share = Math.floor(this.pot / winner.players.length);
    for (const w of winner.players) w.chips += share;
    winner.players[0].chips += this.pot - share * winner.players.length;
    const you = this.players[0];
    // If your cards were revealed, the table learns what your tells meant.
    let learned = null;
    if (this.revealed && you.hand && (you.active || this.betEvents.length)) {
      const s = cards.strength(you.hand);
      for (const ev of this.betEvents) {
        if (ev.read && ev.read.confidence > 0.15) this.model.learn(ev.read.score, s);
      }
      learned = { yourStrength: s, events: this.betEvents.length };
    }
    const youWon = winner.players.includes(you);
    const quips = this.players.filter((p) => p.persona && p.hand).map((p) => ({
      who: p.id,
      line: pick(winner.players.includes(p) ? p.persona.lines.win : p.persona.lines.lose, this.rand),
    }));
    const result = {
      winners: winner.players.map((w) => w.id),
      by: winner.by,
      reason: winner.reason,
      pot: this.pot,
      youWon,
      hands: this.revealed ? this.players.filter((p) => p.hand && (p.active || p.human)).map((p) => ({ id: p.id, hand: p.hand, name: cards.evaluate(p.hand).name })) : null,
      learned,
      betEvents: this.betEvents,
      quips,
    };
    this.log.push(result);
    this.emit('handOver', { result });
    return result;
  }
}

module.exports = { Game };
