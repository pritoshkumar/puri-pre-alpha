// Planar geometry in the world ground plane. Points are [x, z] in metres.
//
// WINDING: treat (x, z) as an ordinary maths plane. Outer rings have POSITIVE signedArea, holes NEGATIVE.
// For an outer ring, the outward normal of edge p->q with d = q - p is (d.z, -d.x) / |d|.
// Rings are stored open (the first point is not repeated at the end).

/** @typedef {[number, number]} P2 */

/** @param {P2[]} ring */
export function signedArea(ring) {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return sum / 2;
}

/** Returns the ring with the requested winding, reversing a copy when needed. */
export function withWinding(ring, positive = true) {
  return signedArea(ring) >= 0 === positive ? ring : ring.slice().reverse();
}

/** Drop the closing duplicate, repeated points, and collinear/spike points. Returns null if nothing is left. */
export function cleanRing(ring, eps = 0.01) {
  let pts = ring.filter((p, i) => {
    const q = ring[(i + ring.length - 1) % ring.length];
    return i === 0 || Math.hypot(p[0] - q[0], p[1] - q[1]) > eps;
  });
  if (pts.length > 1 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) <= eps) pts = pts.slice(0, -1);
  for (let changed = true; changed && pts.length >= 3; ) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length];
      const b = pts[i];
      const c = pts[(i + 1) % pts.length];
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (len <= eps || Math.abs(cross) / len <= eps) {
        pts.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return pts.length >= 3 && Math.abs(signedArea(pts)) > eps * eps ? pts : null;
}

export function bounds(points) {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of points) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, minZ, maxX, maxZ };
}

export function centroid(ring) {
  const a = signedArea(ring);
  if (Math.abs(a) < 1e-9) {
    const s = ring.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1]], [0, 0]);
    return [s[0] / ring.length, s[1] / ring.length];
  }
  // Relative to the first vertex for precision far from the origin.
  const [ox, oz] = ring[0];
  let cx = 0;
  let cz = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = ring[j][0] - ox;
    const az = ring[j][1] - oz;
    const bx = ring[i][0] - ox;
    const bz = ring[i][1] - oz;
    const c = ax * bz - bx * az;
    cx += (ax + bx) * c;
    cz += (az + bz) * c;
  }
  return [ox + cx / (6 * a), oz + cz / (6 * a)];
}

/** Even-odd test. Points exactly on an edge may fall either way. */
export function pointInRing(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const zi = ring[i][1];
    const zj = ring[j][1];
    if (zi > z !== zj > z && x < ((ring[j][0] - ring[i][0]) * (z - zi)) / (zj - zi) + ring[i][0]) inside = !inside;
  }
  return inside;
}

/** @param {P2[][]} rings [outer, ...holes] */
export function pointInPolygon(x, z, rings) {
  if (!pointInRing(x, z, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) if (pointInRing(x, z, rings[i])) return false;
  return true;
}

export function closestOnSegment(px, pz, a, b) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2)) : 0;
  const x = a[0] + t * dx;
  const z = a[1] + t * dz;
  return { x, z, t, dist: Math.hypot(px - x, pz - z) };
}

/** Closest point on a polyline (or ring when closed). `along` is the distance from its start. */
export function closestOnLine(px, pz, line, closed = false) {
  let best = { x: line[0][0], z: line[0][1], dist: Infinity, index: 0, t: 0, along: 0 };
  let along = 0;
  const count = closed ? line.length : line.length - 1;
  for (let i = 0; i < count; i++) {
    const a = line[i];
    const b = line[(i + 1) % line.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const hit = closestOnSegment(px, pz, a, b);
    if (hit.dist < best.dist) best = { ...hit, index: i, along: along + hit.t * len };
    along += len;
  }
  return best;
}

export function lineLength(line) {
  let sum = 0;
  for (let i = 1; i < line.length; i++) sum += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  return sum;
}

/** Position and unit direction at a distance along a polyline (clamped to its ends). */
export function pointAlong(line, distance) {
  let left = Math.max(0, distance);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= len || i === line.length - 1) {
      const t = len > 0 ? Math.min(1, left / len) : 0;
      return {
        x: a[0] + (b[0] - a[0]) * t,
        z: a[1] + (b[1] - a[1]) * t,
        dx: len > 0 ? (b[0] - a[0]) / len : 1,
        dz: len > 0 ? (b[1] - a[1]) / len : 0,
        index: i - 1,
      };
    }
    left -= len;
  }
  return { x: line[0][0], z: line[0][1], dx: 1, dz: 0, index: 0 };
}

