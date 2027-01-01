const worker = new Worker(new URL("./db-worker.js", import.meta.url), { type: "module" });
const waiting = new Map();
let next = 0;
worker.onmessage = ({ data }) => {
  const { resolve, reject } = waiting.get(data.id);
  waiting.delete(data.id);
  data.error ? reject(new Error(data.error)) : resolve(data.ok);
};
worker.onerror = (e) => {
  for (const { reject } of waiting.values()) reject(new Error(e.message || "The database worker stopped."));
  waiting.clear();
};
const send = (op, args) =>
  new Promise((resolve, reject) => {
    waiting.set(++next, { resolve, reject });
    worker.postMessage({ id: next, op, args });
  });

export const open = (source) => send("open", source);
export const run = (q, params) => send("query", { q, params });
export const rows = async (q, params) => (await run(q, params)).rows;
