// Footprint analysis: a clean outline, its walls, what each wall faces, and how much room there is around it.
//
// The mapped outline is the limit for everything solid below head height. Walls that can have openings stand RELIEF
// metres behind it; that strip holds the plinth course, sills, pipes and door frames. Shared walls stay on the outline.

import { minAreaRect, signedArea } from '../shared/polygon.js';
import { wallFrame } from './pen.js';
import { withoutSpikes } from './spikes.js';

/** Depth of the strip between the mapped outline and a wall with openings. */
export const RELIEF = 0.07;
/** Below this distance to the next building a wall counts as shared: nothing is put on it. */
export const PARTY = 0.3;
/** Below this distance a wall is a slot nobody would put a window in. */
export const SLOT = 0.95;

/** Farthest that a corner of the walls may lie behind the mapped one, which is solid: more would stop people in thin air. */
const TIP = 0.2;

const STRAIGHT = Math.sin((7 * Math.PI) / 180);

/**
 * @typedef {object} Wall
 * @property {number} i          runs from ring[i] to ring[i + 1]; seen from outside, ring[i + 1] is on the left
 * @property {'front' | 'open' | 'slot' | 'party'} kind
 * @property {number} clear      metres to the next building
 * @property {number} dist       metres to the centreline of the street it faces, Infinity without one
 * @property {string | null} seg street segment
 * @property {string | null} cls street class, when the caller knows it
 * @property {number} inset      0 or RELIEF
 * @property {number} L          length of the wall
 * @property {import('./pen.js').Frame} f origin at the left end of the wall
 * @property {number} e0         the mapped outline in front of the wall runs from x = e0 to x = e1, at z = inset
 * @property {number} e1
 * @property {Stretch[]} open    parts of a shared wall or of a slot that nothing stands in front of
 *
 * @typedef {{a: [number, number], b: [number, number], clear: number}} Stretch  from a to b in world coordinates; metres of
 *   free ground in front of it
 */

/**
 * @typedef {object} Plan
 * @property {any} source        the building, its outline without spikes, see spikes.js
 * @property {boolean} sound     false for outlines that cross themselves: walls and a roof only
 * @property {Array<[number, number]>} ring  mapped outline, simplified, positive winding
 * @property {Array<[number, number]>} body  the walls: ring with the relief strip taken off
 * @property {Array<Array<[number, number]>>} holes courtyards, negative winding
 * @property {Wall[]} walls
 * @property {number} area
 * @property {number} short      sides of the smallest enclosing rectangle
 * @property {number} long
 */

/** Vertices with the attributes of the edge that starts there. */
function outline(building) {
  const source = building.rings[0];
  const n = source.length;
  const reversed = signedArea(source) < 0;
  const facing = new Array(n).fill(null);
  const fronts = building.fronts ?? [];
  for (let rank = fronts.length - 1; rank >= 0; rank--) facing[fronts[rank].edge] = { rank, ...fronts[rank] };
  const open = Array.from({ length: n }, () => []);
  for (const [e, from, to, clear] of building.edgeOpen ?? []) {
    const [p, q] = [source[e], source[(e + 1) % n]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const at = (d) => [p[0] + ((q[0] - p[0]) * d) / l, p[1] + ((q[1] - p[1]) * d) / l];
    open[e].push({ a: at(from), b: at(to), clear });
  }
  let nodes = [];
  for (let k = 0; k < n; k++) {
    const [x, z] = source[reversed ? n - 1 - k : k];
    const e = reversed ? (2 * n - 2 - k) % n : k;
    nodes.push({ x, z, clear: building.edgeClear?.[e] ?? 10, front: facing[e], open: open[e] });
  }

  const class_ = (c) => (c < PARTY ? 0 : c < SLOT ? 1 : 2);
  for (let changed = true; changed && nodes.length > 3; ) {
    changed = false;
    for (let k = 0; k < nodes.length && nodes.length > 3; k++) {
      const a = nodes[(k + nodes.length - 1) % nodes.length];
      const b = nodes[k];
      const c = nodes[(k + 1) % nodes.length];
      const bcx = c.x - b.x;
      const bcz = c.z - b.z;
      const bc = Math.hypot(bcx, bcz);
      if (bc < 0.03) {
        nodes.splice(k--, 1);
        changed = true;
        continue;
      }
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const ab = Math.hypot(abx, abz);
      if (ab < 0.03) continue;
      const turn = (abx * bcz - abz * bcx) / (ab * bc);
      const ahead = abx * bcx + abz * bcz > 0;
      if (Math.abs(turn) > STRAIGHT) continue;
      if (ahead) {
        const off = (Math.abs(turn) * ab * bc) / Math.hypot(c.x - a.x, c.z - a.z);
        if (off > 0.06 || class_(a.clear) !== class_(b.clear)) continue;
        a.clear = Math.min(a.clear, b.clear);
        if (b.open.length) a.open = [...a.open, ...b.open];
        if (b.front && (!a.front || b.front.dist < a.front.dist)) a.front = b.front;
      }
      // Straight on: one wall. Straight back: the tip of a spike, which encloses nothing.
      nodes.splice(k--, 1);
      changed = true;
    }
  }
  return nodes;
}

/** Do two edges of the ring cross or touch? Neighbouring edges only count when they fold back onto each other. */
export function crossesItself(ring) {
  const n = ring.length;
  if (n > 160) return false; // The world pipeline has checked it; this would only be slow.
  const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = ring[j];
      const d = ring[(j + 1) % n];
      if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0])) continue;
      if (Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) continue;
      if (side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0) return true;
    }
  }
  return false;
}

