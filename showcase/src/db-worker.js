// Relate runs here, off the page thread. One read-only graph is open at a time.
import init, { RelateDb } from "@relate/relate-wasm";
import wasmUrl from "@relate/relate-wasm/relate_bg.wasm?url";

const ready = init({ module_or_path: wasmUrl });
let db;

async function unpack(bytes) {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const handlers = {
  async open({ url, bytes }) {
    await ready;
    if (url) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
      bytes = new Uint8Array(await res.arrayBuffer());
    }
    const raw = await unpack(bytes);
    const t = performance.now();
    const next = RelateDb.openBundle(raw);
    db?.free();
    db = next;
    return { ms: performance.now() - t, size: raw.length };
  },
  query({ q, params }) {
    const t = performance.now();
    const r = JSON.parse(db.execute(q, params ? JSON.stringify(params) : null));
    if (r.error) throw new Error(r.error);
    return { columns: r.columns, rows: r.rows, ms: performance.now() - t };
  },
};

// One request at a time, in order: a query must not run while a graph is opening.
let tail = Promise.resolve();
onmessage = ({ data: { id, op, args } }) => {
  tail = tail.then(async () => {
    try {
      postMessage({ id, ok: await handlers[op](args) });
    } catch (e) {
      postMessage({ id, error: String(e?.message ?? e) });
    }
  });
};
