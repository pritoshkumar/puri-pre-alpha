// Tarmac. From eye height an old road is one even, warm grey, hardly darker where the wheels run, and dusty only along its
// edges, on a side street also between the tracks. The rest is small: here and there a patch (mending.js) or a long, thin crack,
// litter, and an edge that crumbles into the soil beside it. OSM knows the centre line, the class and perhaps the material; all
// the rest is MODELLED.
//
// Everything is placed in the frame of the street, s along the whole OSM way and t across it, so tiles agree about it.

import { meander, strip, thing, THINGS, trace } from './cards.js';
import { TONGUE } from './dressing.js';
import { shape } from './edges.js';
import { linesOf, markedStrip, paintZone, zonesOf } from './markings.js';
import { edgesOf, mended, placeOf } from './mending.js';
import { Outline } from './outline.js';
import { drift, hash, soilTone, TAG } from './partition.js';
import { grey } from './pavings.js';
import { insideLoop, split } from './regions.js';
import { extent, slices, uvAlong } from './streets.js';
import { bits, drifts, gutter, litter, oil } from './strew.js';

const CAMBER = 0.022;
const WIDE = 4.4; // m: from this half width on vehicles stand beside the lanes
const WHEEL = 0.74; // m from the middle of a lane to its wheel tracks
const BLOCK = 12; // m: lengths in which something may have happened to a road
const EVEN = 20; // m between the places along a road at which its tone is worked out
const STRETCH = 8; // notches of the edge of Grand Road that are alike

const has = (region) => region.length > 0;

/**
 * How a road is used across its width. Nobody drives along its edges: vehicles stand there, people walk and dust lies. On a
 * divided road only the outer side is such an edge, and none is where another street opens into the road.
 * @typedef {object} Plan
 * @property {number} edge      width of an edge
 * @property {number[]} borders t of the borders between the lanes, and of the outermost ones
 * @property {Nodes} worn       nodes of brightness and dust, see Finish in sheets.js
 * @property {Nodes} far        the same seen from far away
 * @property {[number, number]} mean brightness and dust of the whole road, for the coarsest level
 * @typedef {{edged: number[], open: number[]}} Nodes `open`: without edges
 */

/** Dust from the edge inwards: [metres, dustiness]. How it thins out from place to place is up to the shader. */
const RIM = [[0, 1.3], [0.6, 1.05], [1.4, 0.5], [2.3, 0]];

/** @returns {Plan} */
function planOf(street) {
  if (street.plan) return street.plan;
  const { half: h, inner } = street;
  const edge = h >= WIDE ? 2.4 : h >= 2.7 ? 0.9 : 0.45;
  const from = -h + (inner === -1 ? 0.7 : edge);
  const to = h - (inner === 1 ? 0.7 : edge);
  const lanes = h < 1.9 ? 0 : Math.max(1, Math.round((to - from) / 3.2));
  const width = (to - from) / Math.max(1, lanes);
  const borders = Array.from({ length: Math.max(1, lanes) + 1 }, (_, i) => from + width * i);
  const wheel = Math.min(WHEEL, width * 0.28);
  // The middle of a lane, where the wheels run, is a little darker than the borders of the lanes. On a small street the tracks
  // are free of dust, on a lane the way in its middle.
  let used = [[0, 1, 0.2]];
  if (h >= 2.7) used = borders.slice(0, -1).flatMap((t, i) => [...(i > 0 ? [[t, 1, 0]] : []), [t + width / 2, 0.955, 0]]);
  else if (lanes > 0) used = [[-wheel, 0.965, 0.1], [0, 1, 0.5], [wheel, 0.965, 0.1]];
  const wide = h >= WIDE ? 1 : h >= 2.7 ? 0.75 : Math.min(0.6, (h - (lanes > 0 ? wheel : 0) - 0.15) / 2.3); // of a small road the rim is narrower
  const across = (inside, sides) => {
    const covered = (t) => Math.max(0, ...sides.map((side) => dustAt((h - t * side) / wide)));
    const list = inside.map(([t, k, d]) => [t, k, Math.max(d, covered(t))]);
    for (const side of [-1, 1]) {
      // Where the other half of a divided road lies wheels run as well: no dust, or the line between the two halves shows from far away.
      if (!sides.includes(side)) list.push(side === inner ? [h * side, 0.98, 0.04] : [h * side, 1, h >= 2.7 ? 0.3 : 0.7]);
      else for (const [d, much] of RIM) {
        const t = side * (h - d * wide);
        if (d === 0 || !list.some(([other]) => Math.abs(other - t) < 0.3)) list.push([t, 1, much]);
      }
    }
    return list.sort((a, b) => a[0] - b[0]);
  };
  const edges = [-1, 1].filter((side) => side !== inner);
  const worn = across(used, edges);
  const far = across([[(from + to) / 2, 0.98, h >= 2.7 ? 0 : 0.3]], edges);
  return (street.plan = {
    edge, borders,
    worn: { edged: worn.flat(), open: across(used, []).flat() },
    far: { edged: far.flat(), open: [0, 0.98, 0.3] },
    mean: meanOf(worn),
  });
}

