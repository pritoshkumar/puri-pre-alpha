// Lines on the ground: cutting them where houses stand, and giving them a thickness.

import { bounds, pointInRing, signedArea } from '../shared/polygon.js';

/** @typedef {[number, number]} P2 */

export function measure(line) {
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  return at;
}

/** Point and direction at a distance along a line that has been measured. */
export function pointAt(line, at, s) {
  let i = 1;
  while (i < line.length - 1 && at[i] < s) i++;
  const len = at[i] - at[i - 1] || 1;
  const t = (s - at[i - 1]) / len;
  const [a, b] = [line[i - 1], line[i]];
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len, i: i - 1 };
}

/** The part of a line from s0 to s1. */
export function part(line, at, s0, s1) {
  const p = pointAt(line, at, s0);
  const q = pointAt(line, at, s1);
  const out = [[p.x, p.z]];
  for (let i = 0; i < line.length; i++) if (at[i] > s0 + 0.02 && at[i] < s1 - 0.02) out.push(line[i]);
  out.push([q.x, q.z]);
  return out;
}

/** Distance of a place from an outline, 0 within it. */
export function apart(x, z, ring) {
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = ring[j][0];
    const az = ring[j][1];
    const bx = ring[i][0];
    const bz = ring[i][1];
    if (bz > z !== az > z && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
    const d = square(x, z, ax, az, bx, bz);
    if (d < best) best = d;
  }
  return inside ? 0 : Math.sqrt(best);
}

/** Square of the distance of a place from a straight piece. */
export function square(x, z, ax, az, bx, bz) {
  const ux = bx - ax;
  const uz = bz - az;
  const l = ux * ux + uz * uz;
  let t = l > 0 ? ((x - ax) * ux + (z - az) * uz) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = ax + ux * t - x;
  const ez = az + uz * t - z;
  return ex * ex + ez * ez;
}

/** An outline with its box, for quick answers. @returns {{ring: P2[], box: any, what: any}} */
export const solid = (ring, what) => ({ ring, box: bounds(ring), what });

/**
 * Where a line runs inside some outlines.
 * @param {P2[]} line @param {number[]} at from measure() @param {Array<{ring: P2[], box: any, what: any}>} solids
 * @returns {Array<{s0: number, s1: number, what: any}>} by s0, may overlap
 */
export function inside(line, at, solids) {
  const out = [];
  const b = bounds(line);
  const cuts = [];
  for (const { ring, box, what } of solids) {
    if (box.minX > b.maxX || box.maxX < b.minX || box.minZ > b.maxZ || box.maxZ < b.minZ) continue;
    let open = -1;
    for (let i = 1; i < line.length; i++) {
      const px = line[i - 1][0];
      const pz = line[i - 1][1];
      const qx = line[i][0];
      const qz = line[i][1];
      if ((px < box.minX && qx < box.minX) || (px > box.maxX && qx > box.maxX) || (pz < box.minZ && qz < box.minZ) || (pz > box.maxZ && qz > box.maxZ)) {
        if (open >= 0) {
          out.push({ s0: open, s1: at[i - 1], what });
          open = -1;
        }
        continue;
      }
      const dx = qx - px;
      const dz = qz - pz;
      cuts.length = 0;
      cuts.push(0, 1);
      for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) {
        const ex = ring[k][0] - ring[j][0];
        const ez = ring[k][1] - ring[j][1];
        const den = dx * ez - dz * ex;
        if (Math.abs(den) < 1e-12) continue;
        const wx = ring[j][0] - px;
        const wz = ring[j][1] - pz;
        const t = (wx * ez - wz * ex) / den;
        const u = (wx * dz - wz * dx) / den;
        if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
      }
      if (cuts.length > 2) cuts.sort((s, t) => s - t);
      const len = at[i] - at[i - 1];
      for (let k = 1; k < cuts.length; k++) {
        if (cuts[k] - cuts[k - 1] < 1e-9) continue;
        const m = (cuts[k] + cuts[k - 1]) / 2;
        const [x, z] = [px + dx * m, pz + dz * m];
        const within = x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ && pointInRing(x, z, ring);
        if (within && open < 0) open = at[i - 1] + cuts[k - 1] * len;
        else if (!within && open >= 0) {
          out.push({ s0: open, s1: at[i - 1] + cuts[k - 1] * len, what });
          open = -1;
        }
      }
    }
    if (open >= 0) out.push({ s0: open, s1: at[at.length - 1], what });
  }
  return out.sort((a, c) => a.s0 - c.s0);
}

