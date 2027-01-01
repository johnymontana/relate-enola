import "@fontsource/barlow/400.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import * as db from "./db.js";
import * as Q from "./queries.js";
import * as map from "./map.js";
import { cycles, hops, shortName } from "./graph.js";
import { GRAPHS } from "./graphs.js";
import { TRIALS } from "./trials.js";

const $ = (id) => document.getElementById(id);
const h = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  if (props.pressed !== undefined) e.setAttribute("aria-pressed", props.pressed);
  e.append(...kids.filter((k) => k !== null && k !== undefined));
  return e;
};
const plural = (n, one, many = one + "s") => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const panel = $("panel");
const HOPS = 4;

let g = {}, lens = "impact", turn = 0;

const LENSES = {
  impact: ["Blast radius", impact],
  routes: ["API routes", routes],
  cycles: ["Import cycles", importCycles],
  packages: ["Packages", packages],
  agents: ["Agent trials", agents],
  query: ["Ask in Cypher", ask],
};
for (const [id, [title]] of Object.entries(LENSES)) $("lenses").append(h("button", { type: "button", textContent: title, pressed: false, onclick: () => show(id) }));
[...$("lenses").children].forEach((b, i) => (b.dataset.id = Object.keys(LENSES)[i]));
for (const x of GRAPHS) $("graph").append(h("option", { value: x.id, textContent: `${x.title} (${x.about})` }));

const finding = (text) => ($("finding").textContent = text);
function legend(items) {
  $("legend").replaceChildren(...items.map(([v, t]) => {
    const i = h("i");
    i.style.background = `var(--${v})`;
    return h("span", {}, i, t);
  }));
}
const HOP_LEGEND = [["h0", "start"], ["h1", "1 hop"], ["h2", "2"], ["h3", "3"], ["h4", "4"]];
const code = (...queries) => h("details", {}, h("summary", { textContent: "Cypher behind this view" }), ...queries.map((q) => h("pre", { textContent: q })));
const fileOf = (repo, file) => (g.multi ? `${repo}/${file}` : file);
const list = (items, limit = 12) => {
  const ul = h("ul", { className: "plain" }, ...items.slice(0, limit).map((t) => h("li", { textContent: t })));
  if (items.length > limit) ul.append(h("li", { className: "note", textContent: `and ${items.length - limit} more` }));
  return ul;
};

async function load(source, meta) {
  const mine = ++turn;
  $("busy").hidden = false;
  $("busy").textContent = `Opening ${meta.title}…`;
  try {
    const info = await db.open(source);
    const [[snap], symbols, imports] = [await db.rows(Q.SNAPSHOT), await db.rows(Q.SYMBOLS), await db.rows(Q.FILE_IMPORTS)];
    if (mine !== turn) return;
    if (!snap) throw new Error("This graph has no Enola snapshot.");
    const multi = new Set(symbols.map((s) => s.repo)).size > 1;
    g = { meta, multi, imports, cache: {} };
    g.symbols = new Map(symbols.map((s) => [s.id, { ...s, short: shortName(s.name), path: fileOf(s.repo, s.file) }]));
    const counts = new Map();
    for (const s of g.symbols.values()) counts.set(s.path, (counts.get(s.path) ?? 0) + 1);
    for (const e of imports) for (const f of [fileOf(e.repo, e.importer), fileOf(e.repo, e.imported)]) if (!counts.has(f)) counts.set(f, 0);
    g.files = counts;
    g.named = Map.groupBy(new Set([...g.symbols.values()].map((s) => `${s.file}\n${s.path}`)), (x) => x.split("\n")[0]);
    map.light();
    map.draw(counts);
    $("facts").textContent = `${plural(g.symbols.size, "symbol")} in ${plural(counts.size, "file")}. ${(info.size / 1e6).toFixed(1)} MB graph, opened in ${Math.round(info.ms)} ms. Everything runs in this tab.`;
    $("busy").hidden = true;
    await show(lens);
  } catch (e) {
    if (mine !== turn) return;
    $("busy").textContent = `Could not open ${meta.title}. ${e.message}`;
    panel.replaceChildren();
  }
}