/** Dustiness at a distance from an edge. */
function dustAt(distance) {
  const i = RIM.findIndex(([d]) => d >= distance);
  if (i < 0) return 0;
  if (i === 0) return RIM[0][1];
  const [[a, p], [b, q]] = [RIM[i - 1], RIM[i]];
  return p + ((q - p) * (distance - a)) / (b - a);
}

/** One brightness and one dustiness that look like all of them from afar. Dust closes quickly from a certain amount on. */
function meanOf(list) {
  let [k, dust, width] = [0, 0, 0];
  for (let i = 1; i < list.length; i++) {
    const [[a, ka, da], [b, kb, db]] = [list[i - 1], list[i]];
    k += ((ka + kb) / 2) * (b - a);
    dust += ((da + db) / 2) ** 2.6 * (b - a);
    width += b - a;
  }
  return [k / width, (dust / width) ** (1 / 2.6)];
}

/** Seen from far away a road has one tone and one amount of dust. */
export function roadFromAfar(street) {
  const [k, dust] = planOf(street).mean;
  return { ...toneOf(street), across: [0, 0, 0], nodes: [0, k * 0.975, dust] };
}

const toneOf = (street) => grey(0.965 + 0.035 * street.trait(1), 0.015 * street.trait(2));

const FADE = 2.5; // m over which an edge ends at the mouth of another street

/** 0..1: how far a place on one side of a street belongs to the mouth of another one. */
function openAt({ mouths }, s, side) {
  let w = 0;
  for (const m of mouths) if (m.side === side) w = Math.max(w, Math.min(1, ((m.far - s) * m.way) / FADE));
  return w;
}

/**
 * @param {object} road  {sheets, street, lift, lod, fronts, later}
 * @param {import('./streets.js').Leg} leg
 * @param {number[][]} region the carriageway inside its width
 */
export function asphalt(road, leg, region) {
  const { sheets, lift, street, lod } = road;
  const plan = planOf(street);
  const { half: h, major, mouths } = street;
  const weight = mouths.length ? (x, z, t) => openAt(street, leg.s[0] * x + leg.s[1] * z + leg.s[2], t < 0 ? -1 : 1) : null;
  const { edged, open: bare } = lod > 0 ? plan.far : plan.worn;
  const old = { ...toneOf(street), nodes: edged, instead: weight ? { nodes: bare, weight } : null, across: leg.t, camber: CAMBER, field: lod === 0 ? roadTone : null };
  const uv = uvAlong(leg);

  /** Draw a piece of the road, `k` times as bright as usual. */
  const fill = (part, k = 1) => {
    const look = k === 1 ? old : { ...old, r: old.r * k, g: old.g * k, b: old.b * k };
    if (lod > 0) {
      sheets.region('asphalt', part, lift, uv, look);
      return;
    }
    const [lo, hi] = extent(part, leg.s);
    const cuts = [];
    for (let i = Math.floor(lo / EVEN) + 1; i * EVEN < hi; i++) cuts.push(i * EVEN);
    for (const piece of slices(part, leg.s, cuts)) if (has(piece)) sheets.region('asphalt', piece, lift, uv, look);
  };

  // What is cut out for good comes first: the crumbled edge and crossings. Then strips along the road.
  let open = [region];
  for (const side of [-1, 1]) if (side !== street.inner) open = open.flatMap((part) => crumble(road, leg, part, side, fill));
  for (const zone of zonesOf(street)) {
    open = open.flatMap((part) => {
      const [before, at, after] = slices(part, leg.s, [zone.s0, zone.s1]);
      if (has(at)) paintZone(road, leg, at, zone, old);
      return [before, after].filter(has);
    });
  }
  const { nodes } = old;
  const lines = linesOf(street);
  const cuts = lines.flatMap((q) => [[q.t - q.w, null], [q.t + q.w, q]]);
  for (let i = 3; i + 3 < nodes.length; i += 3) if (!lines.some((q) => Math.abs(q.t - nodes[i]) < 0.12)) cuts.push([nodes[i], null]);
  cuts.sort((a, b) => a[0] - b[0]);
  const at = cuts.map((c) => c[0]);
  const stops = mouths.flatMap(({ far, way }) => [far, far - way * FADE]).sort((a, b) => a - b);
  for (const part of open.flatMap((whole) => slices(whole, leg.s, stops).filter(has))) {
    slices(part, leg.t, at).forEach((lane, i) => {
      if (!has(lane)) return;
      const marked = i < cuts.length ? cuts[i][1] : null;
      if (marked) markedStrip(road, leg, lane, marked, old);
      else if (lod > 0) fill(lane);
      else mended(road, leg, lane, fill);
    });
  }
  if (lod > 0) return;
  const draw = tracer(road, leg, within(region));
  edgesOf(street, leg, region, draw);
  cracks(road, leg, region, draw);
  crazing(road, leg, region);
  bits(road, region, h >= WIDE ? 14 : 12, leg);
  litter(road, region, region.map((l) => new Outline(l, null)), h >= WIDE ? 90 : 60, 'street', leg); // most of it along the kerbs
  drifts(road, region, leg, 110);
  if (h < 2.7) return;
  // Rickshaws, taxis and stalls stand where others stand, and drip.
  const [near, far] = [h - plan.edge - 0.2, h - 0.4];
  for (const side of [-1, 1]) {
    if (side === street.inner) continue;
    gutter(road, region, leg, h * side, -side, 1.8);
    oil(road, region, leg, side > 0 ? [near, far] : [-far, -near], 3.6, (x, z, t) => drift(x, z, 14, 246) > 0.45 && !(weight?.(x, z, t) > 0));
  }
}

