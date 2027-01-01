import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import zlib from "node:zlib";
import init, { RelateDb } from "@relate/relate-wasm";
import { cycles, hops, shortName } from "../src/graph.js";
import * as Q from "../src/queries.js";

test("cycles finds every component and nothing else", () => {
  assert.deepEqual(cycles([["a", "b"], ["b", "c"], ["c", "a"], ["c", "d"], ["d", "e"], ["f", "g"], ["g", "f"], ["h", "h"]]), [["a", "b", "c"], ["f", "g"]]);
  assert.deepEqual(cycles([["a", "b"], ["a", "c"], ["b", "d"], ["c", "d"]]), []);
});

test("hops keeps the shortest distance", async () => {
  const E = [["b", "a"], ["c", "b"], ["c", "a"], ["d", "c"], ["a", "d"]].map(([src, dst]) => ({ src, dst }));
  const { depth } = await hops(["a"], 5, async (f) => E.filter((e) => f.includes(e.dst)), "src");
  assert.deepEqual([...depth], [["a", 0], ["b", 1], ["c", 1], ["d", 2]]);
});

test("shortName drops the module path", () => {
  assert.equal(shortName("github.com/caddyserver/caddy/v2/modules/caddyhttp.App.Provision"), "App.Provision");
  assert.equal(shortName("src/game.clamp"), "clamp");
});

await init({ module_or_path: fs.readFileSync(new URL("../node_modules/@relate/relate-wasm/relate_bg.wasm", import.meta.url)) });
const dir = new URL("../public/graphs/", import.meta.url);
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".rl.gz"))) {
  test(`${file}: opens in the browser build and answers every query`, () => {
    const db = RelateDb.openBundle(new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL(file, dir)))));
    const run = (q, p) => {
      const r = JSON.parse(db.execute(q, p ? JSON.stringify(p) : null));
      assert.equal(r.error, null, q);
      return r.rows;
    };
    assert.equal(run(Q.SNAPSHOT).length, 1);
    assert.ok(run(Q.SYMBOLS).length > 100);
    const ids = run(Q.BUSIEST).slice(0, 20).map((r) => r.id);
    assert.ok(run(Q.CALLERS, { frontier: ids }).length > 0);
    for (const q of [Q.CALLEES]) run(q, { frontier: ids });
    for (const q of [Q.ROUTES_OF, Q.TESTS_OF, Q.OUTSIDE, Q.CLIENT_CALLERS]) run(q, { ids });
    for (const q of [Q.ROUTES, Q.PACKAGES, Q.FILE_IMPORTS]) run(q);
    db.free();
  });
}

test("the golf game has the three import cycles the TypeScript compiler finds", () => {
  const db = RelateDb.openBundle(new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL("yellowstone-golf.rl.gz", dir)))));
  const rows = JSON.parse(db.execute(Q.FILE_IMPORTS, null)).rows;
  const found = cycles(rows.filter((r) => r.importer.startsWith("src/")).map((r) => [r.importer, r.imported]));
  assert.deepEqual(found.map((c) => c.length), [5, 2, 2]);
});
