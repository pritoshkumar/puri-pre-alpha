// Cutting and triangulating flat polygons, fast enough for thousands of small pieces per tile.
//
// A region is a list of loops, outer loops with positive and holes with negative signed area (polygon.js winding). A loop is
// a flat array [x, z, tag, x, z, tag, ...]; the tag describes the edge that STARTS at that vertex and survives cutting, so
// a piece still knows which of its edges stand against a wall or a kerb. Edges made by a cut have tag CUT.

export const CUT = 0;
const ON_LINE = 4e-4; // m: vertices this close to a cutting line count as lying on it
const SAME = 1e-7;
const TOUCH = 6e-4; // m: a little more than ON_LINE, see clipEars

const push = (loop, x, z, tag) => {
  const n = loop.length;
  if (n && Math.abs(loop[n - 3] - x) < SAME && Math.abs(loop[n - 2] - z) < SAME) loop[n - 1] = tag;
  else loop.push(x, z, tag);
};

function finish(loop, list) {
  const n = loop.length;
  if (n >= 6 && Math.abs(loop[0] - loop[n - 3]) < SAME && Math.abs(loop[1] - loop[n - 2]) < SAME) loop.length = n - 3;
  if (loop.length >= 9) list.push(loop);
}

/** Crossing of edge p-q with the line; the same point whichever polygon or direction it is computed from. */
function crossing(px, pz, ps, qx, qz, qs, out) {
  if (ps === 0) [out.x, out.z] = [px, pz];
  else if (qs === 0) [out.x, out.z] = [qx, qz];
  else {
    if (px > qx || (px === qx && pz > qz)) [px, pz, ps, qx, qz, qs] = [qx, qz, qs, px, pz, ps];
    const t = ps / (ps - qs);
    out.x = px + (qx - px) * t;
    out.z = pz + (qz - pz) * t;
  }
}

/** Distances of the vertices of the loop at hand from the cutting line; grows as needed. */
let side = new Float64Array(256);

/**
 * Cut a loop whose outline crosses the line exactly twice, on edges i and j: most of all cuts. The part between the two
 * crossings (vertices i + 1 to j) goes to one side, the rest to the other.
 */
function halve(loop, n, i, j, pos, neg) {
  const at = (k) => {
    const m = k + 1 === n ? 0 : k + 1;
    crossing(loop[k * 3], loop[k * 3 + 1], side[k], loop[m * 3], loop[m * 3 + 1], side[m], point);
  };
  at(i);
  const [ax, az] = [point.x, point.z];
  at(j);
  const [bx, bz] = [point.x, point.z];
  const inner = [];
  push(inner, ax, az, loop[i * 3 + 2]);
  for (let k = i + 1; k <= j; k++) push(inner, loop[k * 3], loop[k * 3 + 1], loop[k * 3 + 2]);
  push(inner, bx, bz, CUT);
  const outer = [];
  push(outer, bx, bz, loop[j * 3 + 2]);
  for (let k = j + 1; k < n; k++) push(outer, loop[k * 3], loop[k * 3 + 1], loop[k * 3 + 2]);
  for (let k = 0; k <= i; k++) push(outer, loop[k * 3], loop[k * 3 + 1], loop[k * 3 + 2]);
  push(outer, ax, az, CUT);
  const up = side[j] >= 0;
  finish(inner, up ? pos : neg);
  finish(outer, up ? neg : pos);
}

const near = (dx, dz) => dx < TOUCH && dx > -TOUCH && dz < TOUCH && dz > -TOUCH;

const point = { x: 0, z: 0 };

/**
 * Cut a region along the line a*x + b*z + c = 0, (a, b) of unit length.
 * @param {number[][]} loops
 * @returns {[number[][], number[][]]} the part where a*x + b*z + c >= 0, and the rest
 */
