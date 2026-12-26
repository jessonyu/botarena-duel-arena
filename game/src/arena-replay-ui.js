// arena-replay-ui.js — the five screens, all driven by the real engine.
// Arena (live duel, play/pause/step), Replay (seed + log hash, why each
// order was won or lost), Leaderboard, Version comparison, Developer page.

import { playDuel, duelSteps, START_CAPACITY } from "./duel-engine.js";
import { REFERENCE_BOTS, botById } from "./bot-interface-and-reference-bots.js";
import { runLeaderboardRoundRobin, compareBotVersions } from "./leaderboard-and-version-comparison.js";
import { downloadDuelLog, importDuelLogJson } from "./duel-log-export-import.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let duel = null;
let step = 0; // orders revealed, 0..60
let timer = null;
let replayDuel = null;
let replayStep = 1;

function fillBotSelect(select, selectedId) {
  select.innerHTML = REFERENCE_BOTS.map(
    (b) => `<option value="${b.id}"${b.id === selectedId ? " selected" : ""}>${esc(b.name)}</option>`,
  ).join("");
}

function botName(id) {
  return botById(id).name;
}

function totalsAt(duelObj, revealed) {
  const steps = duelSteps(duelObj).slice(0, revealed);
  let scoreA = 0, scoreB = 0, capA = START_CAPACITY, capB = START_CAPACITY;
  for (const s of steps) {
    if (s.winnerBotId === duelObj.botA) scoreA += s.earned;
    if (s.winnerBotId === duelObj.botB) scoreB += s.earned;
  }
  const last = steps[steps.length - 1];
  if (last) {
    const aIsSeatA = last.playing === 1;
    capA = aIsSeatA ? last.capacityLeftAfter.A : last.capacityLeftAfter.B;
    capB = aIsSeatA ? last.capacityLeftAfter.B : last.capacityLeftAfter.A;
  }
  return { scoreA, scoreB, capA, capB };
}

function renderArena() {
  $("banner-seed").textContent = duel.seed;
  $("banner-hash").textContent = duel.logHash;
  const t = totalsAt(duel, step);
  const done = step >= 60;
  const card = (botId, score, cap, seatNote) => `
    <div class="bot-card${done && duel.winnerBotId === botId ? " winner" : ""}">
      <h2>${esc(botName(botId))}</h2><p class="desc">${esc(botById(botId).description)} ${seatNote}</p>
      <div class="big-score">${score}</div><div>points · capacity left ${cap} / ${START_CAPACITY}</div>
      <div class="capacity-bar"><div class="capacity-fill" style="width:${(cap / START_CAPACITY) * 100}%"></div></div>
    </div>`;
  $("scoreboard").innerHTML =
    card(duel.botA, t.scoreA, t.capA, "(seat A first)") +
    `<div class="vs">VS<br><small>${done ? (duel.result === "draw" ? "DRAW" : `${esc(botName(duel.winnerBotId))} wins`) : `playing ${step < 30 ? 1 : 2} of 2`}</small></div>` +
    card(duel.botB, t.scoreB, t.capB, "(seat B first)");
  $("scrub").value = step;
  $("progress-label").textContent = `Order ${step} / 60`;
  $("play-pause").textContent = timer ? "⏸ Pause" : "▶ Play";
  const steps = duelSteps(duel);
  const current = steps[step - 1];
  $("current-order").innerHTML = current
    ? `<div class="order-head">Playing ${current.playing} · Order ${current.order}: ${current.size} units, ceiling ${current.ceiling} pts, cost ${current.cost}</div>
       ${current.bids.map((b) => `<div class="bid-row${current.winnerSeat === b.seat ? " won" : ""}"><span>Seat ${b.seat} · ${esc(botName(b.botId))}</span><span class="bid-amount">${b.bid === null ? "pass" : b.bid}</span><span>${esc(b.reason)}</span></div>`).join("")}
       <p class="why">${esc(current.explanation)}${current.winnerBotId ? ` Earned ${current.earned} pts.` : ""}</p>`
    : `<div class="order-head">Ready</div><p>Press Play or Step to reveal the sealed bids order by order. Both playings of the same 30 orders count; seats swap for playing 2.</p>`;
  $("order-log").innerHTML =
    `<tr><th>Play</th><th>#</th><th>Size</th><th>Ceil</th><th>Bid A-seat</th><th>Bid B-seat</th><th>Winner</th><th>+pts</th></tr>` +
    steps.slice(0, step).map((s, i) => `<tr class="${i === step - 1 ? "current" : ""}"><td>${s.playing}</td><td>${s.order}</td><td>${s.size}</td><td>${s.ceiling}</td><td>${s.bids[0].bid ?? "pass"}</td><td>${s.bids[1].bid ?? "pass"}</td><td>${s.winnerBotId ? esc(botName(s.winnerBotId)) : "nobody"}</td><td>${s.earned}</td></tr>`).join("");
}

