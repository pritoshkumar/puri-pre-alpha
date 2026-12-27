// A long outline is a row of houses. Outlines drawn by machine often hold several houses that stand wall to wall, and hardly
// anybody builds fifty metres of street front in one go. Such an outline is divided into plots of some five to thirteen
// metres of front, deep ones also into a house in front and others behind it, and every plot is described on its own (see
// profile.js). The mapped outline itself stays exactly as it is, and so does the greatest height.
//
// Where a use or a name is mapped that fills a whole building, it is one institution: its parts keep one style, one height
// and one colour and differ in their windows, balconies and ground floors only. Where the walls between the plots stand is
// modelled in either case.

import { minAreaRect, pointInRing, signedArea } from '../shared/polygon.js';
import { Rng } from '../shared/rng.js';
import { wallFrame } from './pen.js';
import { crossesItself, nearest } from './plan.js';

/** Fronts longer than this (metres) are no single house. */
const LONG = { sahi_house: 15, rcc_house: 19, shop_house: 19, lodge: 26, hotel: 27 };
const LONGEST = 30;
/** Front of a plot, on average. */
const WIDE = { sahi_house: 6.3, rcc_house: 8.6, shop_house: 8, lodge: 9.4, hotel: 9.4 };
/** Rooms farther than this from the street belong to another house. */
const DEEP = 27;
/** Smallest plot: square metres, and metres across. */
const LEAST = { area: 22, across: 3.2 };
/** Walls between plots end at a corner of the outline when there is one this near. */
const CORNER = 0.4;
const INSTITUTIONS = new Set(['hotel', 'civic', 'school', 'hospital', 'religious', 'transport']);

/**
 * @typedef {object} Node  a corner of a plot and the edge that begins there
 * @property {number} x @property {number} z  in the world
 * @property {number} u @property {number} v  along the street front and out of it
 * @property {number} e      edge of the mapped outline on which it lies, -1 for the wall between two plots
 * @property {number} from @property {number} to  its stretch of that edge, metres from the first corner
 */

/** Without corners that lie on top of each other. */
const tidy = (nodes) => nodes.filter((a, i) => {
  const b = nodes[(i + 1) % nodes.length];
  return Math.hypot(b.x - a.x, b.z - a.z) > 0.02;
});

/**
 * An outline divided along the line where `axis` has the value `at`.
 * @param {Node[]} nodes @param {'u' | 'v'} axis
 * @returns {Node[][] | null} null when the line does not cross it
 */
export function cut(nodes, axis, at) {
  const over = (q) => q[axis] >= at;
  /** @type {any[]} */
  const ring = [];
  const crossings = [];
  nodes.forEach((a, i) => {
    const b = nodes[(i + 1) % nodes.length];
    ring.push({ ...a });
    if (over(a) === over(b)) return;
    const long = Math.hypot(b.x - a.x, b.z - a.z);
    let t = (at - a[axis]) / (b[axis] - a[axis]);
    if (t * long < CORNER) t = 0;
    else if ((1 - t) * long < CORNER) t = 1;
    const from = a.from + (a.to - a.from) * t;
    ring[ring.length - 1].to = from;
    crossings.push(ring.length);
    ring.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t, e: a.e, from, to: a.to, crossing: true });
  });
  if (crossings.length < 2) return null;
  // Along the line, every other stretch between two crossings lies inside.
  const along = axis === 'u' ? 'v' : 'u';
  const order = crossings.sort((i, j) => ring[i][along] - ring[j][along]);
  const partner = new Map();
  for (let k = 0; k + 1 < order.length; k += 2) partner.set(order[k], order[k + 1]).set(order[k + 1], order[k]);
  const out = [];
  const used = new Set();
  for (let start = 0; start < ring.length; start++) {
    if (ring[start].crossing || used.has(start)) continue;
    const plot = [];
    let i = start;
    do {
      const { crossing, ...q } = ring[i];
      if (crossing) {
        // Leave the outline here, go across, and carry on where the line meets it again.
        plot.push({ ...q, e: -1, from: 0, to: 0 });
        i = partner.get(i);
        const { crossing: _, ...r } = ring[i];
        plot.push(r);
      } else {
        used.add(i);
        plot.push(q);
      }
      i = (i + 1) % ring.length;
    } while (i !== start && plot.length < 4 * ring.length);
    out.push(tidy(plot));
  }
  return out;
}