/** The stretches of a line that lie within `r` of a place: [{s0, s1, what}] */
export function around(line, at, x, z, r, what = null) {
  const out = [];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const l = at[i] - at[i - 1];
    if (l < 1e-9) continue;
    const m = ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / l;
    const half = r * r - (x - a[0]) ** 2 - (z - a[1]) ** 2 + m * m;
    if (half <= 0) continue;
    const [s0, s1] = [Math.max(0, m - Math.sqrt(half)), Math.min(l, m + Math.sqrt(half))];
    if (s1 > s0) out.push({ s0: at[i - 1] + s0, s1: at[i - 1] + s1, what });
  }
  return out;
}

/** The gaps between some stretches of a line: [{s0, s1, before, after}] with what lies at their ends, null at the ends of the line. */
export function gapsBetween(length, blocked) {
  const out = [];
  let s = 0;
  let before = null;
  for (const b of blocked) {
    if (b.s1 <= s) continue;
    if (b.s0 > s + 1e-6) out.push({ s0: s, s1: b.s0, before, after: b.what });
    s = b.s1;
    before = b.what;
  }
  if (s < length - 1e-6) out.push({ s0: s, s1: length, before, after: null });
  return out;
}

/** An outline grown by a margin, corners mitred. For houses, whose corners are not very sharp. */
export function grow(ring, margin) {
  const n = ring.length;
  const s = signedArea(ring) > 0 ? 1 : -1;
  const out = [];
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [ring[(i + n - 1) % n], ring[i], ring[(i + 1) % n]];
    const [l, m] = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1])];
    if (l < 1e-9 || m < 1e-9) continue;
    const [px, pz, qx, qz] = [((b[1] - a[1]) / l) * s, (-(b[0] - a[0]) / l) * s, ((c[1] - b[1]) / m) * s, (-(c[0] - b[0]) / m) * s];
    const k = 1 + px * qx + pz * qz;
    if (k < 0.3) {
      out.push([b[0] + px * margin, b[1] + pz * margin], [b[0] + qx * margin, b[1] + qz * margin]);
      continue;
    }
    out.push([b[0] + ((px + qx) / k) * margin, b[1] + ((pz + qz) / k) * margin]);
  }
  return out;
}

/**
 * Both edges of a line with a thickness, corners mitred.
 * @param {P2[]} line @param {number} half
 * @returns {{out: P2[], in: P2[]}} the edge on the side (dz, -dx) of its direction, and the other one
 */
export function edgesOf(line, half) {
  const out = [];
  const back = [];
  const n = line.length;
  for (let i = 0; i < n; i++) {
    const a = line[Math.max(0, i - 1)];
    const b = line[i];
    const c = line[Math.min(n - 1, i + 1)];
    let [px, pz] = [b[1] - a[1], a[0] - b[0]];
    let [qx, qz] = [c[1] - b[1], b[0] - c[0]];
    const [l, m] = [Math.hypot(px, pz), Math.hypot(qx, qz)];
    if (l < 1e-9) [px, pz] = [qx / m, qz / m];
    else [px, pz] = [px / l, pz / l];
    if (m < 1e-9) [qx, qz] = [px, pz];
    else [qx, qz] = [qx / m, qz / m];
    // Very sharp corners are cut short.
    const k = Math.max(0.55, 1 + px * qx + pz * qz);
    const [x, z] = [((px + qx) / k) * half, ((pz + qz) / k) * half];
    out.push([b[0] + x, b[1] + z]);
    back.push([b[0] - x, b[1] - z]);
  }
  // Where two corners are closer than the line is wide, its inner edge would run backwards.
  for (const edge of [out, back]) for (let i = 1; i < n; i++) {
    const [p, q] = [edge[i - 1], edge[i]];
    if ((q[0] - p[0]) * (line[i][0] - line[i - 1][0]) + (q[1] - p[1]) * (line[i][1] - line[i - 1][1]) >= 0) continue;
    edge[i - 1] = edge[i] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  }
  return { out, in: back };
}

/** A line without corners that lie closer to another point than a wall can turn. Its ends stay. */
export function turnable(line, least) {
  const out = line.slice();
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < least;
  for (let i = 1; i + 1 < out.length;) {
    if (near(out[i - 1], out[i]) || near(out[i], out[i + 1])) out.splice(i, 1);
    else i++;
  }
  return out;
}