function runArenaDuel() {
  duel = playDuel(botById($("bot-a").value), botById($("bot-b").value), $("seed-input").value.trim() || "arena-2026");
  step = 0;
  stopTimer();
  renderArena();
}
function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

function renderReplay() {
  const steps = duelSteps(replayDuel);
  const s = steps[replayStep - 1];
  $("banner-seed").textContent = replayDuel.seed;
  $("banner-hash").textContent = replayDuel.logHash;
  $("replay-hero").innerHTML = `
    <div><div class="label">REPLAY SEED</div><div class="value">${esc(replayDuel.seed)}</div></div>
    <div><div class="label">DUEL LOG HASH</div><div class="value">${esc(replayDuel.logHash)}</div></div>
    <div><div class="label">FINAL</div><div class="value">${replayDuel.totalA}–${replayDuel.totalB}</div></div>`;
  $("replay-scrub").value = replayStep;
  $("replay-label").textContent = `Playing ${s.playing} · order ${s.order} of 30 (${replayStep}/60)`;
  $("replay-detail").innerHTML = `
    <div class="order-head">${esc(botName(replayDuel.botA))} vs ${esc(botName(replayDuel.botB))} — order ${s.order}: ${s.size} units, ceiling ${s.ceiling}, cost ${s.cost}</div>
    ${s.bids.map((b) => `<div class="bid-row${s.winnerSeat === b.seat ? " won" : ""}"><span>Seat ${b.seat} · ${esc(botName(b.botId))}</span><span class="bid-amount">${b.bid === null ? "pass" : b.bid}</span><span>${esc(b.reason)}</span></div>`).join("")}
    <p class="why">Why: ${esc(s.explanation)}</p>
    <p>Capacity after: seat A ${s.capacityLeftAfter.A}, seat B ${s.capacityLeftAfter.B} · Score after: seat A ${s.scoreAfter.A}, seat B ${s.scoreAfter.B}. Same seed + same bots always reproduces this exact log (hash above).</p>`;
}

function openReplay(duelObj) {
  replayDuel = duelObj;
  replayStep = 1;
  renderReplay();
}

function renderLeaderboard() {
  const rows = runLeaderboardRoundRobin(REFERENCE_BOTS);
  $("leaderboard-table").innerHTML =
    `<tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th>Avg score</th></tr>` +
    rows.map((r, i) => `<tr><td>${i + 1}</td><td><strong>${esc(r.name)}</strong></td><td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td><strong>${r.points}</strong></td><td>${r.averageScore.toFixed(1)}</td></tr>`).join("");
}

function renderComparison() {
  const botX = botById($("compare-x").value);
  const botY = botById($("compare-y").value);
  const opponents = REFERENCE_BOTS.filter((b) => b.id !== botX.id && b.id !== botY.id).slice(0, 3);
  const result = compareBotVersions(botX, botY, opponents);
  $("compare-summary").innerHTML = `
    <h2>${esc(botX.name)} (X) vs ${esc(botY.name)} (Y)</h2>
    <p>Opponents: ${opponents.map((o) => esc(o.name)).join(", ")} · seeds compare-1…5, identical for X and Y.</p>
    <p>Total score X <strong>${result.totalX}</strong> · Y <strong>${result.totalY}</strong> ·
    difference <strong class="${result.difference >= 0 ? "pos" : "neg"}">${result.difference >= 0 ? "+" : ""}${result.difference}</strong> for Y ·
    ${result.changedOrders.length} orders changed outcome.</p>
    <table><tr><th>Opponent</th><th>Seed</th><th>X score</th><th>Y score</th><th>Difference</th></tr>
    ${result.rows.map((r) => `<tr><td>${esc(botName(r.opponent))}</td><td>${esc(r.seed)}</td><td>${r.scoreX}</td><td>${r.scoreY}</td><td class="${r.difference >= 0 ? "pos" : "neg"}">${r.difference >= 0 ? "+" : ""}${r.difference}</td></tr>`).join("")}</table>`;
  $("compare-changed").innerHTML =
    `<tr><th>Opponent</th><th>Seed</th><th>Play</th><th>#</th><th>Size/Ceil</th><th>With X</th><th>With Y</th></tr>` +
    result.changedOrders.slice(0, 60).map((c) => `<tr class="changed"><td>${esc(botName(c.opponent))}</td><td>${esc(c.seed)}</td><td>${c.playing}</td><td>${c.order}</td><td>${c.size}/${c.ceiling}</td><td>${c.withX.won ? `won +${c.withX.earned}` : `lost to ${esc(c.withX.winner)}`}</td><td>${c.withY.won ? `won +${c.withY.earned}` : `lost to ${esc(c.withY.winner)}`}</td></tr>`).join("");
}

