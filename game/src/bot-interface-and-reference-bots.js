// bot-interface-and-reference-bots.js — how to write a BotArena bot.
//
// THE BOT INTERFACE: a bot definition is { id, name, description, create }.
// create(seed, seat) returns a fresh bot instance for one playing:
//   { id, bid(visibleState) -> integer bid | null to pass }
// visibleState is everything a bot may see on an order:
//   { order: { index, size, ceiling }, costPerUnit, ownCapacityLeft,
//     ownScore, ordersLeft, seat, playing }
// A bid is valid only above cost (3 x size), at or below the ceiling, with
// enough capacity left; anything else counts as no valid bid. Bots must be
// deterministic: derive any randomness from the seed, never Math.random.

import { COST_PER_UNIT, seededRandom } from "./duel-engine.js";

export function defineBot(id, name, description, createInstance) {
  return {
    id,
    name,
    description,
    create(seed, seat) {
      const bid = createInstance(seed, seat);
      return { id, bid };
    },
  };
}

function clampBid(wanted, state) {
  const cost = COST_PER_UNIT * state.order.size;
  if (state.ownCapacityLeft < state.order.size) return null;
  const bid = Math.round(wanted);
  if (bid <= cost) return cost + 1 <= state.order.ceiling ? cost + 1 : null;
  return Math.min(bid, state.order.ceiling);
}

// Sprint bids low to win volume: cost plus a single point, almost always.
export const sprintBot = defineBot("sprint", "Sprint", "Bids low to win volume: cost + 1.", () => (state) =>
  clampBid(COST_PER_UNIT * state.order.size + 1, state),
);

// Marge bids for margin: near the ceiling, passes on thin orders.
export const margeBot = defineBot("marge", "Marge", "Bids for margin: ceiling - 1, passes when margin is thin.", () => (state) => {
  const cost = COST_PER_UNIT * state.order.size;
  if (state.order.ceiling - cost < 4) return null;
  return clampBid(state.order.ceiling - 1, state);
});

// Taktik adapts to remaining capacity and orders left: scarce capacity is
// priced high, plentiful capacity late in the playing is priced to move.
export function makeTaktikBot(id, name, scarcityWeight) {
  return defineBot(id, name, "Adapts to remaining capacity and orders left.", () => (state) => {
    const cost = COST_PER_UNIT * state.order.size;
    const capacityShare = state.ownCapacityLeft / 24;
    const timeShare = state.ordersLeft / 30;
    const scarcity = Math.max(0, capacityShare - timeShare) * scarcityWeight;
    const marginRoom = state.order.ceiling - cost;
    if (marginRoom <= 0) return null;
    const wanted = cost + 1 + marginRoom * Math.min(0.85, 0.25 + scarcity);
    return clampBid(wanted, state);
  });
}

export const taktikBot = makeTaktikBot("taktik", "Taktik", 0.9);
// Two versions of the same bot, for the version-comparison screen.
export const taktikV1Bot = makeTaktikBot("taktik-v1", "Taktik v1", 0.45);
export const taktikV2Bot = makeTaktikBot("taktik-v2", "Taktik v2", 1.15);

// Zufall-fix is seeded pseudo-random: same seed, same bids, every time.
export const zufallFixBot = defineBot("zufall-fix", "Zufall-fix", "Seeded pseudo-random bids.", (seed, seat) => {
  const random = seededRandom(`zufall:${seed}:${seat}`);
  return (state) => {
    const cost = COST_PER_UNIT * state.order.size;
    if (random() < 0.15) return null;
    return clampBid(cost + 1 + random() * Math.max(0, state.order.ceiling - cost - 1), state);
  };
});

// Value bot: bids a fixed share of the margin, skips oversized orders.
export const wertBot = defineBot("wert", "Wert", "Bids 40% of the margin; skips orders over 4 units.", () => (state) => {
  if (state.order.size > 4) return null;
  const cost = COST_PER_UNIT * state.order.size;
  return clampBid(cost + Math.max(1, (state.order.ceiling - cost) * 0.4), state);
});

export const REFERENCE_BOTS = [sprintBot, margeBot, taktikBot, zufallFixBot, wertBot, taktikV1Bot, taktikV2Bot];

export function botById(id) {
  return REFERENCE_BOTS.find((b) => b.id === id) ?? REFERENCE_BOTS[0];
}
