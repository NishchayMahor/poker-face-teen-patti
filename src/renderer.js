'use strict';
// Renderer: screens, table UI, and wiring between the signal source,
// the TellReader and the game loop.

const { TellReader } = require('./tells');
const { Game } = require('./game');
const { describeEvidence, notebookText } = require('./ai');
const cards = require('./cards');
const faces = require('./faces');
const { createMockSource } = require('./signals/mock');
const { runCalibration } = require('./calibrate');

const params = new URLSearchParams(location.search);
const API_KEY = params.get('key') || '';
const AUTOPLAY = Number(params.get('autoplay') || 0);
const MODE = params.get('mode') === 'mock' ? 'mock' : 'live';
const BASIC = params.get('metrics') === 'basic';
const WINDOW_MS = 5000;

const $ = (id) => document.getElementById(id);
const show = (id) => {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const money = (n) => `₹${n}`;
const log = (...a) => console.log('[teen-patti]', ...a);

const tells = new TellReader({ windowMs: WINDOW_MS });
let source = null;
let game = null;

// ---------- consent ----------
$('face-bittu').innerHTML = faces.bittu;
$('face-dolly').innerHTML = faces.dolly;
if (!API_KEY) {
  $('btn-live').disabled = true;
  $('key-note').hidden = false;
}
$('btn-live').addEventListener('click', () => begin('live'));
$('btn-mock').addEventListener('click', () => begin('mock'));
$('btn-leave').addEventListener('click', async () => {
  if (source) await source.stop();
  location.reload();
});

// ---------- signals ----------
// Autoplay diagnostics: how many frames reached the SDK, logged every 5 s.
const frames = { sent: 0, dropped: 0, at: 0 };
function countFrame(sent) {
  if (sent) frames.sent += 1; else frames.dropped += 1;
  if (!AUTOPLAY) return;
  const now = performance.now();
  if (now - frames.at >= 5000) { frames.at = now; log('frames', JSON.stringify(frames)); }
}

// macOS gives a camera stream with no frames when the app that launched us
// (Terminal, an editor) has no camera permission. Say so instead of waiting forever.
function watchForFrames() {
  setTimeout(() => {
    if (frames.sent > 0) return;
    const msg = 'The camera is not sending any picture. On a Mac, open System Settings > Privacy & Security > Camera and allow the app you started the game from (for example Terminal), then restart the game.';
    $('cal-status').textContent = msg;
    $('signal-status').textContent = msg;
  }, 10000);
}

// Autoplay diagnostics: per-second count of which signals arrived, plus latest values.
let lastSampleLog = 0;
const seen = { packets: 0, pulse: 0, breathing: 0, blink: 0, expr: 0 };
const latest = {};
function onSample(s) {
  tells.push(s);
  if (!AUTOPLAY) return;
  seen.packets += 1;
  for (const k of ['pulse', 'breathing', 'blink', 'expr']) if (s[k] !== undefined) { seen[k] += 1; latest[k] = k === 'expr' ? faceLabel(s.expr) : s[k]; }
  if (s.t - lastSampleLog >= 2000) {
    lastSampleLog = s.t;
    log('signals', JSON.stringify({ seen, latest }));
  }
}

// Show the strongest non-neutral expression when it is clearly there,
// so the Face box never says "neutral" while the meter blames your face.
function faceLabel(expr) {
  if (!expr) return '–';
  const top = Object.entries(expr).filter(([k]) => k !== 'neutral').sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= 0.25) return `${top[0]} ${Math.round(top[1] * 100)}%`;
  return 'neutral';
}

function onStatus(st) {
  if (st.kind === 'validation') {
    if (AUTOPLAY) log('validation', st.name, st.hint || '');
    $('signal-status').textContent = st.ok ? 'Camera: face in view, light is fine.' : `Camera hint: ${st.hint || st.name}`;
    $('cal-status').textContent = st.ok ? 'Got you. Stay relaxed.' : `Camera hint: ${st.hint || st.name}`;
  } else if (st.kind === 'processing') {
    log('processing', st.name);
  }
}