/** Old tarmac is a little different from place to place, but only a little: less than 4 % as one sees it. */
function roadTone(x, z, out) {
  const k = 1.005 - 0.035 * drift(x, z, 27, 243);
  const w = 0.02 * drift(x, z, 44, 244);
  out[0] = k;
  out[1] = k * (1 - 0.4 * w);
  out[2] = k * (1 - w);
}

// --- joints, cracks ---------------------------------------------------------------------------------------------------------

const JOINT = 46; // m: at most one crack along the border of two lanes in each such length
const ACROSS = { major: 30, minor: 17 }; // m: at most one across the road

/** Long, thin cracks: along a joint between two lanes, sometimes sealed with bitumen, and across the road from one edge, forked. */
function cracks({ street }, leg, region, draw) {
  const { half: h, way, major, inner } = street;
  const { borders } = planOf(street);
  const [lo, hi] = extent(region, leg.s);
  for (let j = Math.floor(lo / JOINT); j * JOINT < hi; j++) {
    borders.slice(1, -1).forEach((t, b) => {
      const q = (salt) => hash(way * 16 + b, j, salt);
      if (q(270) > 0.3) return;
      const long = 10 + 30 * q(271);
      const s = (j + (1 - long / JOINT) * q(272)) * JOINT;
      const aside = () => t + 0.3 * (q(273) - 0.5);
      draw(q(274) < 0.3 ? 'seam' : 'crack', meander([s, aside()], [s + long, aside()], Math.round(long / 1.5), 0.08, q), q(275));
    });
  }
  // Both halves of a divided road were laid by themselves. Their joint has opened nearly everywhere, and some of it has been sealed.
  for (let j = Math.floor(lo / JOINT); inner && j * JOINT < hi; j++) {
    const q = (salt) => hash(way * 16 + 15, j, salt);
    const [from, to] = [(j + 0.05 * q(280)) * JOINT, (j + 1 - 0.05 * q(281)) * JOINT];
    const t = inner * (h - 0.05);
    draw(q(282) < 0.35 ? 'seam' : 'crack', meander([from, t], [to, t], Math.round(JOINT / 1.4), 0.018, q), q(283), 0.8);
  }
  const every = major ? ACROSS.major : ACROSS.minor;
  const edges = [-h + 0.05, ...borders, h - 0.05];
  for (let k = Math.floor(lo / every); k * every < hi; k++) {
    const q = (salt) => hash(way, k, salt);
    if (q(249) > 0.45) continue;
    // It starts at an edge and gets across half of the road or more.
    const at = (k + q(251)) * every;
    const row = q(252) < 0.5 ? edges : [...edges].reverse();
    const to = row[Math.ceil((0.5 + 0.5 * q(253)) * (row.length - 1))];
    const points = meander([at, row[0]], [at + 3 * (q(254) - 0.5), to], Math.max(3, Math.ceil(Math.abs(to - row[0]) / 1.1)), 0.24, q);
    draw('crack', points, q(255));
    for (let i = 1; i + 1 < points.length; i++) {
      if (q(300 + i) > 0.35) continue;
      const [s, t] = points[i];
      const long = 1.2 + 2.2 * q(310 + i);
      draw('crack', meander([s, t], [s + (q(320 + i) < 0.5 ? 1 : -1) * long, t + (q(330 + i) - 0.3) * long * Math.sign(to - row[0])], 3, 0.16, (salt) => q(salt + 20 + i)), q(340 + i));
    }
  }
}

