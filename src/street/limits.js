// Where the modelled part of Puri ends, something visible stands in the way.
//
// The outline of the area (coverage.json) is closed as one chain, planned once for the whole town, so that it has no gap where
// tiles meet:
//   * a low fence along every stretch of open ground (`openLimits`),
//   * a row of barricades with a board where a street leaves (`crossings`). It stands SET_BACK metres outside the outline, with
//     a short piece of fence at either end, so that walking lines, which end on the outline, stay free to their last point,
//   * a ramp, closed at its foot, where a street goes on as a flyover.
// Houses and tanks close what remains. What lies in those gaps of the list is looked up in the surfaces of the tile, and open
// ground found there is fenced as well; so is a verandah that somebody could walk along past the outline. At both ends of the
// beach the fence goes on into the sea until it is too deep to wade.
//
// All of it is MODELLED: nothing like it stands there.

import { boxRing, prism } from '../shared/colliders.js';
import { placement } from '../shared/mesh_builder.js';
import { bounds, closestOnLine, pointInPolygon, pointInRing } from '../shared/polygon.js';
import { WORLD } from '../shared/world_config.js';
import { houseOf } from './houses.js';
import { rail, solidLine } from './runs.js';
import { cutAtTiles, tileKeyAt } from './site.js';
import { PAINT, SCHEMES, barricade, board, boardHalf } from './steel.js';

export const LIMIT_TEXT = 'The modelled part of Puri ends here';
export const FENCE = Object.freeze({ height: 1.3, panel: 2.4, rails: [0.5, 0.88, 1.25], half: 0.035 });
/** Metres between the end of a walking line and the barricades: the 0.75 m that lines are kept free, and some more. */
export const SET_BACK = 0.85;
const INTO = 0.35; // m that a fence goes on into the wall at which it ends
const PROBE = 0.2; // m between the places where unknown ground is looked at
const DEEP = WORLD.player.maxWadeDepth + 0.15; // m of water
const FLOOR = 1.2; // m above the ground: higher floors cannot be reached from the street
const LEFTOVER = 3; // m: shorter remains of open ground beside a street are closed by its barricades
const SEA = 200; // m: a longer gap in the list is the sea
const UNIT = 2.1; // m, longest barricade
const BOARD = Object.freeze({ width: 1.9, height: 0.62, bottom: 1.42 }); // least width, more where the street has room for the lettering

/** The outline as a line with a scale: distances from a point in its longest gap, which is the sea. */
class Outline {
  constructor(ring) {
    this.points = [...ring, ring[0]];
    this.cum = [0];
    for (let i = 1; i < this.points.length; i++) {
      const [p, q] = [this.points[i - 1], this.points[i]];
      this.cum.push(this.cum[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1]));
    }
    this.length = this.cum.at(-1);
    this.origin = 0;
  }

  /** Distance of the point of the outline that is nearest to (x, z). */
  along(x, z) {
    const { along } = closestOnLine(x, z, this.points);
    return (((along - this.origin) % this.length) + this.length) % this.length;
  }

  at(s) {
    const { points, cum, length } = this;
    const u = (((s + this.origin) % length) + length) % length;
    let i = 0;
    while (i + 2 < cum.length && cum[i + 1] <= u) i++;
    const [p, q] = [points[i], points[i + 1]];
    const l = cum[i + 1] - cum[i];
    const t = (u - cum[i]) / l;
    return { x: p[0] + (q[0] - p[0]) * t, z: p[1] + (q[1] - p[1]) * t, ux: (q[0] - p[0]) / l, uz: (q[1] - p[1]) / l };
  }

  /** The outline from s0 to s1 as points, corners included. */
  line(s0, s1) {
    const corners = this.cum.slice(0, -1)
      .map((c) => (((c - this.origin) % this.length) + this.length) % this.length)
      .filter((s) => s > s0 + 1e-6 && s < s1 - 1e-6)
      .sort((a, b) => a - b);
    return [s0, ...corners, s1].map((s) => {
      const { x, z } = this.at(s);
      return [x, z];
    });
  }
}

/** What of [from, to] is not covered by the sorted, disjoint `holes`. */
function without(from, to, holes) {
  const out = [];
  let s = from;
  for (const h of holes) {
    if (h.to <= s || h.from >= to) continue;
    if (h.from > s) out.push({ from: s, to: Math.min(h.from, to) });
    s = Math.max(s, h.to);
  }
  if (s < to) out.push({ from: s, to });
  return out.filter((p) => p.to - p.from > 1e-3);
}