async function begin(mode) {
  if (mode === 'live') {
    // Loaded lazily so mock mode never touches the camera or the SDK.
    const { createLiveSource } = require('./signals/live');
    source = createLiveSource({
      apiKey: API_KEY,
      basic: BASIC,
      debug: params.get('sdkDebug') === '1',
      onSample,
      onFrame: countFrame,
      onStatus,
      onStream: (stream) => { $('preview').srcObject = stream; $('preview').play().catch(() => {}); },
      onError: (e) => {
        log('sdk error', e.code, e.message);
        $('signal-status').textContent = `SmartSpectra error ${e.code}: ${e.message}`;
        $('cal-status').textContent = `SmartSpectra error ${e.code}: ${e.message}`;
      },
    });
  } else {
    source = createMockSource({ onSample, onStatus });
    $('mirror-mock').hidden = false;
    window.addEventListener('keydown', (e) => { if (e.key === 'n' || e.key === 'N') source.setNervous(1); });
    window.addEventListener('keyup', (e) => { if (e.key === 'n' || e.key === 'N') source.setNervous(0); });
  }
  show('screen-calibrate');
  try {
    await source.start();
  } catch (e) {
    $('cal-status').textContent = `Could not start: ${e.message}`;
    return;
  }
  startReadouts();
  if (mode === 'live') watchForFrames();
  await calibrate(mode === 'live' ? 20 : AUTOPLAY ? 6 : 8, { needPulse: mode === 'live', maxSeconds: 45 });
  show('screen-table');
  startGame();
}

// Live: at least 20 s, then wait for the first pulse reading (it often needs
// ~30 s) for up to 45 s of signal time. Mock: a plain countdown.
async function calibrate(seconds, { needPulse = false, maxSeconds = seconds } = {}) {
  const ring = document.querySelector('.cal-ring');
  const result = await runCalibration({
    seconds, maxSeconds, needPulse, sleep,
    isFresh: () => tells.samples.length > 0 && performance.now() - tells.now() < 1500,
    hasPulse: () => tells.samples.some((x) => x.pulse != null),
    onTick: ({ phase, left, progress }) => {
      ring.style.setProperty('--p', progress * 100);
      if (phase === 'noFace') { $('cal-status').textContent = 'Waiting for your face… check lighting and look at the camera.'; return; }
      if (phase === 'waitPulse') {
        $('cal-count').textContent = '♥';
        $('cal-status').textContent = 'Almost there. Waiting for your pulse to show up. Sit back so your shoulders are in view.';
        return;
      }
      $('cal-count').textContent = left;
    },
  });
  if (AUTOPLAY) log('calibration', JSON.stringify(result));
  if (!result.pulse) $('signal-status').textContent = 'No pulse yet. The table reads your face, blinks and breathing until it shows up.';
}

