// Ear-clipping triangulation of a polygon with holes. Dependency-free, used by both Node and the browser.
//
// Real footprints and merged street surfaces are often only weakly simple: holes touch each other or the outer ring in
// single points or along whole edges. Coordinates alone then cannot tell a zero-width passage from a cut, so all
// decisions are taken on holes shrunk by a few micrometres, where nothing touches; the result uses the true vertices.

import { signedArea, withWinding } from './polygon.js';

const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const samePoint = (a, b) => a[0] === b[0] && a[1] === b[1];

function insideTriangle(p, a, b, c, strictly = false) {
  const u = cross(a, b, p);
  const v = cross(b, c, p);
  const w = cross(c, a, p);
  return strictly ? u > 0 && v > 0 && w > 0 : u >= 0 && v >= 0 && w >= 0;
}

const SHRINK = 1e-5; // metres

/** Move every vertex of a hole (negative winding) slightly into the hole. */
function shrinkHole(ring) {
  const size = ring.length;
  const inward = (a, b) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  };
  return ring.map((q, i) => {
    const r = inward(ring[(i + size - 1) % size], q);
    const s = inward(q, ring[(i + 1) % size]);
    // Mitre join, limited at very sharp corners.
    const k = SHRINK / Math.max(0.1, 1 + r[0] * s[0] + r[1] * s[1]);
    return [q[0] + (r[0] + s[0]) * k, q[1] + (r[1] + s[1]) * k];
  });
}

/**
 * Does target lie in the interior angle at q, where the outline runs prev -> q -> next with its interior on the left?
 * @returns {0 | 1 | 2} 0 no, 1 only on the edge of the angle, 2 properly inside
 */
function facing(prev, q, next, target) {
  const u = cross(prev, q, target);
  const v = cross(q, next, target);
  const convex = cross(prev, q, next) > 0;
  if (convex ? u > 0 && v > 0 : u > 0 || v > 0) return 2;
  return (convex ? u >= 0 && v >= 0 : u >= 0 || v >= 0) ? 1 : 0;
}

/**
 * Join a hole to the outer loop with a two-way bridge (Eberly's construction).
 * `loop` and `hole` are arrays of vertex indices into `pts`.
 */