/** The outline moved inwards by inset[i] at wall i. Returns null when a wall would vanish or turn round. */
export function insetRing(ring, inset) {
  const n = ring.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = inset[(i + n - 1) % n];
    const b = inset[i];
    const v = ring[i];
    if (a === 0 && b === 0) {
      out[i] = v;
      continue;
    }
    const p = ring[(i + n - 1) % n];
    const q = ring[(i + 1) % n];
    const l1 = Math.hypot(v[0] - p[0], v[1] - p[1]);
    const l2 = Math.hypot(q[0] - v[0], q[1] - v[1]);
    // Outward normals of both walls; the new corner lies on both lines moved inwards.
    const n1x = (v[1] - p[1]) / l1;
    const n1z = -(v[0] - p[0]) / l1;
    const n2x = (q[1] - v[1]) / l2;
    const n2z = -(q[0] - v[0]) / l2;
    const det = n1x * n2z - n1z * n2x;
    if (Math.abs(det) < 0.12) {
      if (n1x * n2x + n1z * n2z < 0) return null; // A needle: both walls run along each other.
      const m = (a + b) / 2;
      out[i] = [v[0] - ((n1x + n2x) / 2) * m, v[1] - ((n1z + n2z) / 2) * m];
    } else {
      out[i] = [v[0] + (-a * n2z + b * n1z) / det, v[1] + (-b * n1x + a * n2x) / det];
    }
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dx = ring[j][0] - ring[i][0];
    const dz = ring[j][1] - ring[i][1];
    const along = (out[j][0] - out[i][0]) * dx + (out[j][1] - out[i][1]) * dz;
    if (along < 0.04 * Math.hypot(dx, dz)) return null;
  }
  return out;
}

/** @returns {Plan} */
export function planOf(building) {
  const source = withoutSpikes(building);
  const nodes = outline(source);
  const ring = nodes.map((v) => [v.x, v.z]);
  const area = Math.abs(signedArea(ring));
  const n = ring.length;
  const rect = n >= 3 && area > 0.05 ? minAreaRect(ring) : null;
  const sound = rect !== null && !crossesItself(ring);
  const holes = source.rings.slice(1).filter((h) => h.length >= 3 && Math.abs(signedArea(h)) > 1);

  const kinds = nodes.map(({ clear, front }) => {
    if (clear < PARTY) return 'party';
    if (front && clear >= 0.6) return 'front';
    return clear < SLOT ? 'slot' : 'open';
  });
  let inset = kinds.map((kind) => (sound && (kind === 'front' || kind === 'open') ? RELIEF : 0));
  const long = ring.map((a, i) => Math.hypot(ring[(i + 1) % n][0] - a[0], ring[(i + 1) % n][1] - a[1]));
  let body = null;
  for (let changed = true; changed; ) {
    changed = false;
    // Two walls in one line keep one plane: a step of 7 cm in the middle of a straight wall would look broken.
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (inset[i] === inset[j]) continue;
      const [a, b, c] = [ring[i], ring[j], ring[(j + 1) % n]];
      const turn = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.abs(turn) < 0.26 * long[i] * long[j]) {
        inset[i] = inset[j] = 0;
        changed = true;
      }
    }
    if (changed) continue;
    // The sharper a corner, the farther it draws back. At spikes and wedges the walls stand on the outline itself, the shorter one first.
    body = insetRing(ring, inset);
    const tip = body ? ring.findIndex((v, i) => Math.hypot(body[i][0] - v[0], body[i][1] - v[1]) > TIP) : -1;
    if (tip < 0) continue;
    const before = (tip + n - 1) % n;
    inset[inset[before] > 0 && (inset[tip] === 0 || long[before] < long[tip]) ? before : tip] = 0;
    changed = true;
  }
  if (!body || (n > 4 && crossesItself(body))) {
    inset = inset.map(() => 0);
    body = ring;
  }

  const walls = ring.map((p, i) => {
    const j = (i + 1) % n;
    const f = wallFrame(body[i], body[j]);
    const at = (v) => (v[0] - f.ox) * f.ux + (v[1] - f.oz) * f.uz;
    const front = kinds[i] === 'front' ? nodes[i].front : null;
    return {
      i,
      kind: kinds[i],
      clear: nodes[i].clear,
      dist: front?.dist ?? Infinity,
      rank: front?.rank ?? Infinity,
      seg: front?.seg ?? null,
      cls: front?.cls ?? null,
      inset: inset[i],
      L: at(body[i]),
      f,
      e0: at(ring[j]),
      e1: at(ring[i]),
      open: nodes[i].open,
      lx: null,
      lz: null,
    };
  });
  return { source, sound, ring, body, holes, walls, area, short: rect ? 2 * rect.halfShort : 0, long: rect ? 2 * rect.halfLong : 0 };
}

