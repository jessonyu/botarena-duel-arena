# BotArena — a replayable duel arena for autonomous bots

Two bot strategies duel over sealed-bid delivery orders. Watch a duel live,
replay a loss move by move, check the league table, and compare two versions
of your own bot on identical tasks.

## How to open the app

No build step, no network. Serve the `game/` folder with any static server:

```sh
node serve.ts          # then open http://localhost:8080
```

(or `python3 -m http.server -d game`). `game/index.html` is the app; its
source is plain ES modules under `game/src/`.

## The rules (exactly as briefed)

- A duel has exactly **30 delivery orders**, each needing **1–5 capacity
  units** with a price ceiling of **8–28 points**.
- Each bot starts each playing with **24 capacity units**.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity, and submit one hidden **integer bid**, or pass.
- A bid is valid only **above cost (3 points per unit)**, **not above the
  ceiling**, with **enough capacity left**. An order with no valid bid goes
  to nobody.
- **Lowest valid bid wins**; equal bids go to **seat A** (fixed priority,
  shown in the UI). The winner spends the capacity and earns **bid − cost**.
- The same 30 orders are **played twice with seats swapped**; higher total
  score wins, equal totals draw.
- Same seed + same bots = exactly the same duel log; the seed and a short
  **log hash** are shown on the arena and replay screens.

## Screens

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step
   forward/back through all 60 orders (both playings) with bids, winner,
   capacity and running score visible.
2. **Replay** — open any finished duel from its seed and step through every
   order, with why each order was won or lost.
3. **Leaderboard** — round-robin of all built-in bots, each pair in both
   seat orders: W/D/L, league points (3/1/0), average score.
4. **Version comparison** — bot X vs bot Y against the same three opponents
   on the same five seeds: score difference plus every order whose outcome
   changed.
5. **Developer** — the bot interface, and JSON export/import of a full duel
   log (import verifies the log hash, then replays it).

Built-in bots: Sprint (low bids, volume), Marge (margin), Taktik (adapts to
capacity and orders left), Zufall-fix (seeded pseudo-random), Wert (share of
margin), plus Taktik v1/v2 for version comparison. All deterministic.

## The bot interface

A bot is a JavaScript function that receives the visible state and returns
an integer bid, or `null` to pass:

```js
import { defineBot } from "./src/bot-interface-and-reference-bots.js";

export const myBot = defineBot(
  "my-bot", "My Bot", "What it does.",
  (seed, seat) => (visibleState) => {
    const { order, ownCapacityLeft } = visibleState;
    const cost = 3 * order.size;
    if (ownCapacityLeft < order.size) return null;      // pass
    return Math.min(order.ceiling, cost + 2);            // integer bid
  });
```

`visibleState` is `{ order: { index, size, ceiling }, costPerUnit,
ownCapacityLeft, ownScore, ordersLeft, seat, playing }`. `create(seed, seat)`
must return a fresh instance per playing, and behaviour must be
deterministic — derive randomness from the seed (see `seededRandom` in
`game/src/duel-engine.js`), never `Math.random`.

## How to add a bot

1. Define it with `defineBot` in
   `game/src/bot-interface-and-reference-bots.js`.
2. Add it to the `REFERENCE_BOTS` list in the same file.
3. Reload — it appears in every bot picker, the leaderboard round-robin and
   version comparison automatically.

## Layout

- `game/index.html`, `game/styles.css` — the app shell
- `game/src/duel-engine.js` — sealed-bid rules, orders, duel log + hash
- `game/src/bot-interface-and-reference-bots.js` — bot interface + bots
- `game/src/leaderboard-and-version-comparison.js` — league + A/B testing
- `game/src/duel-log-export-import.js` — JSON log export/import
- `game/src/arena-replay-ui.js` — the five screens
- `main.ts` + `vendor/makefun-game.ts` — make.fun entry program (copies
  `game/` and `screenshots/` to `/output`, writes `dossier.json`)
- `screenshots/` — 1-arena (cover), 2-replay, 3-leaderboard, 4-compare
- `serve.ts` — local static server for `game/`

No third-party libraries. MIT licensed (see `LICENSE`).
