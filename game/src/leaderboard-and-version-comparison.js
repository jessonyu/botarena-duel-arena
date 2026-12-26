// leaderboard-and-version-comparison.js — league table and bot A/B testing.
// Leaderboard: round-robin of all built-in bots, each pair in both seat
// orders over fixed seeds; wins/draws/losses, league points (3/1/0) and
// average score. Version comparison: bot X and bot Y face the same three
// opponents on the same seeds; the orders whose outcome changed are listed.

import { playDuel, duelSteps } from "./duel-engine.js";

export const LEADERBOARD_SEEDS = ["league-1", "league-2", "league-3"];

export function runLeaderboardRoundRobin(bots, seeds = LEADERBOARD_SEEDS) {
  const table = new Map(
    bots.map((b) => [b.id, { botId: b.id, name: b.name, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreTotal: 0 }]),
  );
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        // Both seat orders: A-vs-B and B-vs-A on the same seed.
        recordDuel(table, playDuel(bots[i], bots[j], seed));
        recordDuel(table, playDuel(bots[j], bots[i], seed));
      }
    }
  }
  return [...table.values()]
    .map((row) => ({ ...row, averageScore: row.played ? row.scoreTotal / row.played : 0 }))
    .sort((a, b) => b.points - a.points || b.averageScore - a.averageScore || a.name.localeCompare(b.name));
}

function recordDuel(table, duel) {
  const a = table.get(duel.botA);
  const b = table.get(duel.botB);
  a.played += 1;
  b.played += 1;
  a.scoreTotal += duel.totalA;
  b.scoreTotal += duel.totalB;
  if (duel.result === "draw") {
    a.draws += 1; b.draws += 1; a.points += 1; b.points += 1;
  } else if (duel.winnerBotId === duel.botA) {
    a.wins += 1; b.losses += 1; a.points += 3;
  } else {
    b.wins += 1; a.losses += 1; b.points += 3;
  }
}

export const COMPARISON_SEEDS = ["compare-1", "compare-2", "compare-3", "compare-4", "compare-5"];

// X and Y against the same three opponents on the same seeds. A changed
// order is one where the winner (from the tested bot's side) or the points
// the tested bot earned differ between the X run and the Y run.
export function compareBotVersions(botX, botY, opponents, seeds = COMPARISON_SEEDS) {
  const rows = [];
  const changedOrders = [];
  for (const opponent of opponents) {
    for (const seed of seeds) {
      const duelX = playDuel(botX, opponent, seed);
      const duelY = playDuel(botY, opponent, seed);
      rows.push({
        opponent: opponent.id,
        seed,
        scoreX: duelX.totalA,
        scoreY: duelY.totalA,
        opponentScoreX: duelX.totalB,
        opponentScoreY: duelY.totalB,
        difference: duelY.totalA - duelX.totalA,
      });
      const stepsX = duelSteps(duelX);
      const stepsY = duelSteps(duelY);
      for (let k = 0; k < stepsX.length; k++) {
        const outcome = (step, testedId) => ({
          won: step.winnerBotId === testedId,
          earned: step.winnerBotId === testedId ? step.earned : 0,
          winner: step.winnerBotId ?? "nobody",
        });
        const ox = outcome(stepsX[k], botX.id);
        const oy = outcome(stepsY[k], botY.id);
        if (ox.won !== oy.won || ox.earned !== oy.earned) {
          changedOrders.push({
            opponent: opponent.id,
            seed,
            playing: stepsX[k].playing,
            order: stepsX[k].order,
            size: stepsX[k].size,
            ceiling: stepsX[k].ceiling,
            withX: ox,
            withY: oy,
          });
        }
      }
    }
  }
  const totalX = rows.reduce((sum, r) => sum + r.scoreX, 0);
  const totalY = rows.reduce((sum, r) => sum + r.scoreY, 0);
  return { botX: botX.id, botY: botY.id, rows, changedOrders, totalX, totalY, difference: totalY - totalX };
}