async function show(id) {
  lens = id;
  const mine = ++turn;
  for (const b of $("lenses").children) b.setAttribute("aria-pressed", b.dataset.id === id);
  history.replaceState(null, "", `#${g.meta.id ?? "file"}/${id}`);
  map.light();
  map.pick(() => {});
  finding("");
  legend([]);
  try {
    await LENSES[id][1](() => mine === turn);
  } catch (e) {
    if (mine === turn) panel.replaceChildren(h("p", { className: "err", textContent: e.message }));
  }
}

/** A list of choices that keeps one pressed. */
function choices(items, onPick) {
  const ul = h("ul", { className: "pick" });
  for (const it of items) {
    const b = h("button", { type: "button", pressed: false, onclick: () => {
      for (const o of ul.querySelectorAll("button")) o.setAttribute("aria-pressed", o === b);
      onPick(it.value);
    } }, h("span", { textContent: it.label }), h("small", { textContent: it.note ?? "" }));
    ul.append(h("li", {}, b));
  }
  return ul;
}

// How far a change to a function can reach.
async function walk(ids, dir) {
  const [q, far] = dir === "up" ? [Q.CALLERS, "src"] : [Q.CALLEES, "dst"];
  const { depth, edges } = await hops(ids, HOPS, (frontier) => db.rows(q, { frontier }), far);
  const files = new Map();
  for (const [id, d] of depth) {
    const s = g.symbols.get(id);
    if (s && d < (files.get(s.path) ?? 99)) files.set(s.path, d);
  }
  const pairs = edges.map((e) => [g.symbols.get(e.src)?.path, g.symbols.get(e.dst)?.path]);
  return { depth, files, pairs, count: [...depth].filter(([id, d]) => d && g.symbols.has(id)).length };
}

async function impact(live) {
  g.cache.busy ??= (await db.rows(Q.BUSIEST)).filter((r) => g.symbols.has(r.id));
  if (!live()) return;
  let dir = "up", chosen, run = 0;
  const out = h("div");
  const results = h("div");
  const search = h("input", { type: "search", id: "search", placeholder: "Find a function, type or file", oninput: () => fill() });
  search.setAttribute("aria-label", search.placeholder);
  const fill = () => {
    const t = search.value.trim().toLowerCase();
    const reach = new Map(g.cache.busy.map((r) => [r.id, r.reach]));
    const found = t
      ? [...g.symbols.values()].filter((s) => s.short.toLowerCase().includes(t) || s.path.toLowerCase().includes(t)).sort((a, b) => (reach.get(b.id) ?? 0) - (reach.get(a.id) ?? 0))
      : g.cache.busy.slice(0, 12).map((r) => g.symbols.get(r.id));
    results.replaceChildren(
      h("h3", { textContent: t ? plural(found.length, "match", "matches") : "Furthest reach" }),
      choices(found.slice(0, 40).map((s) => ({ value: s, label: s.short, note: s.path })), (s) => ((chosen = s), trace())),
    );
  };
  const trace = async () => {
    if (!chosen) return;
    const mine = ++run;
    const r = await walk([chosen.id], dir);
    const ids = [...r.depth.keys()];
    const tests = dir === "up" ? await db.rows(Q.TESTS_OF, { ids }) : [];
    const ways = dir === "up" ? await db.rows(Q.ROUTES_OF, { ids }) : [];
    const outside = dir === "down" ? await db.rows(Q.OUTSIDE, { ids }) : [];
    if (!live() || mine !== run) return;
    map.light(r.files, r.pairs);
    legend(HOP_LEGEND);
    const others = r.files.size - 1;
    finding(dir === "up"
      ? `A change to ${chosen.short} can reach ${plural(r.count, "symbol")} in ${plural(others, "other file")} within ${HOPS} calls.`
      : `${chosen.short} depends on ${plural(r.count, "symbol")} in ${plural(others, "other file")} within ${HOPS} calls.`);
    const near = ids.filter((id) => r.depth.get(id) === 1 && g.symbols.has(id)).map((id) => g.symbols.get(id));
    const parts = [h("p", { className: "note", textContent: `${chosen.path}:${chosen.line}` }),
      h("h3", { textContent: `${dir === "up" ? "Direct callers" : "Calls directly"}: ${near.length}` }), list(near.map((s) => `${s.short} (${s.path}:${s.line})`))];
    if (ways.length) parts.push(h("h3", { textContent: `Endpoints affected: ${ways.length}` }), list(ways.map((w) => `${(w.methods ?? []).join(", ")} ${w.path}`)));
    if (tests.length) parts.push(h("h3", { textContent: `Test files to run: ${tests.length}` }), list(tests.map((t) => t.file)));
    for (const [origin, title] of [["external", "Third-party code reached"], ["stdlib", "Standard library reached"]]) {
      const x = outside.filter((o) => o.origin === origin);
      if (x.length) parts.push(h("h3", { textContent: `${title}: ${x.length}` }), list(x.map((o) => o.target), 8));
    }
    out.replaceChildren(...parts);
    if (matchMedia("(max-width:820px)").matches) $("stage").scrollIntoView({ block: "start" });
  };
  const seg = h("div", { className: "seg" });
  for (const [d, t] of [["up", "What a change affects"], ["down", "What it depends on"]])
    seg.append(h("button", { type: "button", textContent: t, pressed: d === dir, onclick: (e) => {
      dir = d;
      for (const b of seg.children) b.setAttribute("aria-pressed", b === e.target);
      trace();
    } }));
  panel.replaceChildren(h("h2", { textContent: "What breaks if I change this?" }), search, results, seg, out,
    h("p", { className: "note", textContent: "Includes functions passed as values, so treat the result as candidates to check. Calls through an interface or an untyped variable can be missing." }),
    code(Q.CALLERS, Q.TESTS_OF, Q.ROUTES_OF));
  map.pick((path) => ((search.value = path), fill()));
  fill();
  results.querySelector("button")?.click();
}