// ---------- live readouts (4 Hz) ----------
function startReadouts() {
  const ctx = $('pulse-line').getContext('2d');
  setInterval(() => {
    const now = tells.now();
    const lastWith = (k) => { for (let i = tells.samples.length - 1; i >= 0; i--) if (tells.samples[i][k] != null) return tells.samples[i][k]; return null; };
    const p = lastWith('pulse');
    const b = lastWith('breathing');
    const expr = lastWith('expr');
    $('r-pulse').textContent = p ? p.toFixed(0) : '–';
    $('r-breath').textContent = b ? b.toFixed(0) : '–';
    $('r-blink').textContent = tells.samples.length ? tells.blinkTimes.filter((t) => t > now - 5000).length : '–';
    $('r-face').textContent = faceLabel(expr);

    // One story: the meter, the label and the highlighted boxes all come
    // from the same measurement (last 4 s vs. your calm baseline).
    const live = tells.live();
    const ready = live.confidence > 0.1;
    const pct = Math.round((ready ? live.score : 0) * 100);
    const d = live.deltas;
    const sign = (v, digits = 0) => { const r = Number(v.toFixed(digits)) || 0; return `${r > 0 ? '+' : r < 0 ? '' : '±'}${r.toFixed(digits)}`; };
    $('d-pulse').textContent = d.pulse != null ? `peak ${sign(d.pulse)} vs calm` : '';
    $('d-breathing').textContent = d.breathing != null ? `${sign(d.breathing)} vs calm` : '';
    $('d-blink').textContent = d.blink != null ? `${sign(d.blink, 1)} vs calm` : '';
    $('d-expr').textContent = d.expr != null ? (d.expr >= 0.1 ? 'off your calm face' : 'same as calm') : '';
    const names = { pulse: 'pulse', blink: 'blinks', breathing: 'breathing', expr: 'face' };
    // Drivers are only named when the meter itself is above calm, so the
    // label, the pink boxes and the meter can never disagree.
    const drivers = Object.entries(live.parts).filter(([, v]) => ready && pct >= 25 && v >= 0.3).sort((a, c) => c[1] - a[1]).map(([k]) => k);
    for (const k of Object.keys(names)) $(`ro-${k}`).classList.toggle('hot', drivers.includes(k));
    $('meter-fill').style.width = `${pct}%`;
    $('meter-value').textContent = !ready ? 'learning your calm' : pct < 25 ? 'calm' : pct < 55 ? 'twitchy' : 'giving it away';
    $('meter-why').textContent = !ready ? '' : drivers.length
      ? `Pushed up by ${listJoin(drivers.map((k) => names[k]))}.`
      : pct < 25 ? 'Nothing stands out from your calm.' : 'Small rises across several signals.';

    // Pulse trace, last 30 s
    const pts = tells.samples.filter((s) => typeof s.pulse === 'number' && s.t > now - 30000);
    const W = ctx.canvas.width, H = ctx.canvas.height;
    ctx.clearRect(0, 0, W, H);
    const base = tells.baseline().pulse;
    if (pts.length > 1) {
      const lo = Math.min(...pts.map((s) => s.pulse), base ?? 999) - 3;
      const hi = Math.max(...pts.map((s) => s.pulse), base ?? 0) + 3;
      const y = (v) => H - ((v - lo) / (hi - lo)) * H;
      if (base) {
        ctx.strokeStyle = 'rgba(63,184,166,.6)'; ctx.setLineDash([4, 4]); ctx.beginPath();
        ctx.moveTo(0, y(base)); ctx.lineTo(W, y(base)); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.strokeStyle = '#e0457b'; ctx.lineWidth = 2; ctx.beginPath();
      pts.forEach((s, i) => { const x = W - ((now - s.t) / 30000) * W; i ? ctx.lineTo(x, y(s.pulse)) : ctx.moveTo(x, y(s.pulse)); });
      ctx.stroke();
    }
  }, 250);
}

// ---------- table rendering ----------
function cardEl(c, small) {
  const d = document.createElement('div');
  if (!c) { d.className = 'card back'; return d; }
  const red = c.suit === '♥' || c.suit === '♦';
  d.className = `card${red ? ' red' : ''}`;
  const rank = cards.label(c).slice(0, -1);
  d.innerHTML = `<span>${rank}</span><span class="suit">${c.suit}</span>`;
  if (small) d.title = cards.label(c);
  return d;
}

function renderHand(el, hand, { hidden, small, deal } = {}) {
  el.innerHTML = '';
  el.classList.toggle('deal', !!deal);
  if (!hand) return;
  for (const c of hand) el.appendChild(cardEl(hidden ? null : c, small));
}

let yourCardsSeen = false;
function render(state) {
  if (!state) return;
  $('pot').textContent = money(state.pot || 0);
  $('stake').textContent = `Chaal ${money(state.stake || 0)}`;
  for (const p of state.players) {
    if (p.id === 'you') {
      $('your-chips').textContent = money(p.chips);
      continue;
    }
    const seat = $(`seat-${p.id}`);
    seat.querySelector('[data-chips]').textContent = money(p.chips);
    seat.querySelector('[data-move]').textContent = p.lastMove ? moveLabel(p.lastMove) : '';
    seat.classList.toggle('out', !p.active);
  }
  const nb = notebookText(state.model);
  $('notebook-headline').textContent = nb.headline;
  $('notebook-text').textContent = nb.detail;
}

const listJoin = (xs) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const moveLabel = (m) => ({ pack: 'Packed', chaal: 'Chaal', raise: 'Raised', show: 'Asked for a show' }[m] || m);

function say(who, text, ms = 3200) {
  const el = $(`seat-${who}`).querySelector('[data-bubble]');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.hidden = true; }, ms);
}

