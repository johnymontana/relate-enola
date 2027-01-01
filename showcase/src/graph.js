// Plain graph algorithms, kept apart from the page so they can be tested.

/** Strongly connected components with more than one member, largest first (Tarjan, iterative). */
export function cycles(edges) {
  const out = new Map();
  for (const [a, b] of edges) {
    if (!out.has(a)) out.set(a, []);
    if (!out.has(b)) out.set(b, []);
    out.get(a).push(b);
  }
  const index = new Map(), low = new Map(), on = new Set(), stack = [], found = [];
  for (const root of out.keys()) {
    if (index.has(root)) continue;
    const work = [[root, 0]];
    while (work.length) {
      const top = work.at(-1);
      const [v, i] = top;
      if (i === 0) {
        index.set(v, index.size);
        low.set(v, index.get(v));
        stack.push(v);
        on.add(v);
      }
      const next = out.get(v)[i];
      if (next !== undefined) {
        top[1]++;
        if (!index.has(next)) work.push([next, 0]);
        else if (on.has(next)) low.set(v, Math.min(low.get(v), index.get(next)));
        continue;
      }
      work.pop();
      if (work.length) low.set(work.at(-1)[0], Math.min(low.get(work.at(-1)[0]), low.get(v)));
      if (low.get(v) === index.get(v)) {
        const group = [];
        let w;
        do {
          w = stack.pop();
          on.delete(w);
          group.push(w);
        } while (w !== v);
        if (group.length > 1) found.push(group.sort());
      }
    }
  }
  return found.sort((a, b) => b.length - a.length || (a[0] < b[0] ? -1 : 1));
}

/** Breadth-first hops from `start`. `step(frontier)` returns edges; `far` picks the new end. */
export async function hops(start, max, step, far) {
  const depth = new Map(start.map((id) => [id, 0]));
  const edges = [];
  let frontier = start;
  for (let d = 1; d <= max && frontier.length; d++) {
    const next = [];
    for (const e of await step(frontier)) {
      const id = e[far];
      if (!depth.has(id)) {
        depth.set(id, d);
        next.push(id);
        edges.push({ ...e, hop: d });
      }
    }
    frontier = next;
  }
  return { depth, edges };
}

/** The part of a symbol's name after its module path. */
export const shortName = (name) => {
  const tail = name.slice(name.lastIndexOf("/") + 1);
  const dot = tail.indexOf(".");
  return dot < 0 ? tail : tail.slice(dot + 1);
};