async function routes(live) {
  const all = await db.rows(Q.ROUTES);
  if (!live()) return;
  const head = h("h2", { textContent: "Which code answers this request?" });
  if (!all.length) return panel.replaceChildren(head, h("p", { textContent: "Enola linked no HTTP route to a handler in this codebase. The FastAPI template has them." }), code(Q.ROUTES));
  const out = h("div");
  const ul = choices(all.map((r) => ({ value: r, label: `${(r.methods ?? []).join(", ")} ${r.path}`, note: r.clients.length ? plural(r.clients.length, "client call") : "" })), async (r) => {
    const down = await walk([r.handler], "down");
    const clients = r.clients.length ? await db.rows(Q.CLIENT_CALLERS, { ids: r.clients }) : [];
    const callers = clients.map((c) => c.caller).filter((id) => g.symbols.has(id));
    const up = callers.length ? await walk(callers, "up") : { files: new Map(), pairs: [] };
    if (!live()) return;
    const s = g.symbols.get(r.handler);
    const files = new Map(down.files);
    for (const [f, d] of up.files) if (!files.has(f)) files.set(f, Math.min(d + 1, 4));
    const link = clients.map((c) => [fileOf(c.repo, c.file), s?.path]);
    map.light(files, [...down.pairs, ...up.pairs, ...link]);
    legend(HOP_LEGEND);
    finding(`${(r.methods ?? []).join(", ")} ${r.path} is answered by ${s?.short ?? "a handler"}${down.count ? `, which uses ${plural(down.count, "symbol")} within ${HOPS} calls` : ""}.`);
    const used = [...down.depth.keys()].filter((id) => id !== r.handler && g.symbols.has(id)).map((id) => g.symbols.get(id));
    out.replaceChildren(h("p", { className: "note", textContent: s ? `Handler: ${s.path}:${s.line}` : "" }),
      ...(used.length ? [h("h3", { textContent: "Code it uses" }), list(used.map((x) => `${x.short} (${x.path}:${x.line})`))] : []),
      ...(clients.length ? [h("h3", { textContent: "Called from" }), h("p", { className: "note", textContent: g.meta.routeNote ?? "" }), list(clients.map((c) => `${fileOf(c.repo, c.file)}:${c.line}${g.symbols.has(c.caller) ? ` in ${g.symbols.get(c.caller).short}` : ""}`))] : []));
  });
  panel.replaceChildren(head, ul, out, code(Q.ROUTES, Q.CLIENT_CALLERS, Q.CALLEES));
  const first = all.findIndex((r) => r.path === g.meta.firstRoute);
  const b = ul.querySelectorAll("button")[Math.max(0, first)];
  ul.scrollTop = b.offsetTop - ul.offsetTop;
  b.click();
}

