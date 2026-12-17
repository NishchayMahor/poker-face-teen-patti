# Poker Face: Teen Patti

A Teen Patti table where the two AI players, Bittu Mama and Dolly Aunty, read your tells through your webcam. When you peek at your cards or bet, they watch your pulse, blinks, breathing and face for five seconds and compare it with your own calm baseline. Keep a poker face and they have nothing to go on. Give it away and they will call your bluff.

Built for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09) with the [SmartSpectra Node/Electron SDK](https://github.com/Presage-Security/SmartSpectra/tree/main/nodejs).

## Run it

Needs macOS on Apple Silicon, Windows x64 or Linux (glibc 2.35+), Node 20+, and a webcam.

```bash
git clone https://github.com/NishchayMahor/poker-face-teen-patti.git
cd poker-face-teen-patti
npm install
```

Get a free API key at [physiology.presagetech.com](https://physiology.presagetech.com/auth/register) and put it in a `.env` file in the project folder (it is git-ignored):

```
SMARTSPECTRA_API_KEY=your-key-here
```

Then:

```bash
npm start
```

On a Mac, run it from Terminal (or iTerm). macOS asks the app that started the game for camera access, so allow it once. If the calibration screen says the camera is not sending any picture, check System Settings > Privacy & Security > Camera. Sit back far enough that your shoulders and upper chest are in view: pulse and breathing read best that way.

No camera or key yet? `npm run mock` runs the same game on fake signals. Hold **N** to act nervous. Mock mode is labelled on screen.

Tests (cards, tell reader, AI, game loop, SDK payload parsing):

```bash
npm test
```

## How to play

- Everyone antes a ₹10 boot (play chips, no real money).
- Click **Look at your cards**. That moment is the first thing they read.
- On your turn: **Pack** (fold), **Chaal** (pay the current stake), **Raise** (double it, up to a ₹160 stake), or **Show** when only two players are left.
- After every chaal or raise, the table studies you for 5 seconds. The mirror on the right turns pink and counts down. Try to stay boring.
- At a showdown your cards are revealed, and the table writes down what your tells meant. The notebook on the right shows what they have learned about you.

## How it works

```
camera -> SmartSpectra SDK (renderer captures, main process runs the on-device runtime)
       -> metrics: pulse rate, breathing rate, HRV, blink, expression scores
       -> TellReader (src/tells.js): rolling calm baseline + 5 s event windows
       -> AI players (src/ai.js): card strength + learned read of your tells
       -> game loop (src/game.js) and UI (src/renderer.js)
```

- `src/signals/live.js` wires `@smartspectra/node-sdk/renderer` with `breathingMetrics`, `cardioMetrics` and `faceMetrics`, decodes each `metrics` event with `decodeMetrics`, and flattens it into one sample. Telemetry is off (`enableTelemetry: false`).
- `src/tells.js` keeps a median baseline from the last 45 seconds, skipping earlier event windows so one nervous raise does not become your new normal. A tell is the rise in the 5 seconds after a game moment: peak pulse over baseline (8 bpm counts as full), extra blinks, faster breathing, and how far your face moves away from neutral. Signals that are missing are left out and the rest are re-weighted. Each read carries a confidence based on how much data it had.
- `src/ai.js` gives each player a personality (how tight they play, how often they bluff, how much they trust a read). They also weigh the other AI's raises, use pot odds, stick with hands they have put a lot into, and only bluff while it is cheap. The table starts with a hunch that a jumpy raise is a bluff and updates two Beta counters from every showdown: "how often is this player strong when they look jumpy" and "when they look calm". You can exploit that by faking excitement on a strong hand.
- `main.js` grants camera access only to the app's own local page, video only.

## Consent and data handling

- The camera turns on only after you click **Turn on camera and play** on the start screen, which explains what is used and why.
- Frames are processed on this computer by the SmartSpectra runtime. The app does not record, save or upload video, images or vitals. All readings live in memory and disappear when you close the window.
- SmartSpectra telemetry is disabled in code. The SDK still contacts Presage's servers to check the API key, authorize the requested metrics and download its vitals model at startup.
- No accounts, no analytics, no AI services.
- **Leave table** (top of the side panel) stops the camera at any time.
- This is a game. The numbers are not medical measurements, and the game does not detect lies. It only reacts to changes from your own baseline.

## Credits

- [Presage SmartSpectra SDK](https://github.com/Presage-Security/SmartSpectra). The Electron wiring (IPC binding, preload, camera permission handler, CSP) follows their `electron-quickstart` sample.
- Teen Patti is a traditional Indian card game. All art (portraits, cards, durrie table) is original CSS and SVG made for this project.

## License

MIT for the code in this repository. The SmartSpectra SDK is installed from npm under its own license.
