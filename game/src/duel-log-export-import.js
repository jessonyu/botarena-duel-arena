// duel-log-export-import.js — JSON export and import of a full duel log.
// Export: the whole duel (seed, bots, orders, both playings, totals, hash)
// as one JSON document. Import: parse it back, verify the log hash, and
// hand it to the replay screen so an imported loss can be stepped through.

import { duelLogHash } from "./duel-engine.js";

export const DUEL_LOG_FORMAT = "botarena-duel-log/v1";

export function exportDuelLogJson(duel) {
  return JSON.stringify({ format: DUEL_LOG_FORMAT, exportedFrom: "BotArena", duel }, null, 2);
}

export function importDuelLogJson(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("That is not valid JSON.");
  }
  const duel = parsed && parsed.format === DUEL_LOG_FORMAT ? parsed.duel : parsed;
  if (!duel || typeof duel.seed !== "string" || !Array.isArray(duel.playings) || duel.playings.length !== 2) {
    throw new Error("That JSON is not a BotArena duel log (needs seed and two playings).");
  }
  for (const playing of duel.playings) {
    if (!Array.isArray(playing.log) || playing.log.length !== 30) {
      throw new Error("Each playing of a duel log holds exactly 30 orders.");
    }
  }
  const recomputed = duelLogHash(duel);
  if (duel.logHash && duel.logHash !== recomputed) {
    throw new Error(`Log hash mismatch: file says ${duel.logHash}, log hashes to ${recomputed}.`);
  }
  duel.logHash = recomputed;
  return duel;
}

export function downloadDuelLog(duel) {
  const blob = new Blob([exportDuelLogJson(duel)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `botarena-duel-${duel.seed}-${duel.logHash}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