const importPairs = () => g.imports.map((e) => [fileOf(e.repo, e.importer), fileOf(e.repo, e.imported)]);
async function importCycles() {
  const pairs = importPairs(), found = cycles(pairs);
  const draw = (groups) => {
    const files = new Map(groups.flat().map((f) => [f, 1]));
    const group = new Map(groups.flatMap((c, i) => c.map((f) => [f, i])));
    map.light(files, pairs.filter(([a, b]) => group.has(a) && group.get(a) === group.get(b)));
  };
  draw(found);
  const n = found.flat().length;
  finding(found.length ? `${plural(found.length, "import cycle")} tangle${found.length === 1 ? "s" : ""} ${plural(n, "file")} together.` : "No import cycles between files in this graph.");
  legend(found.length ? [["h1", "in a cycle"]] : []);
  const out = h("div");
  panel.replaceChildren(h("h2", { textContent: "Which files can't be separated?" }),
    h("p", { textContent: "Each group imports itself through its members. An agent splitting a module, or moving a file, has to handle the whole group at once." }),
    choices(found.map((c) => ({ value: c, label: c[0], note: plural(c.length, "file") })), (c) => {
      draw([c]);
      out.replaceChildren(h("h3", { textContent: plural(c.length, "file") }), list(c, 40));
    }), out,
    h("p", { className: "note", textContent: "Type-only imports count. Imports made by test files and by import.meta.glob are not in the graph." }), code(Q.FILE_IMPORTS));
}

async function packages(live) {
  const all = await db.rows(Q.PACKAGES);
  if (!live()) return;
  const used = all.filter((p) => p.files.some((f) => f !== null));
  const out = h("div");
  const name = (p) => p.name ?? p.purl;
  const ul = choices(all.map((p) => ({ value: p, label: name(p), note: [p.version ?? p.constraint, p.files.length ? plural(p.files.length, "file") : "no import found"].filter(Boolean).join(", ") })), (p) => {
    const files = p.files.map((f) => (g.multi ? f : f.slice(f.indexOf("/") + 1)));
    map.light(new Map(files.map((f) => [f, 1])));
    legend([["h1", "imports it"]]);
    finding(files.length ? `${plural(files.length, "file")} import${files.length === 1 ? "s" : ""} ${name(p)}. An advisory for it starts there.` : `No import of ${name(p)} was found. It may be a tool, a transitive pin, or unused.`);
    out.replaceChildren(h("p", { className: "note", textContent: `${p.version ? `Locked at ${p.version}` : `No locked version in the graph${p.constraint ? `; declared as ${p.constraint}` : ""}`}${p.dev ? ". Development only" : ""}` }), list(files));
  });
  panel.replaceChildren(h("h2", { textContent: "Where does this package touch my code?" }), h("p", { textContent: `${plural(all.length, "declared package")}, ${used.length} with an import in the code.` }), ul, out, code(Q.PACKAGES));
  ul.querySelector("button")?.click();
}