function think(who, thought) {
  const el = $(`seat-${who}`).querySelector('[data-thought]');
  el.textContent = `Noticed ${thought.evidence}. Thinks you're ${thought.reading}.`;
  el.classList.remove('empty');
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.classList.add('empty'); }, 6000);
  say(who, thought.line, 3000);
}

function banner(text) { $('banner').textContent = text; }

function actionButtons(choices) {
  const box = $('actions');
  box.innerHTML = '';
  return new Promise((resolve) => {
    for (const c of choices) {
      const b = document.createElement('button');
      b.className = `btn ${c.primary ? 'btn-primary' : 'btn-quiet'}`;
      b.textContent = c.label;
      b.addEventListener('click', () => { box.innerHTML = ''; resolve(c.value); });
      box.appendChild(b);
    }
    if (AUTOPLAY) setTimeout(() => {
      const pref = choices.find((c) => c.value === 'peek') || choices.find((c) => c.value === 'raise' && Math.random() < 0.5)
        || choices.find((c) => c.value === 'show') || choices.find((c) => c.value === 'chaal') || choices[0];
      if (pref.value === 'raise' && source.setNervous) { source.setNervous(1); setTimeout(() => source.setNervous(0), 3500); }
      log('autoplay picks', pref.value, Math.round(performance.now()));
      box.innerHTML = '';
      resolve(pref.value);
    }, 1200);
  });
}

// ---------- game io ----------
let pendingReading = null;
const io = {
  emit(type, payload) {
    render(payload.state);
    const st = payload.state;
    if (type === 'dealt') {
      yourCardsSeen = false;
      const you = st.players.find((p) => p.id === 'you');
      renderHand($('your-hand'), you.hand, { hidden: true, deal: true });
      $('your-hand-name').textContent = '';
      for (const p of st.players) if (p.id !== 'you') renderHand($(`seat-${p.id}`).querySelector('[data-hand]'), p.active ? [1, 2, 3] : null, { hidden: true, small: true, deal: true });
      banner(`Hand ${st.handNo}. Boot of ₹10 is in.`);
    } else if (type === 'peeked') {
      yourCardsSeen = true;
      const you = st.players.find((p) => p.id === 'you');
      renderHand($('your-hand'), you.hand);
      $('your-hand-name').textContent = payload.handName;
    } else if (type === 'reading') {
      pendingReading = payload;
      banner(payload.label);
    } else if (type === 'read') {
      log('read', Math.round(performance.now()), payload.label, JSON.stringify({ score: +payload.read.score.toFixed(2), conf: +payload.read.confidence.toFixed(2), d: payload.read.deltas }));
      banner(`They caught: ${describeEvidence(payload.read)}.`);
    } else if (type === 'thought') {
      think(payload.who, payload.thought);
    } else if (type === 'move') {
      if (payload.who !== 'you') {
        say(payload.who, payload.line || moveLabel(payload.move));
        if (payload.move === 'pack') renderHand($(`seat-${payload.who}`).querySelector('[data-hand]'), null);
      } else {
        banner(payload.move === 'pack' ? 'You packed.' : `You: ${moveLabel(payload.move)}${payload.amount ? ` ${money(payload.amount)}` : ''}`);
      }
      log('move', payload.who, payload.move, payload.amount || '');
    } else if (type === 'handOver') {
      showResult(payload.result, st);
    } else if (type === 'gameOver') {
      banner(payload.reason);
      $('actions').innerHTML = '';
    }
  },
  async waitPeek() {
    await actionButtons([{ label: 'Look at your cards', value: 'peek', primary: true }]);
  },
  async humanTurn({ options, stake }) {
    banner('Your move.');
    const labels = { pack: 'Pack', chaal: `Chaal ${money(stake)}`, raise: `Raise to ${money(stake * 2)}`, show: `Show ${money(stake)}` };
    return actionButtons(options.map((o) => ({ value: o, label: labels[o], primary: o === 'chaal' })));
  },
  async wait(ms) {
    if (!pendingReading) return sleep(ms);
    pendingReading = null;
    const seats = [...document.querySelectorAll('.seat:not(.out)')];
    seats.forEach((s) => s.classList.add('reading'));
    $('mirror').classList.add('reading');
    $('reading-ring').hidden = false;
    for (let left = Math.ceil(ms / 1000); left > 0; left--) {
      $('reading-count').textContent = left;
      await sleep(Math.min(1000, ms));
    }
    seats.forEach((s) => s.classList.remove('reading'));
    $('mirror').classList.remove('reading');
    $('reading-ring').hidden = true;
  },
};

