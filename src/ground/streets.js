// Streets as the ground builder sees them: a frame (s along, t across, right positive) for every straight stretch, and how
// far the junctions at both ends reach. s runs on along the whole OSM way, so joints, drain slabs and dashes continue from
// one segment to the next and come out the same in neighbouring tiles.

import { closestOnSegment } from '../shared/polygon.js';
import { hash } from './partition.js';
import { loopArea, regionBox, split } from './regions.js';

const MAJOR = new Set(['trunk', 'primary', 'secondary', 'tertiary']);
/** Where the ground beside two streets overlaps, it belongs to the one that comes first. */
const RANKS = ['trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'pedestrian', 'track', 'footway', 'path', 'steps'];
const WALKED = new Set(['pedestrian', 'footway', 'path', 'steps']);
const FAR = 30; // m: clearances in roads.json end here
const STRAIGHT = Math.cos(0.6); // arms that turn less than this continue a street
const TOLERANCE = 0.02; // m: vertices closer to the straight line are not bends
const FILLET = 4.5; // m: the pipeline rounds junction corners by up to 4 m

/** @typedef {[a: number, b: number, c: number]} Form value a*x + b*z + c */

/** @typedef {{ox: number, oz: number, ux: number, uz: number, s0: number, len: number, s: Form, t: Form}} Leg */

export class Street {
  constructor(segment) {
    this.id = segment.id;
    this.way = segment.way;
    this.cls = segment.cls;
    this.name = segment.name?.en ?? null;
    this.half = segment.width / 2;
    this.oneway = segment.oneway;
    /** Side (1 right, -1 left) on which the carriageway of the other direction runs, 0 when there is none. */
    this.inner = 0;
    /** Metres to the middle of that carriageway. */
    this.apart = Infinity;
    this.major = MAJOR.has(segment.cls);
    /** Grand Road, the road of the car festival, from the temple to Gundicha. */
    this.grand = segment.street === 'grand-road' || segment.name?.en === 'Grand Road';
    this.rank = this.grand ? -1 : RANKS.indexOf(segment.cls) < 0 ? RANKS.length : RANKS.indexOf(segment.cls);
    /** On the ground, not on a bridge or below something. */
    this.level = !segment.bridge && !segment.tunnel && !segment.layer;
    /** Its edge crumbles, and brings its own sand (asphalt.js). */
    this.tarmac = this.level && segment.surface === 'asphalt';
    this.clear = clearancesOf(segment);
    this.legs = legsOf(segment.line);
    const last = this.legs.at(-1);
    this.length = last ? last.s0 + last.len : 0;
    this.box = regionBox([segment.line.flatMap(([x, z]) => [x, z, 0])], {});
    this.start = 0;
    /** Per end: distance from the node to where the street is undisturbed, and the half width of major streets it meets. */
    this.ends = [{ reach: 0, major: 0, node: segment.n0 }, { reach: 0, major: 0, node: segment.n1 }];
    /** Where other streets open into this one, at an end of the segment. See openMouth(). @type {Array<{far: number, way: number, side: number}>} */
    this.mouths = [];
  }

  /** Uniform 0..1, fixed for the way. */
  trait(salt) {
    return hash(this.way, 0, salt);
  }

  place(start) {
    this.start = start;
    for (const leg of this.legs) {
      const { ox, oz, ux, uz } = leg;
      leg.s = [ux, uz, start + leg.s0 - ux * ox - uz * oz];
      leg.t = [-uz, ux, uz * ox - ux * oz];
    }
  }

  /** The straight stretch at a position along the way; before the start and after the end the first and the last one. */
  legAt(s) {
    const at = s - this.start;
    let i = this.legs.length - 1;
    while (i > 0 && this.legs[i].s0 > at) i--;
    return this.legs[i];
  }

  /** Distance from the centre line to the nearest building or wall on one side, as far as the pipeline looked (30 m). */
  clearAt(s, side) {
    const { clear } = this;
    const at = s - this.start;
    let i = 1;
    while (i < clear.length - 1 && clear[i].s < at) i++;
    if (clear.length < 2) return FAR;
    const [p, q] = [clear[i - 1], clear[i]];
    const f = Math.min(1, Math.max(0, (at - p.s) / (q.s - p.s || 1)));
    const k = side < 0 ? 0 : 1;
    return p.d[k] + (q.d[k] - p.d[k]) * f;
  }

  /** Is s inside the mouth of a junction, where the ground beside the lane belongs to the crossing? */
  inJunction(s) {
    return s - this.start < this.ends[0].reach || this.start + this.length - s < this.ends[1].reach;
  }
}

/**
 * Vehicles that turn from one street into another cross the edge of both: from the node to s = `far` on one side (1 right,
 * -1 left), where the node lies in the direction -`way`.
 */
function openMouth(street, end, sine, half) {
  const width = half / Math.max(0.4, Math.abs(sine)) + 2.5;
  const way = end === 0 ? 1 : -1;
  street.mouths.push({ far: end === 0 ? street.start + width : street.start + street.length - width, way, side: Math.sign(sine) * way });
}

function clearancesOf({ line, clear }) {
  if (!clear || clear.length !== line.length) return [];
  let s = 0;
  return line.map(([x, z], i) => {
    if (i > 0) s += Math.hypot(x - line[i - 1][0], z - line[i - 1][1]);
    return { s, d: clear[i] };
  });
}

function legsOf(line) {
  const kept = simplify(line);
  const legs = [];
  let s0 = 0;
  for (let i = 1; i < kept.length; i++) {
    const [ox, oz] = kept[i - 1];
    const dx = kept[i][0] - ox;
    const dz = kept[i][1] - oz;
    const len = Math.hypot(dx, dz);
    if (len < 1e-3) continue;
    legs.push({ ox, oz, ux: dx / len, uz: dz / len, s0, len, s: null, t: null });
    s0 += len;
  }
  return legs;
}

function simplify(line) {
  if (line.length < 3) return line;
  const [a, b] = [line[0], line.at(-1)];
  let far = 0;
  let at = 0;
  for (let i = 1; i + 1 < line.length; i++) {
    const { dist } = closestOnSegment(line[i][0], line[i][1], a, b);
    if (dist > far) [far, at] = [dist, i];
  }
  if (far <= TOLERANCE) return [a, b];
  return [...simplify(line.slice(0, at + 1)), ...simplify(line.slice(at)).slice(1)];
}

const indexes = new WeakMap();

/**
 * All streets by segment id. The index is built once per roads object and kept with it.
 * @param {{segments: object[]} | null | undefined} roads data/world/roads.json
 * @returns {Map<string, Street>}
 */
export function streetIndex(roads) {
  if (!roads) return new Map();
  let index = indexes.get(roads);
  if (!index) indexes.set(roads, (index = buildIndex(roads.segments)));
  return index;
}

function buildIndex(segments) {
  const index = new Map();
  const ways = new Map();
  const nodes = new Map();
  const group = (map, key, value) => (map.has(key) ? map.get(key).push(value) : map.set(key, [value]));
  for (const segment of segments) {
    const street = new Street(segment);
    if (street.legs.length === 0) continue;
    index.set(segment.id, street);
    group(ways, segment.way, street);
    group(nodes, segment.n0, { street, end: 0 });
    group(nodes, segment.n1, { street, end: 1 });
  }
  const part = (id) => Number(id.split('#')[1] ?? 0);
  for (const list of ways.values()) {
    list.sort((a, b) => part(a.id) - part(b.id));
    let at = 0;
    for (const street of list) {
      street.place(at);
      at += street.length;
    }
  }
  for (const list of ways.values()) {
    // Traffic keeps left, so the other direction runs on the right. A way is divided as a whole or not at all.
    const others = list.map((street) => distanceToOther(street, index));
    const divided = list.reduce((sum, street, i) => sum + (others[i] < Infinity ? street.length : -street.length), 0) > 0;
    if (divided) list.forEach((street, i) => Object.assign(street, { inner: street.oneway, apart: others[i] < Infinity ? others[i] : Math.max(...others.filter(Number.isFinite)) }));
  }
  // Direction in which an arm leaves its node.
  const leaving = ({ street, end }) => {
    const leg = end === 0 ? street.legs[0] : street.legs.at(-1);
    return end === 0 ? [leg.ux, leg.uz] : [-leg.ux, -leg.uz];
  };
  for (const arms of nodes.values()) {
    if (arms.length < 2) continue;
    for (const me of arms) {
      const [ux, uz] = leaving(me);
      const info = me.street.ends[me.end];
      for (const other of arms) {
        if (other === me) continue;
        const [vx, vz] = leaving(other);
        if (ux * vx + uz * vz < -STRAIGHT && arms.length > 1 && other.street.half < me.street.half * 1.8) continue;
        info.reach = Math.max(info.reach, other.street.half + FILLET);
        if (!WALKED.has(other.street.cls)) openMouth(me.street, me.end, ux * vz - uz * vx, other.street.half);
        if (other.street.major) info.major = Math.max(info.major, other.street.half);
      }
    }
  }
  return index;
}

/** How far away the counterpart of a main road runs that is open in one direction; Infinity when there is none beside it. */
function distanceToOther(street, index) {
  if (!street.major || !street.oneway) return Infinity;
  const { ox, oz, ux, uz, len } = street.legs.reduce((a, b) => (b.len > a.len ? b : a));
  const right = street.half * street.oneway;
  const at = (width) => [ox + (ux * len) / 2 - uz * right * width, oz + (uz * len) / 2 + ux * right * width];
  for (const other of index.values()) {
    if (other === street || !other.major || !other.oneway) continue;
    const [x, z] = at(1 + other.half / street.half);
    for (const leg of other.legs) {
      const along = Math.min(leg.len, Math.max(0, (x - leg.ox) * leg.ux + (z - leg.oz) * leg.uz));
      const [px, pz] = [leg.ox + leg.ux * along, leg.oz + leg.uz * along];
      if ((leg.ux * ux + leg.uz * uz) * other.oneway * street.oneway < -0.8 && Math.hypot(px - x, pz - z) < 4) return Math.abs((pz - oz) * ux - (px - ox) * uz);
    }
  }
  return Infinity;
}

/**
 * Divide the ground of a street among its straight stretches, along the bisectors of the bends.
 * @param {number[][]} loops
 * @returns {Array<{leg: Leg, loops: number[][]}>} together exactly the region given
 */
export function divide(street, loops) {
  const { legs, half } = street;
  if (legs.length === 1) return [{ leg: legs[0], loops }];
  const box = regionBox(loops);
  const reach = half + 8;
  let pieces = [loops];
  for (let i = 1; i < legs.length; i++) {
    const { ox, oz, ux, uz } = legs[i];
    if (ox < box.minX - reach || ox > box.maxX + reach || oz < box.minZ - reach || oz > box.maxZ + reach) continue;
    let a = legs[i - 1].ux + ux;
    let b = legs[i - 1].uz + uz;
    const l = Math.hypot(a, b);
    if (l < 0.1) [a, b] = [ux, uz];
    else [a, b] = [a / l, b / l];
    const next = [];
    for (const piece of pieces) {
      const own = regionBox(piece);
      if (ox < own.minX - reach || ox > own.maxX + reach || oz < own.minZ - reach || oz > own.maxZ + reach) next.push(piece);
      else for (const half_ of split(piece, a, b, -(a * ox + b * oz))) if (half_.length) next.push(...parts(half_));
    }
    pieces = next;
  }
  return pieces.map((piece) => ({ leg: nearest(legs, piece), loops: piece }));
}

/** Separate outlines of a region without holes. */
function parts(loops) {
  if (loops.length === 1 || loops.some((l) => loopArea(l) < 0)) return [loops];
  return loops.map((l) => [l]);
}

function nearest(legs, loops) {
  let x = 0;
  let z = 0;
  const loop = loops[0];
  const n = loop.length / 3;
  for (let i = 0; i < loop.length; i += 3) {
    x += loop[i] / n;
    z += loop[i + 1] / n;
  }
  let best = legs[0];
  let least = Infinity;
  for (const leg of legs) {
    const along = Math.min(leg.len, Math.max(0, (x - leg.ox) * leg.ux + (z - leg.oz) * leg.uz));
    const d = (leg.ox + leg.ux * along - x) ** 2 + (leg.oz + leg.uz * along - z) ** 2;
    if (d < least - 1e-9) [least, best] = [d, leg];
  }
  return best;
}

/** A frame for ground without a known street: axes along `angle` through the world origin. */
export function looseLeg(angle) {
  const [ux, uz] = [Math.cos(angle), Math.sin(angle)];
  return { ox: 0, oz: 0, ux, uz, s0: 0, len: Infinity, s: [ux, uz, 0], t: [-uz, ux, 0] };
}

/** Cut a region at ascending values of a form. Returns values.length + 1 regions, some possibly empty. */
export function slices(loops, form, values) {
  const out = [];
  let rest = loops;
  for (let i = 0; i < values.length; i++) {
    if (rest.length === 0) {
      out.push(rest);
      continue;
    }
    const [above, below] = split(rest, form[0], form[1], form[2] - values[i]);
    out.push(below);
    rest = above;
  }
  out.push(rest);
  return out;
}

const range = [0, 0];

/** Smallest and largest value of a form on a region. The array is reused by the next call. */
export function extent(loops, form) {
  const a = form[0];
  const b = form[1];
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = 0; k < loops.length; k++) {
    const loop = loops[k];
    for (let i = 0; i < loop.length; i += 3) {
      const v = a * loop[i] + b * loop[i + 1];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  range[0] = lo + form[2];
  range[1] = hi + form[2];
  return range;
}

/**
 * Cut a region along a form into fields that repeat every `every` metres and the narrow courses between them. A course begins
 * at every multiple of `every` and is `width` wide.
 * @param {(part: number[][], index: number, isCourse: boolean) => void} draw
 */
export function courses(loops, form, every, width, draw) {
  const [lo, hi] = extent(loops, form);
  const first = Math.floor(lo / every);
  const cuts = [];
  for (let k = first; k * every < hi; k++) cuts.push(k * every, k * every + width);
  slices(loops, form, cuts).forEach((part, i) => {
    if (part.length) draw(part, first + (i >> 1), i % 2 === 1);
  });
}

/** Cut the rectangle s0..s1, t0..t1 out of a region. What lies around it goes to `rest`, longest pieces first. */
export function cutRect(loops, leg, s0, s1, t0, t1, rest) {
  const [before, middle, after] = slices(loops, leg.s, [s0, s1]);
  const [left, inside, right] = slices(middle, leg.t, [t0, t1]);
  for (const r of [before, after, left, right]) if (r.length) rest.push(r);
  return inside;
}

/** UV along (u) and across (v) a leg. */
export const uvAlong = (leg, du = 0, dv = 0) => [leg.s[0], leg.s[1], leg.s[2] + du, leg.t[0], leg.t[1], leg.t[2] + dv];
/** Turned by a quarter: u across, v along. */
export const uvAcross = (leg, du = 0, dv = 0) => [leg.t[0], leg.t[1], leg.t[2] + du, -leg.s[0], -leg.s[1], -leg.s[2] + dv];