async function agents(live) {
  const row = (t, label, x) => h("tr", {}, h("td", { textContent: label }), h("td", { textContent: t.found }), h("td", { textContent: String(x.extra) }), h("td", { textContent: `${x.s} s` }), h("td", { textContent: `${Math.round(x.tok / 1000)}k` }));
  const blocks = TRIALS.map((t) => h("section", {}, h("h3", { textContent: t.q }),
    h("div", { className: "scroll" }, h("table", {}, h("tr", {}, ...["", "Found", "Extra", "Time", "Tokens"].map((c) => h("th", { textContent: c }))), row(t, "Source only", t.without), row(t, "With graph", t.with))),
    h("button", { type: "button", className: "go", textContent: t.graph === g.meta.id ? "Show on the map" : `Open ${GRAPHS.find((x) => x.id === t.graph).title}`, onclick: () => (t.graph === g.meta.id ? answer(t) : start(t.graph)) })));
  const answer = async ({ light, q }) => {
    if (light.cycles) {
      const pairs = importPairs().filter((e) => e.every((f) => f.startsWith("src/"))), files = new Set(cycles(pairs).flat());
      map.light(new Map([...files].map((f) => [f, 1])), pairs.filter(([a, b]) => files.has(a) && files.has(b)));
    } else if (light.importersOf) {
      const into = new Map();
      for (const [a, b] of importPairs()) if (a.startsWith("src/")) into.set(b, [...(into.get(b) ?? []), a]);
      const r = await hops([light.importersOf], 20, async (f) => f.flatMap((dst) => (into.get(dst) ?? []).map((src) => ({ src, dst }))), "src");
      map.light(r.depth, r.edges.map((e) => [e.src, e.dst]));
    } else {
      const s = [...g.symbols.values()].find((x) => x.name === light.callersOf);
      if (!s) throw new Error(`${light.callersOf} is not in this graph.`);
      const r = await walk([s.id], "up");
      if (!live()) return;
      map.light(r.files, r.pairs);
    }
    legend(light.cycles ? [["h1", "in a cycle"]] : HOP_LEGEND.with(4, ["h4", "4 or more"]));
    finding(q);
  };
  panel.replaceChildren(h("h2", { textContent: "Does the graph help an agent?" }),
    h("p", { textContent: "In these four questions, both agents found every expected item. The graph didn't make answers more complete, and it cost more tokens on two of them." }),
    h("p", { className: "note", textContent: "Claude Haiku, one run each, so differences in time and tokens may be chance. The extra files come from import.meta.glob. The question didn't ask for those, but the bundler does load them, and the graph doesn't show them." }), ...blocks);
  const here = TRIALS.find((t) => t.graph === g.meta.id);
  if (here) await answer(here);
  else finding("No trial used this codebase. Open one of the others from the list.");
}

async function ask() {
  const input = h("textarea", { id: "cypher", spellcheck: false, value: "MATCH (c:EnolaFact {kind: 'symbol'})-[:ENOLA_CALLS]->(f:EnolaFact {kind: 'symbol'})\nRETURN f.name AS name, f.repo_file AS file, count(DISTINCT c) AS callers\nORDER BY callers DESC LIMIT 25" });
  input.setAttribute("aria-label", "Cypher query");
  const out = h("div");
  const go = async () => {
    try {
      const r = await db.run(input.value);
      const shown = r.rows.slice(0, 200);
      const cell = (v) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
      const hit = new Map();
      for (const row of r.rows) for (const c of r.columns) for (const x of g.named.get(row[c]) ?? []) hit.set(x.split("\n")[1], 1);
      map.light(hit);
      legend(hit.size ? [["h1", "in the result"]] : []);
      finding(hit.size ? `${plural(hit.size, "file")} in the result.` : "");
      out.replaceChildren(h("p", { className: "note", textContent: `${plural(r.rows.length, "row")} in ${r.ms.toFixed(1)} ms${r.rows.length > 200 ? ", first 200 shown" : ""}` }),
        h("div", { className: "scroll" }, h("table", {}, h("tr", {}, ...r.columns.map((c) => h("th", { textContent: c }))), ...shown.map((row) => h("tr", {}, ...r.columns.map((c) => h("td", { textContent: cell(row[c]) })))))));
    } catch (e) {
      out.replaceChildren(h("p", { className: "err", textContent: e.message }));
    }
  };
  panel.replaceChildren(h("h2", { textContent: "Query the graph yourself" }), h("p", { textContent: "Files named in the result light up on the map. The graph is read-only." }), input, h("div", { className: "seg" }, h("button", { type: "button", className: "go", textContent: "Run query", onclick: go })), out);
  await go();
}

function start(id) {
  const meta = GRAPHS.find((x) => x.id === id) ?? GRAPHS[0];
  $("graph").value = meta.id;
  return load({ url: new URL(`graphs/${meta.id}.rl.gz`, document.baseURI).href }, meta);
}
async function openFile(file) {
  if (file) load({ bytes: new Uint8Array(await file.arrayBuffer()) }, { title: file.name });
}
$("graph").onchange = (e) => start(e.target.value);
$("file").onchange = (e) => openFile(e.target.files[0]);
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => (e.preventDefault(), openFile(e.dataTransfer.files[0])));
const [id, l] = location.hash.slice(1).split("/");
if (LENSES[l]) lens = l;
start(id);
