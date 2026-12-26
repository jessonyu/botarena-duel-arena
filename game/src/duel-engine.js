// duel-engine.js — the sealed-bid rules, exactly as the brief states them.
// A duel is 30 delivery orders (1-5 capacity units, ceiling 8-28 points).
// Each bot starts each playing with 24 capacity units. A bid is one hidden
// integer, valid only above cost (3 points per unit), at or below the
// ceiling, with enough capacity left. Lowest valid bid wins; equal bids go
// to seat A (fixed seat priority, shown in the UI). The winner spends the
// capacity and earns bid minus cost. The same 30 orders are played twice
// with seats swapped; higher total score wins, equal totals draw.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = "A";

// Deterministic PRNG: FNV-1a hash of the seed text feeding mulberry32.
export function seededRandom(seedText) {
  let h = 0x811c9dc5;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  let state = h >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 orders of a duel, fully determined by the seed.
export function generateOrders(seed) {
  const random = seededRandom(`orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(random() * 5); // 1..5 capacity units
    const ceiling = 8 + Math.floor(random() * 21); // 8..28 points
    orders.push({ index: i + 1, size, ceiling });
  }
  return orders;
}

export function orderCost(order) {
  return COST_PER_UNIT * order.size;
}

// Why a bid counts or not; shown verbatim on the replay screen.
export function judgeBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: "passed" };
  if (!Number.isInteger(bid)) return { valid: false, reason: "not an integer bid" };
  if (capacityLeft < order.size) return { valid: false, reason: "not enough capacity left" };
  if (bid <= orderCost(order)) return { valid: false, reason: `bid ${bid} is not above cost ${orderCost(order)}` };
  if (bid > order.ceiling) return { valid: false, reason: `bid ${bid} is above ceiling ${order.ceiling}` };
  return { valid: true, reason: "valid bid" };
}

// One playing of the 30 orders: botSeatA and botSeatB are live bot
// instances created for this playing (see bot-interface file).
export function playOnePlaying(orders, botSeatA, botSeatB, playingNumber) {
  const seats = [
    { seat: "A", bot: botSeatA, capacityLeft: START_CAPACITY, score: 0, ordersWon: 0 },
    { seat: "B", bot: botSeatB, capacityLeft: START_CAPACITY, score: 0, ordersWon: 0 },
  ];
  const log = [];
  for (const order of orders) {
    const bids = seats.map((s) => {
      const visibleState = {
        order: { index: order.index, size: order.size, ceiling: order.ceiling },
        costPerUnit: COST_PER_UNIT,
        ownCapacityLeft: s.capacityLeft,
        ownScore: s.score,
        ordersLeft: ORDERS_PER_DUEL - order.index + 1,
        seat: s.seat,
        playing: playingNumber,
      };
      const bid = s.bot.bid(visibleState);
      return { seat: s.seat, botId: s.bot.id, bid, ...judgeBid(bid, order, s.capacityLeft) };
    });
    const valid = bids.filter((b) => b.valid);
    let winner = null;
    let explanation;
    if (valid.length === 0) {
      explanation = "No valid bid, so the order goes to nobody.";
    } else if (valid.length === 1) {
      winner = valid[0];
      explanation = `Only ${winner.botId} bid validly (${winner.bid}), so it wins unopposed.`;
    } else if (valid[0].bid === valid[1].bid) {
      winner = valid.find((b) => b.seat === TIE_PRIORITY_SEAT);
      explanation = `Equal bids at ${winner.bid}: fixed seat priority gives the order to seat ${TIE_PRIORITY_SEAT}.`;
    } else {
      winner = valid[0].bid < valid[1].bid ? valid[0] : valid[1];
      const loser = valid.find((b) => b !== winner);
      explanation = `${winner.botId} bid ${winner.bid}, below ${loser.botId}'s ${loser.bid}: lowest valid bid wins.`;
    }
    let earned = 0;
    if (winner) {
      const seatState = seats.find((s) => s.seat === winner.seat);
      earned = winner.bid - orderCost(order);
      seatState.capacityLeft -= order.size;
      seatState.score += earned;
      seatState.ordersWon += 1;
    }
    log.push({
      playing: playingNumber,
      order: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: orderCost(order),
      bids,
      winnerSeat: winner ? winner.seat : null,
      winnerBotId: winner ? winner.botId : null,
      earned,
      capacityLeftAfter: { A: seats[0].capacityLeft, B: seats[1].capacityLeft },
      scoreAfter: { A: seats[0].score, B: seats[1].score },
      explanation,
    });
  }
  return {
    playing: playingNumber,
    seatA: { botId: botSeatA.id, score: seats[0].score, capacityLeft: seats[0].capacityLeft, ordersWon: seats[0].ordersWon },
    seatB: { botId: botSeatB.id, score: seats[1].score, capacityLeft: seats[1].capacityLeft, ordersWon: seats[1].ordersWon },
    log,
  };
}

// A full duel: the same orders twice, seats swapped, totals decide.
// botFactoryA/B are reference-bot definitions with create(seed, seat).
export function playDuel(botFactoryA, botFactoryB, seed) {
  const orders = generateOrders(seed);
  const first = playOnePlaying(orders, botFactoryA.create(seed, "A"), botFactoryB.create(seed, "B"), 1);
  const second = playOnePlaying(orders, botFactoryB.create(seed, "A"), botFactoryA.create(seed, "B"), 2);
  const totalA = first.seatA.score + second.seatB.score;
  const totalB = first.seatB.score + second.seatA.score;
  const duel = {
    seed: String(seed),
    botA: botFactoryA.id,
    botB: botFactoryB.id,
    orders,
    playings: [first, second],
    totalA,
    totalB,
    winnerBotId: totalA === totalB ? null : totalA > totalB ? botFactoryA.id : botFactoryB.id,
    result: totalA === totalB ? "draw" : "win",
  };
  duel.logHash = duelLogHash(duel);
  return duel;
}

// Short stable hash of the whole duel log, shown beside the seed.
export function duelLogHash(duel) {
  const text = JSON.stringify([duel.seed, duel.botA, duel.botB, duel.playings.map((p) => p.log)]);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    h1 = Math.imul(h1 ^ text.charCodeAt(i), 0x01000193);
    h2 = Math.imul(h2 + text.charCodeAt(i), 0x85ebca6b) ^ (h2 >>> 13);
  }
  return ((h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0")).slice(0, 12);
}

// Flat 60-step view (both playings) for arena playback and replay stepping.
export function duelSteps(duel) {
  return duel.playings.flatMap((p) => p.log);
}

// One-line human summary of a finished duel, for lists and share text.
export function duelSummary(duel) {
  const a = duel.totalA;
  const b = duel.totalB;
  const verdict = a === b ? "draw" : `${a > b ? duel.botA : duel.botB} wins`;
  return `${duel.botA} ${a} - ${b} ${duel.botB} (${verdict}, seed ${duel.seed}, log ${duel.logHash})`;
}