/** Proper or touching intersection of segments ab and cd, or null (parallel segments return null). */
export function segmentIntersection(a, b, c, d) {
  const rx = b[0] - a[0];
  const rz = b[1] - a[1];
  const sx = d[0] - c[0];
  const sz = d[1] - c[1];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u, x: a[0] + t * rx, z: a[1] + t * rz };
}

/** Douglas-Peucker. */
export function simplifyLine(points, tolerance) {
  if (points.length < 3) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop();
    let worst = tolerance;
    let index = -1;
    for (let i = lo + 1; i < hi; i++) {
      const { dist } = closestOnSegment(points[i][0], points[i][1], points[lo], points[hi]);
      if (dist > worst) {
        worst = dist;
        index = i;
      }
    }
    if (index > 0) {
      keep[index] = 1;
      stack.push([lo, index], [index, hi]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Sutherland-Hodgman against an axis-aligned rectangle. Exact for convex rings; concave rings may gain zero-width bridges. */
export function clipRingToRect(ring, { minX, minZ, maxX, maxZ }) {
  const planes = [
    (p) => p[0] - minX,
    (p) => maxX - p[0],
    (p) => p[1] - minZ,
    (p) => maxZ - p[1],
  ];
  let out = ring;
  for (const side of planes) {
    const input = out;
    out = [];
    for (let i = 0, j = input.length - 1; i < input.length; j = i++) {
      const a = input[j];
      const b = input[i];
      const da = side(a);
      const db = side(b);
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      if (db >= 0) out.push(b);
    }
    if (out.length === 0) return [];
  }
  return out;
}

export function convexHull(points) {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const chain = [];
    for (const p of list) {
      while (chain.length >= 2 && cross(chain.at(-2), chain.at(-1), p) <= 0) chain.pop();
      chain.push(p);
    }
    chain.pop();
    return chain;
  };
  return [...half(pts), ...half(pts.reverse())];
}

/**
 * Smallest enclosing rectangle: the usual way to find a building's long axis.
 * @returns {{center: P2, axis: P2, halfLong: number, halfShort: number}} axis is the unit direction of the long side
 */
export function minAreaRect(points) {
  const hull = convexHull(points);
  let best = null;
  for (let i = 0, j = hull.length - 1; i < hull.length; j = i++) {
    const len = Math.hypot(hull[i][0] - hull[j][0], hull[i][1] - hull[j][1]);
    if (len === 0) continue;
    const ux = (hull[i][0] - hull[j][0]) / len;
    const uz = (hull[i][1] - hull[j][1]) / len;
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const [x, z] of hull) {
      const u = x * ux + z * uz;
      const v = -x * uz + z * ux;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const w = maxU - minU;
    const h = maxV - minV;
    if (!best || w * h < best.area) {
      const cu = (minU + maxU) / 2;
      const cv = (minV + maxV) / 2;
      const long = w >= h;
      best = {
        area: w * h,
        center: [cu * ux - cv * uz, cu * uz + cv * ux],
        axis: long ? [ux, uz] : [-uz, ux],
        halfLong: Math.max(w, h) / 2,
        halfShort: Math.min(w, h) / 2,
      };
    }
  }
  if (!best) return null;
  const { area, ...rect } = best;
  return rect;
}
