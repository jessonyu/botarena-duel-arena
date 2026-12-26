/* BotArena deterministic engine — pure logic, no DOM, no dependencies.
   Same seed + same parameters => byte-identical result, in browser and Node. */
(function (global) {
  'use strict';

  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    const s = String(str);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // mulberry32: small, fast, fully deterministic PRNG.
  function makeRng(seed) {
    let a = hashSeed(seed);
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const ZONES = ['Harbor', 'Old Town', 'Airport Rd', 'University', 'Market Sq', 'North Depot', 'Riverside', 'Tech Park'];
  const CARGO = ['documents', 'groceries', 'spare parts', 'medicine', 'flowers', 'electronics', 'bakery box', 'tools'];

  // Eight house bots with distinct personalities. Player tunes Bot A freely;
  // any preset can also be loaded into either corner.
  const BOT_PRESETS = [
    { name: 'Vex',    title: 'Aggressive shader', costFactor: 0.97, speed: 1.15, capacity: 46, budget: 900,  shading: 0.72, capacityPressure: 0.35, exploration: 0.25 },
    { name: 'Mira',   title: 'Margin keeper',     costFactor: 1.00, speed: 1.00, capacity: 52, budget: 1000, shading: 0.28, capacityPressure: 0.60, exploration: 0.10 },
    { name: 'Bolt',   title: 'Speed merchant',    costFactor: 1.08, speed: 1.45, capacity: 38, budget: 850,  shading: 0.55, capacityPressure: 0.80, exploration: 0.15 },
    { name: 'Atlas',  title: 'Heavy hauler',      costFactor: 0.93, speed: 0.82, capacity: 78, budget: 1200, shading: 0.40, capacityPressure: 0.20, exploration: 0.05 },
    { name: 'Juno',   title: 'Explorer',          costFactor: 1.02, speed: 1.05, capacity: 48, budget: 950,  shading: 0.50, capacityPressure: 0.45, exploration: 0.85 },
    { name: 'Kite',   title: 'Deadline sniper',   costFactor: 1.04, speed: 1.30, capacity: 42, budget: 900,  shading: 0.62, capacityPressure: 0.95, exploration: 0.20 },
    { name: 'Onyx',   title: 'Budget miser',      costFactor: 0.90, speed: 0.95, capacity: 50, budget: 650,  shading: 0.35, capacityPressure: 0.50, exploration: 0.08 },
    { name: 'Sable',  title: 'Balanced pro',      costFactor: 0.99, speed: 1.10, capacity: 54, budget: 1050, shading: 0.48, capacityPressure: 0.55, exploration: 0.30 }
  ];

  function round2(n) { return Math.round(n * 100) / 100; }

  function generateOrders(seed, count) {
    const rng = makeRng('orders:' + seed);
    const orders = [];
    for (let i = 0; i < count; i++) {
      const distance = Math.round((4 + rng() * 24) * 10) / 10;      // km
      const weight = 1 + Math.floor(rng() * 9);                       // kg
      const rush = rng();
      // Deadline window in "ticks": tighter for rush orders.
      const deadline = Math.round((distance / (0.9 + rush * 0.9) + 4 + rng() * 8) * 10) / 10;
      const payoutCap = Math.round(60 + distance * 6.5 + weight * 7 + rush * 55);
      orders.push({
        id: i + 1,
        zone: ZONES[Math.floor(rng() * ZONES.length)],
        cargo: CARGO[Math.floor(rng() * CARGO.length)],
        distance, weight, deadline, payoutCap,
        rush: rush > 0.72
      });
    }
    return orders;
  }

  function privateCost(bot, order) {
    return round2((16 + order.distance * 2.3 + order.weight * 3.1) * bot.costFactor);
  }

  /* Simulate one duel. params: { deadlinePenalty (0..1), orderCount }
     Each bot: { name, costFactor, speed, capacity, budget,
                 shading (0..1: higher = bids closer to cost),
                 capacityPressure (0..1: raises bids as load grows),
                 exploration (0..1: seeded bid jitter) } */
  function simulateDuel(seed, botA, botB, params) {
    params = params || {};
    const orderCount = params.orderCount || 24;
    const deadlinePenalty = params.deadlinePenalty != null ? params.deadlinePenalty : 0.45;
    const orders = generateOrders(seed, orderCount);
    const rng = makeRng('bids:' + seed);
    const bots = [botA, botB].map(function (b) {
      return Object.assign({}, b, {
        load: 0, spent: 0, profit: 0, won: 0, late: 0, passed: 0, queue: 0
      });
    });

    const events = [];
    orders.forEach(function (order) {
      const bids = bots.map(function (bot) {
        const cost = privateCost(bot, order);
        const loadRatio = bot.capacity > 0 ? bot.load / bot.capacity : 1;
        // Hard constraints: budget exhausted or hold completely full => pass.
        if (bot.spent + cost > bot.budget || bot.load + order.weight > bot.capacity * 1.6) {
          bot.passed++;
          return { bot: bot.name, cost, bid: null, reason: bot.spent + cost > bot.budget ? 'budget exhausted' : 'hold full' };
        }
        const margin = 0.62 * (1 - bot.shading) + 0.04;
        let bid = cost * (1 + margin);
        bid += bot.capacityPressure * loadRatio * 26;                 // scarcity premium
        bid += bot.exploration * (rng() - 0.5) * 34;                  // seeded exploration
        if (order.rush) bid *= 1.06;
        bid = Math.max(round2(bid), round2(cost * 0.92));            // never suicide-bid
        if (bid > order.payoutCap) {
          bot.passed++;
          return { bot: bot.name, cost, bid: null, reason: 'above payout cap' };
        }
        return { bot: bot.name, cost, bid };
      });

      // Lowest valid bid wins the order.
      let winnerIdx = -1;
      bids.forEach(function (b, i) {
        if (b.bid != null && (winnerIdx === -1 || b.bid < bids[winnerIdx].bid)) winnerIdx = i;
      });

      let outcome = null;
      if (winnerIdx >= 0) {
        const bot = bots[winnerIdx];
        const cost = bids[winnerIdx].cost;
        const payment = bids[winnerIdx].bid;
        bot.load += order.weight;
        bot.queue += order.distance / (14 * bot.speed);
        const travel = order.distance / bot.speed + bot.queue;
        const lateBy = Math.max(0, round2(travel - order.deadline));
        const penalty = round2(lateBy * deadlinePenalty * 6);
        const profit = round2(payment - cost - penalty);
        bot.spent = round2(bot.spent + cost);
        bot.profit = round2(bot.profit + profit);
        bot.won++;
        if (lateBy > 0) bot.late++;
        // Fleet drains a little between orders so capacity pressure breathes.
        bots.forEach(function (b) { b.load = Math.max(0, round2(b.load - 3.2)); b.queue = Math.max(0, round2(b.queue - 1.6)); });
        outcome = { winner: bot.name, winnerIdx, payment, cost, penalty, lateBy, profit };
      } else {
        bots.forEach(function (b) { b.load = Math.max(0, round2(b.load - 3.2)); b.queue = Math.max(0, round2(b.queue - 1.6)); });
      }

      events.push({
        order, bids, outcome,
        snapshot: bots.map(function (b) {
          return { name: b.name, profit: b.profit, spent: b.spent, load: b.load, won: b.won, late: b.late, budgetLeft: round2(b.budget - b.spent) };
        })
      });
    });

    const totals = bots.map(function (b) {
      return { name: b.name, profit: b.profit, won: b.won, late: b.late, passed: b.passed, spent: b.spent, budgetLeft: round2(b.budget - b.spent) };
    });
    const winner = totals[0].profit === totals[1].profit ? null
      : (totals[0].profit > totals[1].profit ? totals[0].name : totals[1].name);
    return { seed: String(seed), orders, events, totals, winner, deadlinePenalty, orderCount };
  }

  /* 8-bot single-elimination bracket. Seeds derive from the master seed so the
     whole tournament replays identically. */
  function simulateTournament(seed, params) {
    const entrants = BOT_PRESETS.slice();
    const rounds = [];
    let current = entrants;
    const roundNames = ['Quarterfinals', 'Semifinals', 'Final'];
    for (let r = 0; r < 3; r++) {
      const matches = [];
      const next = [];
      for (let m = 0; m < current.length; m += 2) {
        const a = current[m], b = current[m + 1];
        const matchSeed = seed + ':r' + r + 'm' + (m / 2);
        const result = simulateDuel(matchSeed, a, b, params);
        const winnerBot = result.winner === a.name ? a : b; // ties advance first seed
        matches.push({ seed: matchSeed, a: a.name, b: b.name, totals: result.totals, winner: winnerBot.name, result });
        next.push(winnerBot);
      }
      rounds.push({ name: roundNames[r], matches });
      current = next;
    }
    return { seed: String(seed), rounds, champion: current[0].name };
  }

  const api = { hashSeed, makeRng, BOT_PRESETS, generateOrders, privateCost, simulateDuel, simulateTournament };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BotArena = api;
})(typeof window !== 'undefined' ? window : globalThis);
