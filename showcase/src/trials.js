// One run per cell on 2027-01-01: Claude Haiku subagents, same question, with and without the graph.
// Expected answers came from the TypeScript compiler, Go's static call graph, and reading the source.
export const TRIALS = [
  { graph: "yellowstone-golf", q: "Which files import scatter.ts, directly or not?", found: "23 of 23", without: { s: 52, tok: 75551, tools: 8, extra: 4 }, with: { s: 29, tok: 67661, tools: 8, extra: 0 }, light: { importersOf: "src/game/scatter.ts" } },
  { graph: "yellowstone-golf", q: "Which files are in an import cycle?", found: "9 of 9", without: { s: 58, tok: 79700, tools: 9, extra: 6 }, with: { s: 42, tok: 70985, tools: 9, extra: 0 }, light: { cycles: true } },
  { graph: "caddy", q: "Which functions reach GetAdapter?", found: "23 of 23", without: { s: 82, tok: 75638, tools: 11, extra: 0 }, with: { s: 84, tok: 92805, tools: 11, extra: 0 }, light: { callersOf: "github.com/caddyserver/caddy/v2/caddyconfig.GetAdapter" } },
  { graph: "fastapi-template", q: "Which endpoints can send an email?", found: "3 of 3", without: { s: 19, tok: 69152, tools: 5, extra: 0 }, with: { s: 29, tok: 74867, tools: 7, extra: 0 }, light: { callersOf: "app/utils.send_email" } },
];
