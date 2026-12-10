---
title: Poker Face: a Teen Patti table where the aunties read your pulse
published: false
tags: devchallenge, presagechallenge, ai, gamedev
---

*This is a submission for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09)*

<!-- TODO Nishchay: replace this line with one true sentence about your own taash nights (who played, where, who always caught your bluff). -->

## What I Built

Poker Face is a Teen Patti game for the desktop. You play against two AI players, Bittu Mama and Dolly Aunty, and they don't just play their cards. They watch you.

Every time you peek at your cards, call (chaal) or raise, the table studies you for five seconds through your webcam. Using the SmartSpectra SDK, the game reads your pulse, blinks, breathing and facial expression, compares them with your own calm baseline, and hands that "tell" to the AI. If your pulse jumps when you raise, Bittu Mama notices and says so. If your face stays still, he has to play on card odds alone.

The part I like most: the AI doesn't know what your tells mean at the start. It begins with the usual uncle logic (a jumpy raise is a bluff) and then learns from every showdown where your cards get revealed. Get nervous on your strong hands and it learns that too. You can also feed it fake tells on purpose and teach it the wrong lesson. So the skill the game trains is the actual poker skill: keeping your body quiet when it matters, or using it to lie.

Everything you need to see is on screen. The right side shows "What they see": your camera in a mirror frame, your live pulse trace against your baseline, a tell meter, and the table's notebook of what they have learned about you. After each hand you get a replay of your tells, like "Raise: pulse +11 bpm, blinks +1.6 (tell 86%)".

## Demo

<!-- TODO: embed the demo video. Show: the consent screen, the calibration (20 to 45 s, it waits for your first pulse reading) with real pulse numbers, a calm chaal that reads "nothing much", a nervous raise where the mirror turns pink and Bittu Mama calls it out, and a showdown with the notebook updating. -->

{% embed VIDEO_URL %}

## Code

{% embed https://github.com/REPO_URL %}

Setup is in the README: `npm install`, put your SmartSpectra key in `.env`, then `npm start`. There is also `npm run mock` with fake signals (hold N to act nervous) for trying it without a camera, and `npm test` for the card engine, tell reader, AI and game loop.

## How It Responds to Human Signals

Signals used, all live from SmartSpectra:

- **Pulse rate** (cardio bundle). The main tell. A rise over your baseline after a bet.
- **Expressions** (face bundle). How far your face moves away from neutral.
- **Blinks** (face bundle). A burst of blinks right after you bet.
- **Breathing rate** (breathing bundle). Faster breathing during the read window.

How it's wired:

1. The Electron main process calls `bindSmartSpectraIpc(win)` and uses the SDK's preload. The renderer creates `SmartSpectraSDK` from `@smartspectra/node-sdk/renderer` with `breathingMetrics`, `cardioMetrics` and `faceMetrics`, and `enableTelemetry: false`. I followed Presage's `electron-quickstart` for this part.
2. Each `metrics` event goes through `decodeMetrics` and gets flattened into one sample: latest pulse, breathing rate, HRV, whether a blink was detected, and the expression scores.
3. A small `TellReader` keeps a median baseline over the last 45 seconds. It skips earlier read windows, so one nervous raise doesn't become your new normal.
4. When you act, the game marks the moment, waits 5 seconds (the mirror turns pink and counts down, the portraits narrow their eyes), and measures the rise in each signal. 8 bpm of extra pulse counts as a full tell, and so do 3 extra blinks, 4 extra breaths a minute, or a clear move away from a neutral face. Missing signals are dropped and the rest re-weighted, and each read carries a confidence so a bad camera frame doesn't count as a tell.
5. The AI combines its own card strength with what your action says and what your tell says, weighted by how much it trusts reads (Bittu Mama trusts pulse a lot, Dolly Aunty bluffs more). Its belief about your tells is two Beta counters updated at every showdown.

One honest thing I learned: pulse rate is a smoothed estimate, so it moves over seconds, not instantly. Blinks and expressions react faster. That's why the read window is 5 seconds and why the tell mixes several signals instead of trusting one.

## Prize Categories

**Best Game or Interactive Experience.** The live signals are the opponent's information. A calm body hides your hand and a jumpy one gives it away, so what happens on screen (who folds, who raises into you, who calls a show) changes with your body. It's fun because it's a real skill you can get better at in a few hands, and because being called out by an uncle with a moustache for your pulse doing bhangra is funny.

## Consent and Data Handling

- **Consent.** The camera stays off until you click "Turn on camera and play" on the start screen. That screen says what the camera is used for, that nothing is saved, and that this is not a health tool or a lie detector. There's also a "Play with fake signals" option that never touches the camera.
- **Processing and storage.** Frames are processed on your computer by the SmartSpectra runtime. The app doesn't record, save or upload video, images or vitals. Readings live in memory for the session and are gone when you close the window. There are no accounts.
- **Sharing.** Nothing is shared with anyone. No analytics and no AI services.
- **SDK telemetry.** Turned off in code (`enableTelemetry: false`). The SDK still talks to Presage to check the API key, authorize the requested metrics and download its vitals model when it starts.
- **Stopping.** "Leave table" stops the camera at any time. Camera permission in Electron is granted only to the app's own local page, and only for video.
- **No medical claims.** The numbers drive a game. They aren't medical measurements, and the game doesn't detect lies. It only reacts to changes from your own baseline, and the AI has to guess what those changes mean.

## Agent Session

<!-- Optional: upload the Claude Code transcript at https://dev.to/agent_sessions/new, check it for keys, make it public, and embed it here. -->