function bridgeHole(pts, loop, hole) {
  const size = loop.length;
  const at = (i) => pts[loop[(i + size) % size]];

  let start = 0;
  for (let i = 1; i < hole.length; i++) if (pts[hole[i]][0] > pts[hole[start]][0]) start = i;
  const rotated = [...hole.slice(start), ...hole.slice(0, start)];
  const m = pts[rotated[0]];

  // Closest outer edge hit by the ray from m towards +x. The interior lies to the left of every loop edge, so only
  // edges running towards +z can be seen from m.
  let hitX = Infinity;
  let bridge = -1;
  for (let i = 0; i < size; i++) {
    const a = at(i);
    const b = at(i + 1);
    if (a[1] >= b[1] || a[1] > m[1] || b[1] < m[1]) continue;
    const x = a[0] + ((m[1] - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
    if (x >= m[0] && x < hitX) {
      hitX = x;
      // A hit exactly on a vertex sees that vertex itself; otherwise try the end of the edge that lies further out.
      if (a[1] === m[1]) bridge = i;
      else if (b[1] === m[1]) bridge = (i + 1) % size;
      else bridge = a[0] > b[0] ? i : (i + 1) % size;
    }
  }
  if (bridge < 0) return null; // The hole is not inside the outer ring.

  // A reflex vertex inside triangle (m, hit, bridge) would block the bridge; take the one closest to the ray.
  const hit = [hitX, m[1]];
  const p = at(bridge);
  if (!samePoint(hit, p)) {
    const tri = cross(m, hit, p) > 0 ? [m, hit, p] : [m, p, hit];
    let bestAngle = Infinity;
    let bestDist = Infinity;
    for (let i = 0; i < size; i++) {
      const q = at(i);
      if (samePoint(q, p) || q[0] < m[0] || cross(at(i - 1), q, at(i + 1)) > 0 || !insideTriangle(q, ...tri)) continue;
      const angle = Math.abs(Math.atan2(q[1] - m[1], q[0] - m[0]));
      const dist = Math.hypot(q[0] - m[0], q[1] - m[1]);
      if (angle < bestAngle || (angle === bestAngle && dist < bestDist)) {
        bestAngle = angle;
        bestDist = dist;
        bridge = i;
      }
    }
  }

  // Earlier bridges may have used that point already, so the outline visits it several times. Connect to the visit
  // whose interior side faces the hole.
  const target = at(bridge);
  let bestFacing = -1;
  for (let i = 0; i < size; i++) {
    if (!samePoint(at(i), target)) continue;
    const score = facing(at(i - 1), at(i), at(i + 1), m);
    if (score > bestFacing) {
      bestFacing = score;
      bridge = i;
    }
  }
  return [...loop.slice(0, bridge + 1), ...rotated, rotated[0], ...loop.slice(bridge)];
}

/**
 * @param {Array<Array<[number, number]>>} rings [outer, ...holes]; any winding
 * @returns {{points: Array<[number, number]>, indices: number[], areaError: number}}
 *   Triangles have positive signed area in the (x, z) plane. Holes may touch each other and the outer ring.
 *   areaError is |sum(triangles) - polygon| / polygon: anything above ~1e-6 means the input crosses itself or a hole
 *   pokes out of its outer ring, and the triangles must not be shown as if they were that polygon.
 */
export function triangulate(rings) {
  const outer = withWinding(rings[0], true);
  const points = outer.slice();
  const work = outer.slice(); // the same vertices with shrunken holes, for every geometric decision
  let loop = outer.map((_, i) => i);
  let area = signedArea(outer);

  const maxX = (ring) => ring.reduce((m, p) => Math.max(m, p[0]), -Infinity);
  const holes = rings
    .slice(1)
    .filter((h) => h.length >= 3)
    .map((h) => withWinding(h, false))
    .sort((a, b) => maxX(b) - maxX(a));
  for (const hole of holes) {
    const base = points.length;
    points.push(...hole);
    work.push(...shrinkHole(hole));
    const merged = bridgeHole(work, loop, hole.map((_, i) => base + i));
    if (merged) loop = merged;
    area += signedArea(hole);
  }

  const indices = [];
  let covered = 0;
  for (const [a, b, c] of clipEars(work, loop)) {
    const twice = cross(points[a], points[b], points[c]);
    if (Math.abs(twice) <= 1e-9) continue; // only existed because of the shrinking
    covered += Math.abs(twice) / 2;
    indices.push(a, b, c);
  }
  return { points, indices, areaError: area > 0 ? Math.abs(covered - area) / area : 0 };
}

function clipEars(points, loop) {
  const count = loop.length;
  const next = loop.map((_, i) => (i + 1) % count);
  const prev = loop.map((_, i) => (i + count - 1) % count);
  const alive = new Uint8Array(count).fill(1);
  const at = (i) => points[loop[i]];
  const turn = (i) => cross(at(prev[i]), at(i), at(next[i]));
  let remaining = count;

  // Vertices that are not strictly convex; only these can lie inside a candidate ear.
  const blockers = new Set();
  const classify = (i) => {
    if (turn(i) <= 0) blockers.add(i);
    else blockers.delete(i);
  };
  for (let i = 0; i < count; i++) classify(i);

  /** A repeated point, or the tip of an out-and-back spike: encloses nothing, but would later pass for an ear. */
  const isFold = (i) => {
    const a = at(prev[i]);
    const b = at(i);
    const c = at(next[i]);
    if (samePoint(a, b) || samePoint(b, c)) return true;
    return cross(a, b, c) === 0 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0;
  };

  /** Unlink vertex i and then any folds this leaves behind. Returns a vertex that is still in the loop. */
  const unlink = (i) => {
    const pending = [i];
    let survivor = i;
    while (pending.length && remaining > 3) {
      const v = pending.pop();
      if (!alive[v] || (v !== i && !isFold(v))) continue;
      const p = prev[v];
      const q = next[v];
      next[p] = q;
      prev[q] = p;
      alive[v] = 0;
      blockers.delete(v);
      classify(p);
      classify(q);
      remaining--;
      survivor = q;
      pending.push(p, q);
    }
    return survivor;
  };

  /** @param {boolean} allowContact accept other vertices lying exactly on the outline of the ear */
  const isEar = (i, allowContact) => {
    if (blockers.has(i)) return false;
    const a = at(prev[i]);
    const b = at(i);
    const c = at(next[i]);
    const intoCorner = (q) => cross(a, b, q) > 0 && cross(b, c, q) > 0;
    for (const r of blockers) {
      const p = at(r);
      if (samePoint(p, b)) {
        // Another visit to this corner must not run into the ear: it could leave again through the diagonal without
        // any vertex ever being inside.
        if (intoCorner(at(prev[r])) || intoCorner(at(next[r]))) return false;
      } else if (!samePoint(p, a) && !samePoint(p, c) && insideTriangle(p, a, b, c, allowContact)) return false;
    }
    return true;
  };

  for (let i = 0; i < count && remaining > 3; i++) if (alive[i] && isFold(i)) unlink(i);

  const triangles = [];
  const emit = (i) => {
    if (turn(i) !== 0) triangles.push([loop[prev[i]], loop[i], loop[next[i]]]);
  };
  let cursor = alive.indexOf(1);
  let sinceLastEar = 0;
  while (remaining > 3) {
    // Clean ears first; after a full lap without one, ears that another vertex touches; then collinear vertices,
    // which are kept for as long as possible because dropping one that a neighbouring polygon also uses would open
    // a T-junction crack once the surface is draped. A fourth lap means the input intersects itself: clip
    // regardless and let areaError report the damage.
    const laps = sinceLastEar / remaining;
    if (isEar(cursor, laps >= 1) || (laps >= 2 && turn(cursor) === 0) || laps >= 3) {
      emit(cursor);
      sinceLastEar = 0;
      cursor = next[unlink(cursor)]; // Skipping one vertex avoids long sliver fans.
    } else {
      cursor = next[cursor];
      sinceLastEar++;
    }
  }
  emit(cursor);
  return triangles;
}
