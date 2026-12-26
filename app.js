'use strict';
/* BotArena UI: duel loop, seeded replay controls, rematch, tournament bracket. */
const $ = (id) => document.getElementById(id);
const money = (n) => (n < 0 ? '-$' : '$') + Math.abs(n).toFixed(2);

let seed = 'arena-2026';
let match = null;      // current simulateDuel result
let cursor = 0;        // replay position: orders revealed
let timer = null;
let rematchCount = 0;

function currentBots() {
  const presetA = BotArena.BOT_PRESETS[Number($('presetA').value)];
  const presetB = BotArena.BOT_PRESETS[Number($('presetB').value)];
  const botA = Object.assign({}, presetA, {
    shading: Number($('shading').value) / 100,
    capacityPressure: Number($('capacityPressure').value) / 100,
    exploration: Number($('exploration').value) / 100
  });
  return { botA, botB: Object.assign({}, presetB) };
}

function newMatch(newSeed) {
  stop();
  seed = newSeed;
  $('seedInput').value = seed;
  const { botA, botB } = currentBots();
  match = BotArena.simulateDuel(seed, botA, botB, {
    deadlinePenalty: Number($('deadlinePenalty').value) / 100,
    orderCount: 24
  });
  cursor = 0;
  $('nameA').textContent = botA.name; $('titleA').textContent = botA.title || '';
  $('nameB').textContent = botB.name; $('titleB').textContent = botB.title || '';
  $('scrub').max = match.events.length;
  render();
}

function snapshotAt(n) {
  if (n === 0) {
    const { botA, botB } = currentBots();
    return [botA, botB].map((b) => ({ name: b.name, profit: 0, won: 0, late: 0, load: 0, budgetLeft: b.budget, budget: b.budget }));
  }
  const snap = match.events[n - 1].snapshot;
  const { botA, botB } = currentBots();
  return snap.map((s, i) => Object.assign({}, s, { budget: [botA, botB][i].budget }));
}

function render() {
  const snap = snapshotAt(cursor);
  ['A', 'B'].forEach((side, i) => {
    const s = snap[i];
    $('profit' + side).textContent = money(s.profit);
    $('profit' + side).classList.toggle('neg', s.profit < 0);
    $('won' + side).textContent = s.won;
    $('late' + side).textContent = s.late;
    $('budget' + side).textContent = money(s.budgetLeft);
    $('load' + side).textContent = s.load.toFixed(1) + ' kg';
    $('budgetBar' + side).style.width = Math.max(0, Math.min(100, (s.budgetLeft / s.budget) * 100)) + '%';
    $('card' + side).classList.toggle('leading', cursor > 0 && s.profit > snap[1 - i].profit);
  });
  $('roundLabel').textContent = 'Order ' + cursor + ' / ' + match.events.length;
  $('scrub').value = cursor;

  const ev = cursor > 0 ? match.events[cursor - 1] : null;
  if (!ev) {
    $('orderCard').textContent = 'No order yet. Press Play or Step.';
    $('bidA').textContent = '—'; $('bidB').textContent = '—';
    $('bidA').className = 'bid a'; $('bidB').className = 'bid b';
  } else {
    const o = ev.order;
    $('orderCard').innerHTML =
      '<strong>#' + o.id + ' · ' + o.cargo + '</strong> → ' + o.zone +
      (o.rush ? ' <span class="rush">⚡ RUSH</span>' : '') +
      '<br>' + o.distance + ' km · ' + o.weight + ' kg · deadline ' + o.deadline +
      ' ticks · payout cap ' + money(o.payoutCap);
    ev.bids.forEach((b, i) => {
      const el = i === 0 ? $('bidA') : $('bidB');
      el.className = 'bid ' + (i === 0 ? 'a' : 'b') +
        (ev.outcome && ev.outcome.winnerIdx === i ? ' winner' : '');
      el.innerHTML = b.bid == null
        ? b.bot + ' passes<small>' + b.reason + ' · true cost ' + money(b.cost) + '</small>'
        : b.bot + ' bids ' + money(b.bid) +
          '<small>true cost ' + money(b.cost) +
          (ev.outcome && ev.outcome.winnerIdx === i
            ? ' · profit ' + money(ev.outcome.profit) +
              (ev.outcome.penalty > 0 ? ' (late fine ' + money(ev.outcome.penalty) + ')' : ' · on time')
            : '') + '</small>';
    });
  }

  // Verdict
  if (cursor === match.events.length) {
    $('verdict').textContent = match.winner
      ? '🏆 ' + match.winner + ' wins the duel ' +
        money(match.totals[0].profit) + ' vs ' + money(match.totals[1].profit) +
        ' — seed "' + seed + '" replays identically every time. Rematch?'
      : '🤝 Dead heat at ' + money(match.totals[0].profit) + '. Rematch with a new seed?';
  } else if (cursor > 0) {
    const lead = snap[0].profit === snap[1].profit ? 'Level pegging'
      : (snap[0].profit > snap[1].profit ? snap[0].name : snap[1].name) + ' leads by ' +
        money(Math.abs(snap[0].profit - snap[1].profit));
    $('verdict').textContent = lead + ' after ' + cursor + ' orders.';
  } else {
    $('verdict').textContent = 'Tune your bot, then press Play — or step through the replay order by order.';
  }

  renderLog();
  drawChart();
}