/** All corners in the frame of a wall, courtyards included; computed once per wall. */
function local(plan, wall) {
  if (wall.lx) return wall;
  const { f } = wall;
  wall.lx = [];
  wall.lz = [];
  /** index of the next corner of the same ring */
  wall.next = [];
  for (const ring of [plan.body, ...plan.holes]) {
    const base = wall.lx.length;
    ring.forEach(([x, z], k) => {
      wall.lx.push((x - f.ox) * f.ux + (z - f.oz) * f.uz);
      wall.lz.push((x - f.ox) * f.nx + (z - f.oz) * f.nz);
      wall.next.push(base + ((k + 1) % ring.length));
    });
  }
  return wall;
}

/** How far the strip x0..x1 of a wall can be hollowed out before it meets another wall. */
export function roomInside(plan, wall, x0, x1) {
  const { lx, lz, next } = local(plan, wall);
  let room = Infinity;
  for (let j = 0; j < lx.length; j++) {
    if (j === wall.i) continue;
    const near = nearest(lx[j], lz[j], lx[next[j]], lz[next[j]], x0, x1, -1);
    if (near < room) room = near;
  }
  return room;
}

/** How far something can stick out of the strip x0..x1 before it meets another wall of the same building. */
export function roomOutside(plan, wall, x0, x1) {
  const { lx, lz, next } = local(plan, wall);
  let room = Infinity;
  for (let j = 0; j < plan.walls.length; j++) {
    if (j === wall.i) continue;
    const near = nearest(lx[j], lz[j], lx[next[j]], lz[next[j]], x0, x1, 1);
    if (near < room) room = near;
  }
  return room;
}

/** Distance from the wall line to segment a-b within the strip, on one side of the line (side +1 outside, -1 inside). */
export function nearest(ax, az, bx, bz, x0, x1, side) {
  az *= side;
  bz *= side;
  if (az <= 1e-6 && bz <= 1e-6) return Infinity;
  const lo = Math.min(ax, bx);
  const hi = Math.max(ax, bx);
  if (hi <= x0 + 1e-6 || lo >= x1 - 1e-6) return Infinity;
  let z1 = az;
  let z2 = bz;
  if (hi - lo > 1e-9) {
    const at = (x) => az + ((x - ax) / (bx - ax)) * (bz - az);
    z1 = at(Math.max(lo, x0));
    z2 = at(Math.min(hi, x1));
  }
  if (z1 <= 1e-6 && z2 <= 1e-6) return Infinity;
  return Math.max(0, Math.min(z1, z2));
}