/** Draws cracks and bands of bitumen given in the frame of the street, as far as they lie inside. */
function tracer({ sheets, lift, street }, leg, inside) {
  return (what, points, k, taper = 0.4) => {
    const look = { tone: 0.85, wide: what === 'seam' ? 0.8 + 0.5 * k : 0.7 + 0.35 * k, taper };
    let run = [];
    for (const [s, t] of points) {
      const p = placeOf(street, leg, s, t);
      if (inside(...p)) run.push(p);
      else {
        trace(sheets, lift, what, run, k, look);
        run = [];
      }
    }
    trace(sheets, lift, what, run, k, look);
  };
}

/** Where wheels have worked an old surface loose it breaks into a net of cracks. */
function crazing({ street, sheets, lift }, leg, region) {
  const { borders } = planOf(street);
  const inside = within(region);
  const [lo, hi] = extent(region, leg.s);
  for (let k = Math.floor(lo / BLOCK) - 1; k * BLOCK < hi; k++) {
    for (let lane = 0; lane + 1 < borders.length; lane++) {
      const q = (salt) => hash(street.way * 16 + lane, k, salt);
      if (q(330) > 0.05) continue;
      const [a, b] = [borders[lane], borders[lane + 1]];
      const track = (a + b) / 2 + (q(331) < 0.5 ? 1 : -1) * Math.min(WHEEL, (b - a) * 0.28);
      const from = (k + 0.8 * q(332)) * BLOCK;
      for (let i = 0; i < 1 + 5 * q(333); i++) {
        const [x, z] = placeOf(street, leg, from + i * 0.66 + 0.3 * q(340 + i), track + 0.4 * (q(350 + i) - 0.5));
        if (inside(x, z)) thing(sheets, lift, x, z, THINGS.craze[Math.floor(q(360 + i) * THINGS.craze.length)], Math.PI * 2 * q(370 + i), 3.4 + 1.8 * q(380 + i), 0.85);
      }
    }
  }
}

const within = (region) => (x, z) => region.reduce((odd, l) => (insideLoop(x, z, l) ? !odd : odd), false);

// --- the edge -----------------------------------------------------------------------------------------------------------------

/**
 * The edge of the tarmac on one side of a road: broken away where bare soil lies beside it, straight beside anything paved,
 * and everywhere under sand. On Grand Road soil takes turns with tarmac up to the kerb.
 * @param {(part: number[][]) => void} draw for the tarmac between the notches
 * @returns {number[][][]} what is left of the road
 */