/** Row of barricades for one or more streets that leave side by side. */
function gatesOf(outline, open, gaps, crossings) {
  const gates = crossings.filter((c) => c.reason !== 'flyover').map((c) => {
    const s = outline.along(c.x, c.z);
    const { ux, uz } = outline.at(s);
    const square = Math.abs(Math.sin(c.yaw) * uz - Math.cos(c.yaw) * ux); // 1 where the street meets the outline at a right angle
    const half = Math.min((c.width / 2 + 0.4) / Math.max(square, 0.2), 9);
    let [from, to] = [s - half, s + half];
    for (const g of gaps) {
      if (g.to - g.from > 30 || s < g.from - 0.3 || s > g.to + 0.3) continue;
      [from, to] = [Math.min(from, g.from), Math.max(to, g.to)];
    }
    for (const o of open) {
      if (from > o.from && from < o.to && from - o.from < LEFTOVER) from = o.from;
      if (to > o.from && to < o.to && o.to - to < LEFTOVER) to = o.to;
    }
    return { from, to, crossings: [{ ...c, s }] };
  }).sort((a, b) => a.from - b.from);
  const out = [];
  for (const g of gates) {
    const last = out.at(-1);
    if (last && g.from < last.to + 1) {
      last.to = Math.max(last.to, g.to);
      last.crossings.push(...g.crossings);
    } else out.push(g);
  }
  return out;
}

/** The outline between two places, moved outwards, with its ends led back to the outline. */
function setBack(points, by) {
  const n = points.length;
  const normals = points.slice(1).map((q, i) => {
    const p = points[i];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
  });
  const moved = points.map((p, i) => {
    const a = normals[Math.max(0, i - 1)];
    const b = normals[Math.min(n - 2, i)];
    const k = by / Math.max(0.3, 1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
  });
  return [points[0], ...moved, points[n - 1]];
}

const plans = new WeakMap();

/**
 * @param {{ring: Array<[number, number]>, crossings: any[], openLimits: Array<{line: Array<[number, number]>}>}} coverage
 * @returns {{fences: Map<string, any[]>, unknown: Map<string, any[]>, gates: Map<string, any[]>, feet: Map<string, any[]>,
 *   built: Array<{a: number[], b: number[], box: any}>}} by tile; built: straight lines of the chain that may run through houses
 */
export function limitPlan(coverage) {
  let plan = plans.get(coverage);
  if (!plan) plans.set(coverage, (plan = makePlan(coverage)));
  return plan;
}

function makePlan({ ring, crossings, openLimits }) {
  const outline = new Outline(ring);
  const spans = () => openLimits.map(({ line }) => ({ from: outline.along(...line[0]), to: outline.along(...line.at(-1)) })).sort((a, b) => a.from - b.from);
  // Measure from the middle of the longest gap, so that no stretch runs over the seam.
  let widest = { size: -1, middle: 0 };
  const first = spans();
  first.forEach((s, i) => {
    const next = first[(i + 1) % first.length].from + (i + 1 === first.length ? outline.length : 0);
    const end = s.to < s.from ? s.to + outline.length : s.to;
    if (next - end > widest.size) widest = { size: next - end, middle: (next + end) / 2 };
  });
  outline.origin = widest.middle % outline.length;
  const open = spans();
  const gaps = without(0, outline.length, open);
  const gates = gatesOf(outline, open, gaps, crossings);

  const plan = { fences: new Map(), unknown: new Map(), gates: new Map(), feet: new Map(), built: [] };
  const put = (map, key, item) => (map.has(key) ? map.get(key).push(item) : map.set(key, [item]));
  const spread = (map, { from, to }, joins) => {
    const points = outline.line(from, to);
    for (let i = 1; i < points.length; i++) {
      const cuts = cutAtTiles(points[i - 1], points[i]);
      cuts.forEach(({ key, a, b }, k) => put(map, key, { a, b, starts: joins && i === 1 && k === 0, ends: joins && i + 1 === points.length && k + 1 === cuts.length }));
    }
  };
  for (const o of open) for (const piece of without(o.from, o.to, gates)) spread(plan.fences, piece, true);
  const through = (points) => points.slice(1).forEach((b, i) => plan.built.push({ a: points[i], b, box: bounds([points[i], b]) }));
  for (const g of gaps) {
    for (const piece of without(g.from, g.to, gates)) {
      spread(plan.unknown, piece, false);
      if (g.to - g.from < SEA) through(outline.line(piece.from, piece.to));
    }
  }
  for (const g of gates) {
    const [c] = g.crossings;
    const path = setBack(outline.line(g.from, g.to), SET_BACK);
    put(plan.gates, tileKeyAt(c.x, c.z), { path, crossings: g.crossings });
    through(path);
  }
  for (const c of crossings) if (c.reason === 'flyover') put(plan.feet, tileKeyAt(c.x, c.z), c);
  return plan;
}

/** Parts of a straight line that run over open ground, in metres from a. */
function openParts(a, b, isOpen) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length > 40) {
    // Far out nearly everything is deep water: look closely only where a coarse look finds something else.
    const pieces = Math.ceil(length / 5);
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const near = Array.from({ length: 2 * pieces + 1 }, (_, i) => isOpen(...at(i / (2 * pieces))));
    if (!near.some(Boolean)) return [];
  }
  const n = Math.max(1, Math.ceil(length / PROBE));
  const out = [];
  let from = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const free = isOpen(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
    if (free && from === null) from = i;
    if (from !== null && (!free || i === n)) {
      const last = free ? i : i - 1;
      out.push([(from * length) / n, (last * length) / n, from === 0, free]);
      from = null;
    }
  }
  return out;
}