export function split(loops, a, b, c) {
  const pos = [];
  const neg = [];
  let hits = null;
  for (let l = 0; l < loops.length; l++) {
    const loop = loops[l];
    const n = loop.length / 3;
    if (n > side.length) side = new Float64Array(n * 2);
    let above = 0;
    let turns = 0;
    let first = 0;
    let last = 0;
    for (let i = 0; i < n; i++) {
      let s = a * loop[i * 3] + b * loop[i * 3 + 1] + c;
      if (s < ON_LINE && s > -ON_LINE) s = 0;
      side[i] = s;
      if (s >= 0) above++;
      if (i > 0 && s >= 0 !== side[i - 1] >= 0) {
        if (turns++ === 0) first = i - 1;
        last = i - 1;
      }
    }
    if (above === n) {
      pos.push(loop);
      continue;
    }
    if (above === 0) {
      neg.push(loop);
      continue;
    }
    if (side[n - 1] >= 0 !== side[0] >= 0) {
      turns++;
      last = n - 1;
    }
    if (turns === 2 && loops.length === 1) {
      halve(loop, n, first, last, pos, neg);
      break;
    }
    for (let i = 0; i < n; i++) {
      const j = i + 1 === n ? 0 : i + 1;
      if (side[i] >= 0 === side[j] >= 0) continue;
      crossing(loop[i * 3], loop[i * 3 + 1], side[i], loop[j * 3], loop[j * 3 + 1], side[j], point);
      (hits ??= []).push({ loop, edge: i, enters: side[j] >= 0, x: point.x, z: point.z, t: a * point.z - b * point.x, used: 0 });
    }
  }
  if (!hits) return [pos, neg];
  // Walking along (-b, a), the line enters the region at every even crossing, where a loop goes from the negative to the
  // positive side, and leaves it at the odd one after it.
  if (hits.length === 2) {
    if (!hits[0].enters) hits.reverse();
  } else {
    hits.sort((p, q) => p.t - q.t);
    for (let k = 0; k < hits.length; k++) {
      if (hits[k].enters === (k % 2 === 0)) continue;
      let m = k + 1;
      while (m < hits.length && hits[m].enters !== (k % 2 === 0)) m++;
      if (m < hits.length) hits.splice(k, 0, ...hits.splice(m, 1));
    }
  }
  const byLoop = new Map();
  hits.forEach((h, k) => {
    h.index = k;
    let list = byLoop.get(h.loop);
    if (!list) byLoop.set(h.loop, (list = []));
    list.push(h);
  });
  for (const list of byLoop.values()) {
    list.sort((p, q) => p.edge - q.edge);
    list.forEach((h, k) => {
      h.next = list[(k + 1) % list.length]; // where the loop crosses the line again
    });
  }
  for (const start of hits) {
    if (start.used) continue;
    const out = [];
    let h = start;
    for (let guard = 0; guard <= hits.length && !h.used; guard++) {
      h.used = 1;
      const { loop, next } = h;
      const n = loop.length / 3;
      push(out, h.x, h.z, loop[h.edge * 3 + 2]);
      for (let i = (h.edge + 1) % n; ; i = (i + 1) % n) {
        push(out, loop[i * 3], loop[i * 3 + 1], loop[i * 3 + 2]);
        if (i === next.edge) break;
      }
      push(out, next.x, next.z, CUT);
      h = hits[start.enters ? next.index - 1 : next.index + 1];
      if (!h) break;
    }
    finish(out, start.enters ? pos : neg);
  }
  return [pos, neg];
}

export function loopArea(loop) {
  const n = loop.length;
  const ox = loop[0];
  const oz = loop[1];
  let sum = 0;
  for (let i = 3; i + 3 < n; i += 3) sum += (loop[i] - ox) * (loop[i + 4] - oz) - (loop[i + 3] - ox) * (loop[i + 1] - oz);
  return sum / 2;
}

export function regionArea(loops) {
  let sum = 0;
  for (const loop of loops) sum += loopArea(loop);
  return sum;
}

export function regionBox(loops, box = { minX: 0, minZ: 0, maxX: 0, maxZ: 0 }) {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i += 3) {
      const x = loop[i];
      const z = loop[i + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }
  box.minX = minX;
  box.minZ = minZ;
  box.maxX = maxX;
  box.maxZ = maxZ;
  return box;
}

/**
 * Cut a convex polygon out of a region.
 * @param {Array<[number, number]>} convex positive winding
 * @param {number[][][]} outside receives the pieces around it
 * @returns {number[][]} the part inside
 */
export function carve(loops, convex, outside) {
  let rest = loops;
  for (let i = 0; i < convex.length && rest.length; i++) {
    const [px, pz] = convex[i];
    const [qx, qz] = convex[(i + 1) % convex.length];
    const l = Math.hypot(qx - px, qz - pz);
    if (l < 1e-6) continue;
    // Inner side of a positively wound edge: left of its direction, (-dz, dx).
    const a = -(qz - pz) / l;
    const b = (qx - px) / l;
    const [inside, out] = split(rest, a, b, -(a * px + b * pz));
    if (out.length) outside.push(out);
    rest = inside;
  }
  return rest;
}

// --- triangulation ------------------------------------------------------------------------------------------------