function showScreen(name) {
  document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.screen === name)));
  for (const screen of ["arena", "replay", "leaderboard", "compare", "developer"]) {
    $(`screen-${screen}`).hidden = screen !== name;
  }
  if (name === "replay") renderReplay();
}

function init() {
  fillBotSelect($("bot-a"), "taktik");
  fillBotSelect($("bot-b"), "sprint");
  fillBotSelect($("replay-bot-a"), "taktik");
  fillBotSelect($("replay-bot-b"), "sprint");
  fillBotSelect($("compare-x"), "taktik-v1");
  fillBotSelect($("compare-y"), "taktik-v2");
  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => showScreen(b.dataset.screen)));
  $("arena-controls").addEventListener("submit", (e) => { e.preventDefault(); runArenaDuel(); });
  $("step-forward").addEventListener("click", () => { step = Math.min(60, step + 1); renderArena(); });
  $("step-back").addEventListener("click", () => { step = Math.max(0, step - 1); renderArena(); });
  $("scrub").addEventListener("input", (e) => { step = Number(e.target.value); renderArena(); });
  $("play-pause").addEventListener("click", () => {
    if (timer) { stopTimer(); renderArena(); return; }
    if (step >= 60) step = 0;
    timer = setInterval(() => { step += 1; if (step >= 60) stopTimer(); renderArena(); }, 650);
    renderArena();
  });
  $("replay-controls").addEventListener("submit", (e) => {
    e.preventDefault();
    openReplay(playDuel(botById($("replay-bot-a").value), botById($("replay-bot-b").value), $("replay-seed").value.trim() || "arena-2026"));
  });
  $("replay-forward").addEventListener("click", () => { replayStep = Math.min(60, replayStep + 1); renderReplay(); });
  $("replay-back").addEventListener("click", () => { replayStep = Math.max(1, replayStep - 1); renderReplay(); });
  $("replay-scrub").addEventListener("input", (e) => { replayStep = Number(e.target.value); renderReplay(); });
  $("run-leaderboard").addEventListener("click", renderLeaderboard);
  $("compare-controls").addEventListener("submit", (e) => { e.preventDefault(); renderComparison(); });
  $("export-log").addEventListener("click", () => downloadDuelLog(duel));
  const importText = (text) => {
    try {
      const imported = importDuelLogJson(text);
      duel = imported; step = 60; renderArena();
      openReplay(imported);
      $("import-status").textContent = `Imported duel ${imported.seed} (hash ${imported.logHash}). Open the Replay tab to step through it.`;
    } catch (err) {
      $("import-status").textContent = `Import failed: ${err.message}`;
    }
  };
  $("import-paste").addEventListener("click", () => importText($("import-text").value));
  $("import-log").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (file) importText(await file.text());
  });
  document.addEventListener("keydown", (e) => {
    if (e.target.matches("input,select,textarea")) return;
    if (e.key === "ArrowRight") { step = Math.min(60, step + 1); renderArena(); }
    if (e.key === "ArrowLeft") { step = Math.max(0, step - 1); renderArena(); }
  });
  runArenaDuel();
  step = 18; // land mid-duel so the arena shows a live position
  renderArena();
  openReplay(duel);
  replayStep = 12;
  renderLeaderboard();
  renderComparison();
  const shot = new URLSearchParams(location.search).get("shot");
  if (shot && ["arena", "replay", "leaderboard", "compare", "developer"].includes(shot)) showScreen(shot);
}

init();