/**
 * Everything that closes the outline within one tile.
 * @param {{mb: import('../shared/mesh_builder.js').MeshBuilder | null, colliders: any[], labels: any[], lod: 0 | 1 | 2,
 *   ground: (x: number, z: number) => number, site: import('./site.js').Site, faces: Record<string, any>}} out
 * @param {any[]} buildings of the tile
 * @param {object} ctx as buildBuilding() gets it, so that verandahs are where they are
 */
export function buildLimits(out, coverage, buildings, ctx) {
  const { site, ground } = out;
  const plan = limitPlan(coverage);
  const { key } = site;
  /** Open to somebody on foot, as far as this tile knows. */
  const isOpen = (x, z) => {
    if (!site.holds(x, z)) return true;
    const s = site.at(x, z);
    if (!s) return false;
    return s.kind !== 'water' || (s.mat === 'water_sea' && ground(x, z) > WORLD.seaLevel - DEEP);
  };
  for (const { a, b, starts, ends } of plan.fences.get(key) ?? []) fence(out, a, b, starts ? INTO : 0, ends ? INTO : 0, ends);
  for (const { a, b } of plan.unknown.get(key) ?? []) {
    for (const [from, to] of openParts(a, b, isOpen)) fence(out, ...between(a, b, from, to), INTO, INTO, true);
  }
  for (const gate of plan.gates.get(key) ?? []) closeStreet(out, gate, isOpen);
  for (const b of buildings) if (!b.landmark) closeFloors(out, plan.built, b, ctx);
}

/** Fences on verandahs and other floors of a house that reach across the outline. */
function closeFloors(out, lines, building, ctx) {
  const box = bounds(building.rings[0]);
  for (const { a, b, box: l } of lines) {
    if (l.minX > box.maxX || l.maxX < box.minX || l.minZ > box.maxZ || l.maxZ < box.minZ) continue;
    let level = 0;
    const isOpen = (x, z) => {
      if (!pointInPolygon(x, z, building.rings)) return false;
      const y = floorAt(houseOf(building, ctx).solids, x, z, out.ground(x, z));
      if (y !== null) level = y;
      return y !== null;
    };
    for (const [from, to] of openParts(a, b, isOpen)) fence({ ...out, ground: () => level }, ...between(a, b, from, to), INTO, INTO, true);
  }
}

/** Height at which somebody who comes from the street can stand at a point inside a house, or null. */
function floorAt(colliders, x, z, ground) {
  const column = [];
  for (const c of colliders) {
    if (c.type === 'cylinder' ? Math.hypot(x - c.x, z - c.z) > c.r : !pointInRing(x, z, c.ring)) continue;
    column.push({ y0: c.y0, y1: c.type === 'ramp' ? c.plane[0] * x + c.plane[1] * z + c.plane[2] : c.y1 });
  }
  const levels = [ground, ...column.map((c) => c.y1)].filter((y) => y >= ground - 1e-6 && y <= ground + FLOOR).sort((p, q) => p - q);
  return levels.find((y) => !column.some((c) => c.y1 > y + 1e-6 && c.y0 < y + WORLD.player.height)) ?? null;
}

function between(a, b, from, to) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const at = (s) => [a[0] + ((b[0] - a[0]) * s) / l, a[1] + ((b[1] - a[1]) * s) / l];
  return [at(from), at(Math.max(to, from + 0.02))];
}