export function insideLoop(x, z, loop) {
  let inside = false;
  const n = loop.length;
  for (let i = 0, j = n - 3; i < n; j = i, i += 3) {
    const zi = loop[i + 1];
    const zj = loop[j + 1];
    if (zi > z !== zj > z && x < ((loop[j] - loop[i]) * (z - zi)) / (zj - zi) + loop[i]) inside = !inside;
  }
  return inside;
}

/**
 * Distance from a point to the nearest edge, or -1 outside the region. Edges where only the grid divides the ground count too:
 * nobody here knows what lies behind them.
 */
export function clearance(loops, x, z) {
  let inside = false;
  let least = Infinity;
  for (const loop of loops) {
    if (insideLoop(x, z, loop)) inside = !inside;
    const n = loop.length;
    for (let i = 0; i < n; i += 3) {
      const j = i + 3 === n ? 0 : i + 3;
      const [dx, dz] = [loop[j] - loop[i], loop[j + 1] - loop[i + 1]];
      const [px, pz] = [x - loop[i], z - loop[i + 1]];
      const t = Math.min(1, Math.max(0, (px * dx + pz * dz) / (dx * dx + dz * dz || 1)));
      least = Math.min(least, (px - dx * t) ** 2 + (pz - dz * t) ** 2);
    }
  }
  return inside ? Math.sqrt(least) : -1;
}

/**
 * An irregular convex outline for carve(): points on an ellipse with half axes a and b, turned by `turn`, at uneven distances.
 * @param {(i: number) => number} pick 0..1 for each point
 */
export function blob(x, z, a, b, turn, pick, n = 10) {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return Array.from({ length: n }, (_, i) => {
    const w = ((i + 0.7 * pick(i)) / n) * Math.PI * 2;
    const [p, q] = [Math.cos(w) * a, Math.sin(w) * b];
    return [x + p * c - q * s, z + p * s + q * c];
  });
}

/** Join holes to their outer loop by a pair of coincident edges, so that ear clipping only ever sees simple chains. */
function bridge(outer, holes) {
  if (holes.length === 0) return outer;
  const right = (h) => {
    let best = 0;
    for (let i = 3; i < h.length; i += 3) if (h[i] > h[best]) best = i;
    return best;
  };
  const list = holes.map((h) => ({ h, m: right(h) })).sort((p, q) => q.h[q.m] - p.h[p.m] || p.h[p.m + 1] - q.h[q.m + 1]);
  let chain = outer.slice();
  for (const { h, m } of list) {
    const mx = h[m];
    const mz = h[m + 1];
    // Nearest edge to the right of the hole's rightmost vertex, then the visible vertex with the smallest angle.
    let hitX = Infinity;
    let pick = -1;
    const n = chain.length;
    for (let i = 0; i < n; i += 3) {
      const j = (i + 3) % n;
      const z0 = chain[i + 1];
      const z1 = chain[j + 1];
      if (z0 > mz === z1 > mz && z0 !== mz && z1 !== mz) continue;
      if (z0 === z1) continue;
      const t = (mz - z0) / (z1 - z0);
      if (t < 0 || t > 1) continue;
      const x = chain[i] + (chain[j] - chain[i]) * t;
      if (x < mx - 1e-9 || x >= hitX) continue;
      if (z1 <= z0) continue; // interior lies to the left of an edge: only edges running towards +z face the hole
      hitX = x;
      pick = chain[i] > chain[j] ? i : j;
    }
    if (pick < 0) continue; // cannot happen for a hole inside its loop
    const [px, pz] = [chain[pick], chain[pick + 1]];
    let bestTan = Infinity;
    let best = pick;
    const cross = (ax, az, bx, bz, cx, cz) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    for (let i = 0; i < n; i += 3) {
      const x = chain[i];
      const z = chain[i + 1];
      if (x < mx || x > Math.max(px, hitX)) continue;
      const s = pz > mz ? 1 : -1;
      // Inside the triangle hole vertex, hit point, candidate?
      if (cross(mx, mz, hitX, mz, x, z) * s < 0 || cross(hitX, mz, px, pz, x, z) * s < 0 || cross(px, pz, mx, mz, x, z) * s < 0) continue;
      const tan = Math.abs(z - mz) / Math.max(1e-12, x - mx);
      if (tan > bestTan + 1e-12) continue;
      // Of coincident vertices (earlier bridges) take the one whose interior angle contains the hole.
      const a = (i + n - 3) % n;
      const c = (i + 3) % n;
      const convex = cross(chain[a], chain[a + 1], x, z, chain[c], chain[c + 1]) >= 0;
      const l = cross(chain[a], chain[a + 1], x, z, mx, mz) >= 0;
      const r = cross(x, z, chain[c], chain[c + 1], mx, mz) >= 0;
      if (convex ? !(l && r) : !(l || r)) continue;
      if (tan < bestTan - 1e-12 || x < chain[best]) {
        bestTan = tan;
        best = i;
      }
    }
    const spliced = chain.slice(0, best + 3);
    for (let k = 0; k <= h.length; k += 3) {
      const i = (m + k) % h.length;
      spliced.push(h[i], h[i + 1], h[i + 2]);
    }
    spliced.push(chain[best], chain[best + 1], chain[best + 2]);
    for (let i = best + 3; i < n; i++) spliced.push(chain[i]);
    chain = spliced;
  }
  return chain;
}