function crumble(road, leg, region, side, draw) {
  const { street, sheets, lift, lod } = road;
  const { half: h, grand } = street;
  if (!street.tarmac || (lod > 0 && !grand)) return [region];
  const { edge } = planOf(street);
  const [main, band] = split(region, -side * leg.t[0], -side * leg.t[1], h - edge - side * leg.t[2]);
  if (!has(band)) return [region];
  const step = h >= WIDE ? 1.6 : 2.4;
  const [lo, hi] = extent(band, leg.s);
  const raised = grand ? null : raisedAlong(region, leg, side * h);
  const isRaised = (s) => raised?.some(([a, b]) => s > a - 0.5 && s < b + 0.5) ?? true;
  const [first, last] = [Math.floor(lo / step), Math.ceil(hi / step)];

  /** @type {Array<{a: number, b: number, wa: number, wb: number}>} notches in the edge, filled with soil */
  const cells = [];
  const width = (j) => {
    const s = j * step;
    if (!grand && isRaised(s)) return 0;
    const clear = Math.min(s - street.start - street.ends[0].reach, street.start + street.length - street.ends[1].reach - s); // no holes where others turn in
    const soil = grand ? Math.min(1, Math.min(j - Math.floor(j / STRETCH) * STRETCH, Math.ceil(j / STRETCH) * STRETCH - j) / 1.6) : road.fronts.softness(street, side, s);
    const gone = (edge - 0.1) * Math.min(1, clear / 3) * soil * (0.18 + 0.95 * shape(...placeOf(street, leg, s, h * side), 1.9));
    return gone < 0.07 ? 0 : Math.min(edge - 0.05, gone);
  };
  for (let j = first; j < last; j++) {
    const q = Math.floor(j / STRETCH);
    if (grand && hash(street.way * 2 + (side > 0 ? 1 : 0), q, 255) > 0.6) continue;
    if (grand && lod > 0) {
      // One piece for the whole stretch.
      const [a, b] = [q * STRETCH * step, (q + 1) * STRETCH * step];
      if (cells.at(-1)?.a !== a && !street.inJunction(a) && !street.inJunction(b)) cells.push({ a, b, wa: edge * 0.45, wb: edge * 0.45 });
      continue;
    }
    const [wa, wb] = [width(j), width(j + 1)];
    if (wa > 0 || wb > 0) cells.push({ a: j * step, b: (j + 1) * step, wa, wb });
  }
  const rest = [];
  if (cells.length === 0) rest.push(region);
  else {
    if (has(main)) rest.push(main);
    const cuts = [...new Set(cells.flatMap(({ a, b }) => [a, b]))].sort((a, b) => a - b);
    slices(band, leg.s, cuts).forEach((part, i) => {
      if (!has(part)) return;
      const cell = cells.find(({ a }) => a === cuts[i - 1]);
      if (!cell) {
        rest.push(part);
        return;
      }
      const { a, b, wa, wb } = cell;
      const slope = (-side * (wb - wa)) / (b - a);
      const l = Math.hypot(1, slope);
      const form = [0, 1, 2].map((k) => (leg.t[k] - slope * leg.s[k]) / l);
      form[2] += (slope * a - side * (h - wa)) / l;
      const [more, less] = split(part, ...form);
      const [off, on] = side > 0 ? [more, less] : [less, more];
      if (has(on)) draw(on);
      if (has(off)) sheets.region('earth', off, lift, uvAlong(leg), { ...grey(0.94, 0.02), field: soilTone });
    });
  }
  if (lod === 0) sandAlong(road, leg, side, { step, lo, hi, first, last, cells, isRaised });
  return rest;
}

/** Sand, or the crumbs of the road itself, along the edge of the tarmac. */
function sandAlong({ street, sheets, lift, fronts }, leg, side, { step, lo, hi, first, last, cells, isRaised }) {
  const { half: h, grand } = street;
  let points = [];
  let what = 'sand';
  const flush = () => {
    // Its displacement has to lie on the left of the way it runs.
    if (points.length > 1) strip(sheets, lift, what, side > 0 ? points : points.reverse());
    points = [];
  };
  for (let j = first; j < last; j++) {
    const [a, b] = [Math.max(lo, j * step), Math.min(hi, (j + 1) * step)];
    const cell = cells.find((c) => (a + b) / 2 > c.a && (a + b) / 2 < c.b);
    if (b - a < 0.05 || (!cell && isRaised((a + b) / 2)) || openAt(street, (a + b) / 2, side) > 0.6) {
      flush();
      continue;
    }
    const kind = cell && hash(street.way, j >> 2, 258 + side) < 0.35 ? 'gravel' : 'sand';
    if (kind !== what && points.length) flush();
    what = kind;
    const point = (s) => {
      const w = cell ? cell.wa + ((cell.wb - cell.wa) * (s - cell.a)) / (cell.b - cell.a) : 0;
      const [x, z] = placeOf(street, leg, s, side * (h - w));
      const soft = cell ? 1 : fronts.softness(street, side, s);
      const blown = grand ? TONGUE.max * shape(x, z, TONGUE.grain) ** TONGUE.rare : 0; // its other half lies on the shoulder
      return { x, z, dx: leg.uz * side, dz: -leg.ux * side, reach: Math.max(blown, 0.05 + 0.2 * soft + (0.35 + 0.45 * soft) * shape(x, z, 1.7)), u: s, ao: 1 };
    };
    if (points.length === 0) points.push(point(a));
    points.push(point(b));
  }
  flush();
}

/** Stretches along which a kerb or a plaza rises beside the road, from the labels of its outline. */
function raisedAlong(region, leg, edge) {
  const found = [];
  for (const loop of region) {
    for (let i = 0; i < loop.length; i += 3) {
      if (loop[i + 2] !== TAG.UP) continue;
      const j = (i + 3) % loop.length;
      const t = leg.t[0] * loop[i] + leg.t[1] * loop[i + 1] + leg.t[2];
      if (Math.abs(t - edge) > 0.6) continue;
      const [a, b] = [i, j].map((k) => leg.s[0] * loop[k] + leg.s[1] * loop[k + 1] + leg.s[2]);
      found.push([Math.min(a, b), Math.max(a, b)]);
    }
  }
  return found;
}