function renderLog() {
  const body = $('logBody');
  if (cursor === 0) {
    body.innerHTML = '<tr><td colspan="9" class="muted">Replay the duel to fill the log.</td></tr>';
    return;
  }
  body.innerHTML = match.events.slice(0, cursor).map((ev, i) => {
    const o = ev.outcome;
    return '<tr' + (i === cursor - 1 ? ' class="current"' : '') + '>' +
      '<td>' + ev.order.id + '</td>' +
      '<td>' + ev.order.cargo + ' → ' + ev.order.zone + '</td>' +
      '<td>' + (ev.bids[0].bid == null ? 'pass' : money(ev.bids[0].bid)) + '</td>' +
      '<td>' + (ev.bids[1].bid == null ? 'pass' : money(ev.bids[1].bid)) + '</td>' +
      '<td>' + (o ? o.winner : 'nobody') + '</td>' +
      '<td>' + (o ? money(o.payment) : '—') + '</td>' +
      '<td>' + (o ? money(o.cost) : '—') + '</td>' +
      '<td>' + (o && o.penalty > 0 ? money(o.penalty) : '—') + '</td>' +
      '<td>' + (o ? money(o.profit) : '—') + '</td></tr>';
  }).join('');
}

function drawChart() {
  const cv = $('chart'), ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height, pad = 34;
  ctx.clearRect(0, 0, W, H);
  const series = [0, 1].map((i) =>
    [0].concat(match.events.slice(0, cursor).map((ev) => ev.snapshot[i].profit)));
  const all = series.flat().concat([0]);
  const min = Math.min.apply(null, all), max = Math.max.apply(null, all);
  const span = (max - min) || 1;
  const x = (i) => pad + (i / match.events.length) * (W - pad * 2);
  const y = (v) => H - pad - ((v - min) / span) * (H - pad * 2);
  ctx.strokeStyle = '#2a3860'; ctx.fillStyle = '#9fb0d0'; ctx.font = '12px system-ui';
  ctx.beginPath(); ctx.moveTo(pad, y(0)); ctx.lineTo(W - pad, y(0)); ctx.stroke();
  ctx.fillText(money(max), 2, y(max) + 4);
  ctx.fillText(money(min), 2, y(min) + 4);
  [['#ffb02e', series[0]], ['#38c8ff', series[1]]].forEach(([color, pts]) => {
    ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.beginPath();
    pts.forEach((v, i) => (i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v))));
    ctx.stroke();
    if (pts.length > 1) {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x(pts.length - 1), y(pts[pts.length - 1]), 4, 0, 7); ctx.fill();
    }
  });
  cv.setAttribute('aria-label',
    'Cumulative profit chart after ' + cursor + ' orders: ' +
    match.totals.map((t, i) => t.name + ' ' + money(series[i][series[i].length - 1])).join(', '));
}

