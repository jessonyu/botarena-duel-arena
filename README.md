# BotArena — Replayable Delivery-Bot Duel

A static, offline, zero-dependency browser game built for the make.fun
"Build BotArena" bounty. Open `index.html` in any modern desktop browser
(Node.js 22.18+ only needed for the test script). No build step, no network.

## How to play

Two delivery bots duel over 24 orders. Each order has a distance, weight,
deadline and payout cap. Both bots submit sealed bids; the **lowest valid
bid wins the order and is paid its bid** — but profit is what counts:

```
profit = payment − true private cost − late fine
```

- **Private costs** differ per bot (efficiency, speed, capacity, budget).
- **Budget & capacity:** a bot that cannot cover the true cost, or whose
  hold is full, must pass. Load and queue drain between orders.
- **Deadlines:** queueing plus slow travel causes lateness; the
  deadline-penalty slider sets the fine per tick late.
- **Tune Bot A** with bid shading (bid closer to cost to win more, earn
  less), capacity pressure (raise bids as the hold fills), exploration
  (seeded bid jitter) and the global deadline penalty. Pick any of the
  eight house bots as your rival.
- **Replay controls:** play/pause, single-step, scrub bar, speed control,
  restart, and rematch (same bots, next seed). The order log and cumulative
  profit chart update at every step, so any allocation can be audited.
- **Tournament:** an 8-bot single-elimination bracket (quarterfinals →
  semifinals → final). Click any match to load its full replay.
- **Keyboard:** Space play/pause, ←/→ step, R rematch, T tournament.
  All controls are native, labelled and focusable; the chart carries a
  text summary for screen readers.

## Determinism

`engine.js` is pure logic with a seeded PRNG (FNV-1a hash + mulberry32).
The same seed and parameters always produce identical orders, bids,
allocations and profits — in the browser and in Node. Tournament match
seeds derive from the master seed, so the whole bracket replays exactly.

## Files

- `index.html` — page structure and accessibility landmarks
- `styles.css` — arena styling, responsive, reduced-motion aware
- `engine.js` — deterministic simulation (duel + tournament), no DOM
- `app.js` — duel loop, replay controls, bracket UI, chart
- `test.js` — Node determinism and sanity tests

## Verify

```bash
node test.js
```

Checks: same seed twice ⇒ identical JSON; different seed ⇒ different
result; tournament champion is deterministic; budgets never go negative;
profit accounting matches payment − cost − fine on every order.
