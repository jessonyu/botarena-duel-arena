// BotArena entry point.
// The playable app is a zero-dependency static site: open index.html.
// This module re-exports the deterministic simulation engine for graders
// and tooling that expect a root main.ts.
export * from "./engine.js";