/** Two vertices of a loop at the same place, as vertex numbers i < j, or null. */
function pinch(loop) {
  const n = loop.length / 3;
  if (n < 5) return null;
  if (n <= 40) {
    for (let i = 0; i + 2 < n; i++) {
      for (let j = i + 2; j < n; j++) {
        if (near(loop[i * 3] - loop[j * 3], loop[i * 3 + 1] - loop[j * 3 + 1]) && !(i === 0 && j === n - 1)) return [i, j];
      }
    }
    return null;
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => loop[i * 3] - loop[j * 3]);
  for (let k = 0; k < n; k++) {
    for (let m = k + 1; m < n && loop[order[m] * 3] - loop[order[k] * 3] < TOUCH; m++) {
      const [i, j] = order[k] < order[m] ? [order[k], order[m]] : [order[m], order[k]];
      if (near(0, loop[i * 3 + 1] - loop[j * 3 + 1]) && j - i > 1 && !(i === 0 && j === n - 1)) return [i, j];
    }
  }
  return null;
}

/** Take a loop that passes the same point twice apart, so that every part is simple. */
function lobes(loop, list) {
  const at = pinch(loop);
  if (!at) list.push(loop);
  else {
    const [i, j] = at;
    lobes(loop.slice(i * 3, j * 3), list);
    lobes([...loop.slice(j * 3), ...loop.slice(0, i * 3)], list);
  }
}

/**
 * Triangulate a region.
 * @param {(chain: number[], triangles: number[]) => void} emit called per connected piece: vertices as a loop array, triangles
 *   as vertex numbers with positive winding in the (x, z) plane
 */
export function triangulateRegion(loops, emit, minArea = 1e-6) {
  let simple = loops;
  if (loops.length > 1 || pinch(loops[0])) {
    simple = [];
    for (const loop of loops) lobes(loop, simple);
  }
  if (simple.length === 1) {
    if (loopArea(simple[0]) > minArea) emit(simple[0], clipEars(simple[0]));
    return;
  }
  const outers = [];
  const holes = [];
  for (const loop of simple) {
    const area = loopArea(loop);
    if (area > minArea) outers.push({ loop, area, holes: [] });
    else if (area < -minArea) holes.push(loop);
  }
  outers.sort((p, q) => p.area - q.area);
  for (const hole of holes) {
    const home = outers.find(({ loop }) => insideLoop((hole[0] + hole[3]) / 2, (hole[1] + hole[4]) / 2, loop) && insideLoop(hole[0], hole[1], loop))
      ?? outers.find(({ loop }) => insideLoop(hole[0], hole[1], loop)) ?? outers.at(-1);
    home?.holes.push(hole);
  }
  for (const o of outers) {
    const chain = bridge(o.loop, o.holes);
    emit(chain, clipEars(chain));
  }
}