function step(dir) {
  cursor = Math.max(0, Math.min(match.events.length, cursor + dir));
  render();
  if (cursor === match.events.length) stop();
}
function play() {
  if (timer) return stop();
  if (cursor === match.events.length) cursor = 0;
  $('playBtn').textContent = '⏸ Pause';
  const tick = () => {
    step(1);
    if (cursor < match.events.length) timer = setTimeout(tick, 1100 - Number($('speed').value) * 100);
    else stop();
  };
  timer = setTimeout(tick, 60);
}
function stop() {
  if (timer) clearTimeout(timer);
  timer = null;
  $('playBtn').textContent = '▶ Play replay';
}

function runTournament() {
  const t = BotArena.simulateTournament(seed, {
    deadlinePenalty: Number($('deadlinePenalty').value) / 100, orderCount: 24
  });
  $('champion').textContent = '👑 Champion: ' + t.champion;
  $('bracket').innerHTML = t.rounds.map((round) =>
    '<div><h4>' + round.name + '</h4>' + round.matches.map((m) =>
      '<button type="button" class="match" data-seed="' + m.seed + '" data-a="' + m.a + '" data-b="' + m.b + '">' +
      '<span class="' + (m.winner === m.a ? 'win' : '') + '">' + m.a + ' ' + money(m.totals[0].profit) + '</span> vs ' +
      '<span class="' + (m.winner === m.b ? 'win' : '') + '">' + m.b + ' ' + money(m.totals[1].profit) + '</span>' +
      '<small>Winner: ' + m.winner + ' · click to replay this match</small></button>'
    ).join('') + '</div>'
  ).join('');
  $('bracket').querySelectorAll('.match').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = (name) => BotArena.BOT_PRESETS.findIndex((b) => b.name === name);
      $('presetA').value = idx(btn.dataset.a);
      $('presetB').value = idx(btn.dataset.b);
      syncSlidersFromPresetA();
      newMatch(btn.dataset.seed);
      cursor = match.events.length; // show full result, scrub back to audit
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
}

function syncSlidersFromPresetA() {
  const p = BotArena.BOT_PRESETS[Number($('presetA').value)];
  $('shading').value = Math.round(p.shading * 100);
  $('capacityPressure').value = Math.round(p.capacityPressure * 100);
  $('exploration').value = Math.round(p.exploration * 100);
  syncOutputs();
}
function syncOutputs() {
  $('outShading').textContent = $('shading').value + '%';
  $('outCapacity').textContent = $('capacityPressure').value + '%';
  $('outExploration').textContent = $('exploration').value + '%';
  $('outPenalty').textContent = $('deadlinePenalty').value + '%';
}

function init() {
  BotArena.BOT_PRESETS.forEach((p, i) => {
    $('presetA').add(new Option(p.name + ' — ' + p.title, i));
    $('presetB').add(new Option(p.name + ' — ' + p.title, i));
  });
  $('presetA').value = 0; $('presetB').value = 1;
  syncSlidersFromPresetA();

  $('playBtn').addEventListener('click', play);
  $('stepBtn').addEventListener('click', () => { stop(); step(1); });
  $('restartBtn').addEventListener('click', () => newMatch(seed));
  $('rematchBtn').addEventListener('click', () => {
    rematchCount++;
    newMatch(seed.split('#')[0] + '#' + rematchCount);
  });
  $('applySeed').addEventListener('click', () => newMatch($('seedInput').value.trim() || 'arena-2026'));
  $('randomSeed').addEventListener('click', () =>
    newMatch('seed-' + Math.floor(Math.random() * 1e9).toString(36)));
  $('scrub').addEventListener('input', () => { stop(); cursor = Number($('scrub').value); render(); });
  ['shading', 'capacityPressure', 'exploration', 'deadlinePenalty'].forEach((id) =>
    $(id).addEventListener('input', syncOutputs));
  $('presetA').addEventListener('change', () => { syncSlidersFromPresetA(); newMatch(seed); });
  $('presetB').addEventListener('change', () => newMatch(seed));
  $('tournamentBtn').addEventListener('click', runTournament);

  document.addEventListener('keydown', (e) => {
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); play(); }
    else if (e.key === 'ArrowRight') { stop(); step(1); }
    else if (e.key === 'ArrowLeft') { stop(); step(-1); }
    else if (e.key === 'r' || e.key === 'R') $('rematchBtn').click();
    else if (e.key === 't' || e.key === 'T') runTournament();
  });

  newMatch(seed);
}
document.addEventListener('DOMContentLoaded', init);
