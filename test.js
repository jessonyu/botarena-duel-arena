'use strict';
const assert = require('node:assert');
const { BOT_PRESETS, simulateDuel, simulateTournament } = require('./engine.js');

const params = { deadlinePenalty: 0.45, orderCount: 24 };

// 1. Determinism: same seed + params => identical result.
const a1 = simulateDuel('arena-2026', BOT_PRESETS[0], BOT_PRESETS[1], params);
const a2 = simulateDuel('arena-2026', BOT_PRESETS[0], BOT_PRESETS[1], params);
assert.strictEqual(JSON.stringify(a1), JSON.stringify(a2), 'same seed must replay identically');

// 2. Different seed => different match.
const b = simulateDuel('arena-2027', BOT_PRESETS[0], BOT_PRESETS[1], params);
assert.notStrictEqual(JSON.stringify(a1.events), JSON.stringify(b.events), 'different seed should differ');

// 3. Parameter change changes outcome (shading matters).
const tuned = Object.assign({}, BOT_PRESETS[0], { shading: 0.05 });
const c = simulateDuel('arena-2026', tuned, BOT_PRESETS[1], params);
assert.notStrictEqual(JSON.stringify(a1.events), JSON.stringify(c.events), 'shading should matter');

// 4. Accounting: profit = payment - cost - penalty; budget never negative.
for (const ev of a1.events) {
  if (ev.outcome) {
    const expect = Math.round((ev.outcome.payment - ev.outcome.cost - ev.outcome.penalty) * 100) / 100;
    assert.strictEqual(ev.outcome.profit, expect);
    assert.ok(ev.bids[ev.outcome.winnerIdx].bid <= ev.order.payoutCap, 'bid within payout cap');
  }
  for (const s of ev.snapshot) assert.ok(s.budgetLeft >= 0, 'budget left >= 0');
}
assert.strictEqual(a1.events.length, 24);
assert.ok(a1.winner === null || a1.totals.some((t) => t.name === a1.winner));

// 5. Tournament: 8 bots -> 4+2+1 matches, deterministic champion.
const t1 = simulateTournament('arena-2026', params);
const t2 = simulateTournament('arena-2026', params);
assert.strictEqual(JSON.stringify(t1), JSON.stringify(t2), 'tournament must be deterministic');
assert.deepStrictEqual(t1.rounds.map((r) => r.matches.length), [4, 2, 1]);
assert.ok(BOT_PRESETS.some((p) => p.name === t1.champion));

console.log('All BotArena tests passed.');
console.log('Sample duel arena-2026:', a1.totals.map((t) => t.name + ' $' + t.profit).join(' vs '), '-> winner:', a1.winner);
console.log('Tournament champion (arena-2026):', t1.champion);