function showResult(r, st) {
  const names = { you: 'You', bittu: 'Bittu Mama', dolly: 'Dolly Aunty' };
  $('result-title').textContent = r.youWon
    ? `You take ${money(r.pot)}${r.by === 'pack' ? '. Everyone packed.' : '.'}`
    : `${r.winners.map((w) => names[w]).join(' and ')} take${r.winners.length > 1 ? '' : 's'} ${money(r.pot)}.`;
  const handsEl = $('result-hands');
  handsEl.innerHTML = '';
  for (const h of r.hands || []) {
    const box = document.createElement('div');
    box.innerHTML = `<p class="who">${names[h.id]}: ${h.name}</p>`;
    const hand = document.createElement('div');
    hand.className = 'hand small';
    renderHand(hand, h.hand, { small: true });
    box.appendChild(hand);
    handsEl.appendChild(box);
  }
  if (!r.hands) handsEl.innerHTML = '<p class="note">No show this time, so nobody saw your cards. The table learned nothing about your tells.</p>';
  const items = r.betEvents.map((e) => {
    const hot = e.read.score >= 0.45;
    return `<li class="${hot ? 'hot' : 'cool'}">${moveLabel(e.move)}: ${describeEvidence(e.read)} (tell ${Math.round(e.read.score * 100)}%)</li>`;
  }).join('');
  const learned = r.learned
    ? `<p>Your cards were shown, so the table wrote it down. ${r.learned.yourStrength >= 0.6 ? 'You really had it.' : 'You were weak.'}</p>`
    : '';
  $('result-replay').innerHTML = `<h3>Your tells this hand</h3>${items ? `<ul>${items}</ul>` : '<p class="note">You didn\'t bet, so there was nothing to read.</p>'}${learned}`;
  for (const q of r.quips) say(q.who, q.line, 4000);
  $('result').hidden = false;
  log('handOver', JSON.stringify({ winners: r.winners, pot: r.pot, by: r.by, youWon: r.youWon, chips: st.players.map((p) => p.chips) }));
}

async function startGame() {
  game = new Game({ tells, io, windowMs: WINDOW_MS });
  let hands = 0;
  for (;;) {
    $('result').hidden = true;
    const r = await game.playHand();
    if (!r) break;
    hands += 1;
    if (AUTOPLAY && hands >= AUTOPLAY) { log('autoplay done', hands); break; }
    await new Promise((resolve) => {
      $('btn-next').onclick = resolve;
      if (AUTOPLAY) setTimeout(resolve, 2500);
    });
  }
}

if (AUTOPLAY) setTimeout(() => begin(MODE === 'live' && API_KEY ? 'live' : 'mock'), 500);