/** Ear clipping. Convex quads and triangles, by far the most frequent pieces, are answered directly. */
function clipEars(p) {
  const n = p.length / 3;
  const cross = (i, j, k) => (p[j * 3] - p[i * 3]) * (p[k * 3 + 1] - p[i * 3 + 1]) - (p[j * 3 + 1] - p[i * 3 + 1]) * (p[k * 3] - p[i * 3]);
  if (n === 3) return [0, 1, 2];
  if (n === 4) {
    const [a, b, c, d] = [cross(3, 0, 1), cross(0, 1, 2), cross(1, 2, 3), cross(2, 3, 0)];
    if (a > 0 && b > 0 && c > 0 && d > 0) {
      const e = (p[0] - p[6]) ** 2 + (p[1] - p[7]) ** 2;
      const f = (p[3] - p[9]) ** 2 + (p[4] - p[10]) ** 2;
      return e <= f ? [0, 1, 2, 0, 2, 3] : [0, 1, 3, 1, 2, 3];
    }
  }
  /** @type {number[]} */
  const out = [];
  const next = new Int32Array(n);
  const prev = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    next[i] = (i + 1) % n;
    prev[i] = (i + n - 1) % n;
  }
  const tiny = 1e-9;
  let left = n;
  let i = 0;
  const small = n <= 24; // small polygons can afford a search for the best-shaped ear
  /** Does an edge at vertex v leave between the directions (px, pz) and (qx, qz), counted anticlockwise? */
  const into = (v, px, pz, qx, qz) => {
    for (const w of [prev[v], next[v]]) {
      const dx = p[w * 3] - p[v * 3];
      const dz = p[w * 3 + 1] - p[v * 3 + 1];
      if (px * dz - pz * dx > tiny && dx * qz - dz * qx > tiny) return true;
    }
    return false;
  };
  /**
   * Is a-b-c an ear? `slack` in metres: a vertex that close to the triangle blocks it. Cuts through an existing vertex leave
   * polygons that touch themselves there, so with slack > 0 touching counts; without it only vertices well inside do.
   */
  const isEar = (a, b, c, slack) => {
    const area = cross(a, b, c);
    if (area <= tiny) return false;
    const ax = p[a * 3], az = p[a * 3 + 1], bx = p[b * 3], bz = p[b * 3 + 1], cx = p[c * 3], cz = p[c * 3 + 1];
    const [ux, uz, vx, vz, wx, wz] = [bx - ax, bz - az, cx - bx, cz - bz, ax - cx, az - cz];
    const e = slack > 0 ? -slack * Math.hypot(ux, uz) : tiny;
    const f = slack > 0 ? -slack * Math.hypot(vx, vz) : tiny;
    const g = slack > 0 ? -slack * Math.hypot(wx, wz) : tiny;
    for (let v = next[c]; v !== a; v = next[v]) {
      const x = p[v * 3];
      const z = p[v * 3 + 1];
      // The outline may pass through a corner a second time; then its edges there must not run into the triangle.
      if (near(x - ax, z - az)) {
        if (into(v, ux, uz, -wx, -wz)) return false;
        continue;
      }
      if (near(x - bx, z - bz)) {
        if (into(v, vx, vz, -ux, -uz)) return false;
        continue;
      }
      if (near(x - cx, z - cz)) {
        if (into(v, wx, wz, -vx, -vz)) return false;
        continue;
      }
      if (ux * (z - az) - uz * (x - ax) >= e && vx * (z - bz) - vz * (x - bx) >= f && wx * (z - cz) - wz * (x - cx) >= g) return false;
    }
    return true;
  };
  const remove = (b) => {
    next[prev[b]] = next[b];
    prev[next[b]] = prev[b];
    left--;
  };
  const apart = (a, b) => (p[a * 3] - p[b * 3]) ** 2 + (p[a * 3 + 1] - p[b * 3 + 1]) ** 2;
  const longest = (a, b, c) => Math.max(apart(a, b), apart(c, b), apart(a, c));
  const take = (b) => {
    out.push(prev[b], b, next[b]);
    const after = next[b];
    remove(b);
    return after;
  };
  const best = (slack) => {
    let found = -1;
    let quality = 0;
    for (let k = 0, v = i; k < left; k++, v = next[v]) {
      const q = cross(prev[v], v, next[v]) / longest(prev[v], v, next[v]);
      if (q > quality && isEar(prev[v], v, next[v], slack)) {
        quality = q;
        found = v;
      }
    }
    return found;
  };
  while (left > 3) {
    let ear = -1;
    if (small) ear = best(TOUCH);
    else {
      // Large polygons: the first well-shaped ear, then any proper one.
      for (let pass = 0; pass < 2 && ear < 0; pass++) {
        for (let k = 0, v = i; k < left; k++, v = next[v]) {
          if ((pass === 1 || cross(prev[v], v, next[v]) > 0.02 * longest(prev[v], v, next[v])) && isEar(prev[v], v, next[v], TOUCH)) {
            ear = v;
            break;
          }
        }
      }
    }
    if (ear < 0) ear = best(0);
    if (ear >= 0) {
      i = take(ear);
      if (!small) i = next[i]; // move on, otherwise one vertex collects a fan of slivers
      continue;
    }
    // Only flat corners are left: drop the flattest one, it covers nothing.
    let least = Infinity;
    for (let k = 0, v = i; k < left; k++, v = next[v]) {
      const area = Math.abs(cross(prev[v], v, next[v]));
      if (area < least) {
        least = area;
        ear = v;
      }
    }
    i = next[ear];
    remove(ear);
  }
  if (left === 3) {
    const a = prev[i];
    const c = next[i];
    if (cross(a, i, c) > tiny) out.push(a, i, c);
  }
  return out;
}