/** Posts with rails from a to b, longer by `before` and `after`. The last post is left to whatever goes on there. */
function fence(out, a, b, before = 0, after = 0, last = true) {
  const length0 = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length0 < 1e-6) return;
  const [ux, uz] = [(b[0] - a[0]) / length0, (b[1] - a[1]) / length0];
  const length = length0 + before + after;
  const [ox, oz] = [a[0] - ux * before, a[1] - uz * before];
  const n = Math.max(1, Math.ceil(length / FENCE.panel - 0.05));
  const at = (s) => [ox + ux * s, oz + uz * s];
  const foot = [];
  const level = [];
  for (let i = 0; i <= n; i++) {
    foot.push(out.ground(...at((length * i) / n)));
    level.push(Math.max(foot[i], WORLD.seaLevel - 0.25)); // in the sea it stands on the bed and is measured from the surface
  }
  solidLine(out, at, length, foot, level, FENCE.height, 'limit:fence');
  if (!out.mb) return;

  const yaw = Math.atan2(-uz, ux);
  const { half, rails } = FENCE;
  for (let i = 0; i < n + (last ? 1 : 0); i++) {
    const [x, z] = at((length * i) / n);
    out.mb.within(placement(x, 0, z, yaw), (mb) => {
      const top = level[i] + FENCE.height;
      const faces = out.lod === 0 ? 'xXzZy' : 'zZx';
      mb.box('metal_painted', -half, foot[i] - 0.1, -half, half, top - 0.24, half, { color: PAINT.white, faces: 'xXzZ' });
      mb.box('metal_painted', -half - 0.004, top - 0.24, -half - 0.004, half + 0.004, top, half + 0.004, { color: PAINT.red, faces });
    });
  }
  for (let i = 0; i < n; i++) {
    const [p, q] = [at((length * i) / n), at((length * (i + 1)) / n)];
    for (const [k, r] of rails.entries()) {
      if (out.lod > 0 && k === 1) continue;
      rail(out.mb, 'metal_painted', p, level[i] + r, q, level[i + 1] + r, [uz * 0.016, -ux * 0.016], 0.03, PAINT.white, out.lod);
    }
  }
}

/** Barricades across a street, pieces of fence that lead back to the outline, and a board above them. */
function closeStreet(out, { path, crossings }, isOpen) {
  const { mb, ground, lod } = out;
  const last = path.length - 1;
  for (const [p, q] of [[path[0], path[1]], [path[last - 1], path[last]]]) if (openParts(p, q, isOpen).length) fence(out, p, q, 0.05, 0.05);
  for (let i = 2; i < last; i++) {
    const [p, q] = [path[i - 1], path[i]];
    const parts = openParts(p, q, isOpen);
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (const [s0, s1, whole0, whole1] of parts) {
      const [a, b] = between(p, q, s0 - (whole0 ? 0 : INTO), s1 + (whole1 ? 0 : INTO));
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.ceil(length / UNIT - 0.02));
      const at = (s) => [a[0] + ((q[0] - p[0]) / l) * s, a[1] + ((q[1] - p[1]) / l) * s];
      const foot = Array.from({ length: n + 1 }, (_, k) => ground(...at((length * k) / n)));
      solidLine(out, at, length, foot, foot, FENCE.height, 'limit:barricade');
      if (!mb) continue;
      const yaw = Math.atan2(-(q[1] - p[1]), q[0] - p[0]) + Math.PI; // the plate looks back into the town
      for (let k = 0; k < n; k++) {
        const [x, z] = at((length * (k + 0.5)) / n);
        mb.within(placement(x, (foot[k] + foot[k + 1]) / 2, z, yaw), () => barricade(mb, length / n, lod, SCHEMES.limit));
      }
    }
  }
  let previous = null;
  for (const c of crossings) {
    if (previous && Math.hypot(previous.x - c.x, previous.z - c.z) < 5) continue;
    previous = c;
    const spot = closestOnLine(c.x, c.z, path.slice(1, -1));
    const [p, q] = [path[spot.index + 1], path[spot.index + 2]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [nx, nz] = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
    raiseBoard(out, spot.x + nx * 0.16, spot.z + nz * 0.16, Math.atan2(-nx, -nz), LIMIT_TEXT, out.faces['limit:end'], 2 * Math.min(...c.clear) - 0.6);
  }
}

/** A board that says why there is no way on, at most `room` metres wide unless that is less than BOARD. */
export function raiseBoard(out, x, z, yaw, text, face, room) {
  const y = out.ground(x, z);
  const size = { ...BOARD, width: Math.max(BOARD.width, Math.min(room, face ? face.width + 0.12 : 0)) };
  if (out.mb) out.mb.within(placement(x, y, z, yaw), (mb) => board(mb, size, face, out.lod));
  const [hx, hz] = boardHalf(size);
  out.colliders.push(prism(boxRing(x, z, hx, hz, yaw), y, y + BOARD.bottom + BOARD.height + 0.045, 'limit:board'));
  out.labels.push({ text: { en: text }, x: x + Math.sin(yaw) * 0.07, y: y + BOARD.bottom + BOARD.height / 2, z: z + Math.cos(yaw) * 0.07, kind: 'limit', src: 'modelled' });
}