const span = (list, key) => list.reduce(([lo, hi], q) => [Math.min(lo, q[key]), Math.max(hi, q[key])], [Infinity, -Infinity]);
const points = (nodes) => nodes.map((q) => [q.x, q.z]);

/** Does a wall between plots meet another wall at less than some twelve degrees? Nobody builds into such a wedge. */
const pointed = (nodes) => nodes.some((b, i) => {
  const a = nodes[(i + nodes.length - 1) % nodes.length];
  const c = nodes[(i + 1) % nodes.length];
  if (a.e >= 0 && b.e >= 0) return false;
  const [ux, uz, vx, vz] = [b.x - a.x, b.z - a.z, c.x - b.x, c.z - b.z];
  const long = Math.hypot(ux, uz) * Math.hypot(vx, vz);
  return ux * vx + uz * vz < 0 && Math.abs(ux * vz - uz * vx) < 0.21 * long;
});

function roomy(nodes) {
  if (nodes.length < 3 || pointed(nodes)) return false;
  const ring = points(nodes);
  return signedArea(ring) > LEAST.area && 2 * minAreaRect(ring).halfShort > LEAST.across && !crossesItself(ring);
}

/** Metres from the stretch a-b to the next wall of the same outline in front of it. */
function ahead(ring, a, b) {
  const f = wallFrame(a, b);
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const at = ([x, z]) => [(x - f.ox) * f.ux + (z - f.oz) * f.uz, (x - f.ox) * f.nx + (z - f.oz) * f.nz];
  let best = Infinity;
  ring.forEach((p, i) => {
    const [[px, pz], [qx, qz]] = [at(p), at(ring[(i + 1) % ring.length])];
    if (pz > 0.05 || qz > 0.05) best = Math.min(best, nearest(px, pz, qx, qz, 0.1, L - 0.1, 1));
  });
  return best;
}

/**
 * The plots of a long outline, each as a building of its own, or null for an ordinary one.
 * @param {any} building `source` of the plan: docs/ARCHITECTURE.md section 5, without spikes @param {import('./plan.js').Plan} plan
 * @param {any} p description of the whole, see profile.js
 * @returns {any[] | null} buildings with `part`: `n` of `of`; `kin`: description of the institution they belong to; `most`:
 *   storeys of the whole; `tall`: this one has them all; `gate`: the main entrance of an institution
 */