/** Does the rectangle x0..x1, z0..z1 of a wall's frame lie inside the building, clear of every wall? */
export function fits(plan, wall, x0, x1, z0, z1) {
  const { lx, lz, next } = local(plan, wall);
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  let inside = false;
  for (let j = 0; j < lx.length; j++) {
    const ax = lx[j];
    const az = lz[j];
    const bx = lx[next[j]];
    const bz = lz[next[j]];
    if (az > cz !== bz > cz && cx < ((ax - bx) * (cz - bz)) / (az - bz) + bx) inside = !inside;
    // Clip the wall to the rectangle; anything left means it cuts through.
    let t0 = 0;
    let t1 = 1;
    const cut = (p, q) => {
      if (p === 0) return q >= 0;
      const t = q / p;
      if (p < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
      return true;
    };
    if (cut(ax - bx, ax - x0) && cut(bx - ax, x1 - ax) && cut(az - bz, az - z0) && cut(bz - az, z1 - az) && t1 > t0) return false;
  }
  return inside;
}

/**
 * The part of the body behind (or in front of) a line parallel to a wall, `depth` metres into the building.
 * @returns {{ring: Array<[number, number]>, walls: number[]} | null} walls[k] is the wall that edge k lies on, -1 for the
 *   cut itself; null when the line does not cut the body into exactly two parts
 */
export function cutBody(plan, wall, depth, behind) {
  const { lz } = local(plan, wall);
  const n = plan.body.length;
  const sign = behind ? -1 : 1;
  const d = (i) => sign * (lz[i] + depth);
  const ring = [];
  const walls = [];
  let crossings = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const di = d(i);
    const dj = d(j);
    if (Math.abs(di) < 0.05) return null;
    if (di > 0) {
      ring.push(plan.body[i]);
      walls.push(i);
    }
    if (di > 0 !== dj > 0) {
      const t = di / (di - dj);
      ring.push([plan.body[i][0] + (plan.body[j][0] - plan.body[i][0]) * t, plan.body[i][1] + (plan.body[j][1] - plan.body[i][1]) * t]);
      walls.push(di > 0 ? -1 : i);
      crossings++;
    }
  }
  return crossings === 2 && ring.length >= 3 ? { ring, walls } : null;
}

/** Depth of the building behind a wall. */
export function depthBehind(plan, wall) {
  const { lz } = local(plan, wall);
  let deepest = 0;
  for (let i = 0; i < plan.body.length; i++) if (-lz[i] > deepest) deepest = -lz[i];
  return deepest;
}

/**
 * How two walls meet at a corner, as the factor by which a band of depth p must be lengthened to be mitred: tan(turn / 2).
 * Negative for inner corners. @param {number} i corner index: between wall i - 1 and wall i
 */
export function mitre(ring, i) {
  const n = ring.length;
  const p = ring[(i + n - 1) % n];
  const v = ring[i];
  const q = ring[(i + 1) % n];
  const ax = v[0] - p[0];
  const az = v[1] - p[1];
  const bx = q[0] - v[0];
  const bz = q[1] - v[1];
  return Math.tan(Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / 2);
}

/**
 * The widest stretch of a wall behind which nothing stands for `depth` metres, so that it can be hollowed out as a rectangle.
 * @returns {[number, number] | null}
 */
export function openSpan(plan, wall, depth) {
  const { lx, lz, next } = local(plan, wall);
  let x0 = 0;
  let x1 = wall.L;
  for (let j = 0; j < lx.length; j++) {
    if (j === wall.i) continue;
    let ax = lx[j];
    let az = lz[j];
    let bx = lx[next[j]];
    let bz = lz[next[j]];
    if (az > bz) [ax, az, bx, bz] = [bx, bz, ax, az];
    if (bz <= -depth || az >= -0.02) continue;
    const at = (z) => (bz - az < 1e-6 ? ax : ax + ((z - az) / (bz - az)) * (bx - ax));
    const p = az < -depth ? at(-depth) : ax;
    const q = bz > -0.02 ? at(-0.02) : bx;
    const lo = Math.min(p, q);
    const hi = Math.max(p, q);
    if (hi < wall.L / 2) x0 = Math.max(x0, hi);
    else if (lo > wall.L / 2) x1 = Math.min(x1, lo);
    else return null;
  }
  return x1 - x0 > 0.2 ? [x0, x1] : null;
}

/**
 * The mapped outline with rectangles cut out of one wall, as a ring.
 * @param {Array<{x0: number, x1: number, depth: number}>} notches in the frame of the wall
 */
export function notched(plan, wall, notches) {
  const { f, inset } = wall;
  const ring = [];
  plan.ring.forEach((v, i) => {
    ring.push(v);
    if (i !== wall.i) return;
    // The ring runs from the right end of the wall to its left end.
    for (const { x0, x1, depth } of [...notches].sort((a, b) => b.x0 - a.x0)) {
      for (const [x, z] of [[x1, inset], [x1, -depth], [x0, -depth], [x0, inset]]) ring.push([f.ox + f.ux * x + f.nx * z, f.oz + f.uz * x + f.nz * z]);
    }
  });
  return ring;
}
