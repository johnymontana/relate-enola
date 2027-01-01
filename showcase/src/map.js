import { hierarchy, treemap } from "d3-hierarchy";
import { select } from "d3-selection";
import { zoom, zoomIdentity } from "d3-zoom";

const NS = "http://www.w3.org/2000/svg";
const svg = document.getElementById("map");
const tip = document.getElementById("tip");
const el = (tag, attrs) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
};
let layer, arcs, cells = new Map(), files = new Map(), lit = new Map(), onPick = () => {};

const zoomer = zoom().scaleExtent([1, 14]).on("zoom", (e) => layer?.setAttribute("transform", e.transform));
select(svg).call(zoomer);
export const resetZoom = () => select(svg).call(zoomer.transform, zoomIdentity);
document.getElementById("reset").onclick = resetZoom;
export const pick = (fn) => (onPick = fn);

function tree(files) {
  const root = { name: "", kids: new Map() };
  for (const [path, n] of files) {
    let at = root;
    const parts = path.split("/");
    parts.forEach((p, i) => {
      if (!at.kids.has(p)) at.kids.set(p, { name: p, kids: new Map() });
      at = at.kids.get(p);
      if (i === parts.length - 1) Object.assign(at, { path, n });
    });
  }
  return root;
}

/** Draw every file; `counts` maps a path to its number of symbols. */
export function draw(counts) {
  files = counts;
  const { width, height } = svg.getBoundingClientRect();
  if (!width || !height) return;
  const root = hierarchy(tree(files), (d) => (d.path ? null : [...d.kids.values()]))
    .sum((d) => (d.path ? Math.sqrt(d.n) + 0.6 : 0))
    .sort((a, b) => b.value - a.value);
  treemap().size([width, height]).paddingOuter((d) => (d.depth < 3 ? 3 : 1)).paddingTop((d) => (d.depth && d.depth < 3 ? 19 : 2)).paddingInner(2)(root);
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.replaceChildren();
  cells = new Map();
  layer = el("g", {});
  const blocks = el("g", {});
  arcs = el("g", {});
  const names = el("g", {});
  for (const leaf of root.leaves()) {
    if (!leaf.data.path) continue;
    const r = el("rect", { class: "f", x: leaf.x0, y: leaf.y0, width: Math.max(0.5, leaf.x1 - leaf.x0), height: Math.max(0.5, leaf.y1 - leaf.y0), rx: 2 });
    r.dataset.path = leaf.data.path;
    cells.set(leaf.data.path, { r, x: (leaf.x0 + leaf.x1) / 2, y: (leaf.y0 + leaf.y1) / 2 });
    blocks.append(r);
  }
  for (const d of root.descendants()) {
    const w = d.x1 - d.x0;
    if (!d.depth || d.depth > 2 || !d.children || d.data.name.length * 7.5 + 8 > w || d.y1 - d.y0 < 24) continue;
    const t = el("text", { x: d.x0 + 4, y: d.y0 + 14 });
    t.textContent = d.data.name;
    names.append(t);
  }
  layer.append(blocks, arcs, names);
  svg.append(layer);
  resetZoom();
  light(lit, lastArcs);
}

let lastArcs = [];
/** Light files by distance (0 to 4) and draw arcs between them. */
export function light(depths = new Map(), pairs = []) {
  lit = depths;
  lastArcs = pairs;
  svg.classList.toggle("lit", depths.size > 0);
  for (const [path, { r }] of cells) {
    const d = depths.get(path);
    r.setAttribute("class", d === undefined ? "f" : `f d${Math.min(d, 4)}`);
    r.style.transitionDelay = d === undefined ? "0s" : `${d * 0.16}s`;
  }
  arcs?.replaceChildren();
  const seen = new Set();
  for (const [a, b] of pairs) {
    const p = cells.get(a), q = cells.get(b), key = `${a}\n${b}`;
    if (!p || !q || a === b || seen.has(key) || seen.size > 350) continue;
    seen.add(key);
    const bend = 0.16, mx = (p.x + q.x) / 2 - (q.y - p.y) * bend, my = (p.y + q.y) / 2 + (q.x - p.x) * bend;
    arcs.append(el("path", { d: `M${p.x},${p.y}Q${mx},${my} ${q.x},${q.y}` }));
  }
}

svg.addEventListener("pointermove", (e) => {
  const path = e.target.dataset?.path;
  tip.hidden = !path;
  if (!path) return;
  const d = lit.get(path), box = svg.getBoundingClientRect();
  const n = files.get(path);
  tip.textContent = `${path}: ${n} symbol${n === 1 ? "" : "s"}${d ? `, ${d} hop${d === 1 ? "" : "s"} away` : ""}`;
  tip.style.left = `${Math.max(0, Math.min(e.clientX - box.left + 14, box.width - tip.offsetWidth - 6))}px`;
  tip.style.top = `${Math.max(0, Math.min(e.clientY - box.top + 14, box.height - tip.offsetHeight - 6))}px`;
});
svg.addEventListener("pointerleave", () => (tip.hidden = true));
svg.addEventListener("click", (e) => e.target.dataset?.path && onPick(e.target.dataset.path));
let timer;
new ResizeObserver(() => {
  clearTimeout(timer);
  timer = setTimeout(() => files.size && draw(files), 120);
}).observe(svg);