export function plotsOf(building, plan, p) {
  const { main, style } = p;
  const [outer, ...yards] = building.rings;
  if (!main || !plan.sound || style === 'shed' || style === 'shrine' || signedArea(outer) <= 0) return null;
  const { f } = main;
  const at = ([x, z]) => ({ x, z, u: (x - f.ox) * f.ux + (z - f.oz) * f.uz, v: (x - f.ox) * f.nx + (z - f.oz) * f.nz });
  const nodes = outer.map((a, e) => {
    const b = outer[(e + 1) % outer.length];
    return { ...at(a), e, from: 0, to: Math.hypot(b[0] - a[0], b[1] - a[1]) };
  });
  const [[u0, u1], [v0, v1]] = [span(nodes, 'u'), span(nodes, 'v')];
  const kin = Boolean(building.name) || INSTITUTIONS.has(building.use);
  const long = kin ? LONGEST : (LONG[style] ?? LONGEST);
  if (u1 - u0 <= long && v1 - v0 <= DEEP) return null;

  const rng = new Rng(p.seed, 'row');
  const holes = yards.map((h) => h.map(at));
  /** A wall between plots as close to `where` as the outline allows, best where the outline has a corner anyway. */
  const divide = (list, axis, where, slack) => {
    const corners = nodes.map((q) => q[axis]).filter((c) => Math.abs(c - where) < slack).sort((a, b) => Math.abs(a - where) - Math.abs(b - where));
    for (const c of [...corners, where, where - slack / 2, where + slack / 2, where - slack, where + slack]) {
      if (holes.some((h) => {
        const [lo, hi] = span(h, axis);
        return lo < c + 0.6 && hi > c - 0.6 && list.some((q) => pointInRing(h[0].x, h[0].z, points(q)));
      })) continue;
      const pieces = list.map((q) => cut(q, axis, c) ?? [q]);
      if (pieces.some((q) => q.length > 1) && pieces.every((q) => q.length === 1 || q.every(roomy))) return pieces.flat();
    }
    return null;
  };

  let plots = [nodes];
  if (u1 - u0 > long) {
    let n = Math.max(2, Math.round((u1 - u0) / (WIDE[style] ?? 9)));
    // An institution has a middle and two wings that match.
    if (kin && n % 2 === 0) n++;
    const shares = Array.from({ length: n }, () => rng.range(0.66, 1.34));
    if (kin) for (let i = 0; i < n; i++) shares[i] = shares[Math.min(i, n - 1 - i)];
    const all = shares.reduce((a, b) => a + b, 0);
    let u = u0;
    for (const share of shares.slice(0, -1)) {
      u += ((u1 - u0) * share) / all;
      plots = divide(plots, 'u', u, 1.5) ?? plots;
    }
  }
  const done = [];
  while (plots.length > 0) {
    const plot = plots.shift();
    const [lo, hi] = span(plot, 'v');
    const back = hi - lo > DEEP && done.length + plots.length < 200 ? divide([plot], 'v', hi - (hi - lo < 40 ? (hi - lo) * rng.range(0.42, 0.56) : rng.range(13, 19)), 2) : null;
    if (back) plots.push(...back);
    else done.push(plot);
  }
  if (done.length < 2) return null;

  const mean = (list, key) => list.reduce((sum, q) => sum + q[key], 0) / list.length;
  done.sort((a, b) => mean(a, 'u') - mean(b, 'u') || mean(b, 'v') - mean(a, 'v'));
  const fronts = done.map((q, i) => ({ i, area: signedArea(points(q)), off: Math.abs(mean(q, 'u') - main.L / 2), street: q.some((a) => a.e >= 0 && onFront(a, main)) }));
  const first = fronts.some((q) => q.street) ? fronts.filter((q) => q.street) : fronts;
  const tall = first.reduce((a, b) => (b.area > a.area ? b : a)).i;
  const gate = first.reduce((a, b) => (b.off < a.off ? b : a)).i;
  return done.map((q, n) => ({ ...plotAsBuilding(building, q, yards), part: { n, of: done.length, kin: kin ? p : null, most: p.levels, tall: n === tall, gate: n === gate } }));
}

/** Does the edge that begins at a corner lie on the main street front? */
const onFront = (a, main) => Math.abs(a.v) < 0.4 && a.u > 0.5 && a.u < main.L + 0.5;

function plotAsBuilding(building, nodes, yards) {
  const ring = points(nodes);
  const [outer] = building.rings;
  const open = building.edgeOpen ?? [];
  const own = ring.map((a, k) => (nodes[k].e < 0 ? 0 : ahead(outer, a, ring[(k + 1) % ring.length])));
  const edgeClear = nodes.map((a, k) => {
    if (a.e < 0) return 0;
    let clear = building.edgeClear?.[a.e] ?? 10;
    // The mapped distance is the least along the whole edge; this stretch of it may have more room.
    for (const [e, from, to, free] of open) if (e === a.e && from < a.from + 0.3 && to > a.to - 0.3) clear = Math.max(clear, free);
    return Math.min(clear, own[k]);
  });
  const edgeOpen = nodes.flatMap((a, k) => open.flatMap(([e, from, to, free]) => {
    const [lo, hi] = [Math.max(from, a.from) - a.from, Math.min(to, a.to) - a.from];
    const clear = Math.min(free, own[k]);
    return e === a.e && hi - lo >= 2 && clear > Math.max(2.4, edgeClear[k]) ? [[k, lo, hi, clear]] : [];
  }));
  const fronts = (building.fronts ?? []).flatMap((q) => nodes.flatMap((a, k) => (a.e === q.edge && a.to - a.from > 1 ? [{ ...q, edge: k }] : [])));
  return { ...building, name: null, rings: [ring, ...yards.filter((h) => pointInRing(h[0][0], h[0][1], ring))], edgeClear, edgeOpen, fronts };
}
