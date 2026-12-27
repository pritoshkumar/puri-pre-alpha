// Drivable lines: offsetting a street centre line to the lane, joining lanes by curves, and the speed that suits them.

import { mixAngle, wrap, yawOf } from './frame.js';

const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** The line `offset` metres to the LEFT of the direction of travel (left of (dx, dz) is (dz, -dx)). */
export function offsetLeft(line, offset) {
  const src = line.filter((p, i) => i === 0 || dist(p, line[i - 1]) > 1e-6);
  if (offset === 0 || src.length < 2) return src.map((p) => [...p]);
  const dirs = src.slice(1).map((p, i) => {
    const l = dist(src[i], p);
    return [(p[0] - src[i][0]) / l, (p[1] - src[i][1]) / l];
  });
  let out = src.map((p, i) => {
    const d0 = dirs[Math.max(0, i - 1)];
    const d1 = dirs[Math.min(dirs.length - 1, i)];
    const nx = d0[1] + d1[1];
    const nz = -d0[0] - d1[0];
    const l = Math.hypot(nx, nz);
    if (l < 1e-6) return { p: [p[0] + d1[1] * offset, p[1] - d1[0] * offset], d: d1 };
    const cos = (nx * d1[1] - nz * d1[0]) / l; // of half the bend
    const m = offset / Math.max(0.5, cos);
    return { p: [p[0] + (nx / l) * m, p[1] + (nz / l) * m], d: d1 };
  });
  // On the inside of a bend, pieces shorter than the offset turn round. Merge them away.
  for (let changed = true; changed && out.length > 2; ) {
    changed = false;
    for (let i = 0; i + 1 < out.length; i++) {
      const { p, d } = out[i];
      const q = out[i + 1].p;
      if ((q[0] - p[0]) * d[0] + (q[1] - p[1]) * d[1] > 1e-6) continue;
      const keepFirst = i === 0;
      const keepLast = i + 2 === out.length;
      const point = keepFirst ? p : keepLast ? q : [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      out.splice(i, 2, { p: point, d: out[i + 1].d });
      changed = true;
      break;
    }
  }
  return out.map(({ p }) => p);
}

/** Smooth curve between two poses, without its first point. */
export function curve(from, to, spacing = 0.7) {
  const d = Math.hypot(to.x - from.x, to.z - from.z);
  if (d < 1e-6) return [];
  const h = d * 0.4;
  const p0 = [from.x, from.z];
  const p1 = [from.x + Math.sin(from.yaw) * h, from.z + Math.cos(from.yaw) * h];
  const p2 = [to.x - Math.sin(to.yaw) * h, to.z - Math.cos(to.yaw) * h];
  const p3 = [to.x, to.z];
  const n = Math.max(2, Math.ceil(d / spacing));
  return Array.from({ length: n }, (_, k) => {
    const t = (k + 1) / n;
    const u = 1 - t;
    const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return [0, 1].map((c) => w[0] * p0[c] + w[1] * p1[c] + w[2] * p2[c] + w[3] * p3[c]);
  });
}

/** A polyline with arc length; headings are blended along it so that a vehicle turns instead of snapping. */
export class Path {
  constructor(points) {
    this.points = points.filter((p, i) => i === 0 || dist(p, points[i - 1]) > 1e-4);
    if (this.points.length < 2) throw new Error('a path needs two different points');
    this.cum = [0];
    for (let i = 1; i < this.points.length; i++) this.cum.push(this.cum[i - 1] + dist(this.points[i - 1], this.points[i]));
    const course = this.points.slice(1).map((p, i) => yawOf(p[0] - this.points[i][0], p[1] - this.points[i][1]));
    this.yaws = this.points.map((_, i) => (i === 0 ? course[0] : i === course.length ? course[i - 1] : mixAngle(course[i - 1], course[i], 0.5)));
  }

  get length() {
    return this.cum[this.cum.length - 1];
  }

  /** Pose at distance s, clamped to the ends. */
  at(s) {
    const { points, cum, yaws } = this;
    const d = Math.max(0, Math.min(this.length, s));
    let lo = 0;
    let hi = cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= d) lo = mid;
      else hi = mid;
    }
    const t = (d - cum[lo]) / (cum[hi] - cum[lo]);
    return { x: points[lo][0] + (points[hi][0] - points[lo][0]) * t, z: points[lo][1] + (points[hi][1] - points[lo][1]) * t, yaw: mixAngle(yaws[lo], yaws[hi], t) };
  }

  /** Points from s0 to s1, both ends included. */
  slice(s0, s1) {
    const a = this.at(s0);
    const b = this.at(s1);
    const inner = this.points.filter((_, i) => this.cum[i] > s0 + 1e-6 && this.cum[i] < s1 - 1e-6);
    return [[a.x, a.z], ...inner, [b.x, b.z]];
  }
}

/** Highest suitable speed along a path: caps, bends, and the distances needed to speed up and to stop at its end. */
export class SpeedProfile {
  /**
   * @param {Path} path
   * @param {(s: number) => number} capAt
   * @param {{lateral: number, accel: number, brake: number}} mode
   * @param {number} startSpeed
   */
  constructor(path, capAt, { lateral, accel, brake }, startSpeed = 0) {
    this.step = 0.5;
    const n = Math.max(1, Math.ceil(path.length / this.step));
    this.length = path.length;
    this.step = path.length / n;
    const v = (this.v = new Float64Array(n + 1));
    for (let i = 0; i <= n; i++) {
      const s = i * this.step;
      const bend = Math.abs(wrap(path.at(s + 0.75).yaw - path.at(s - 0.75).yaw)) / 1.5;
      v[i] = Math.min(capAt(s), bend > 1e-6 ? Math.max(0.8, Math.sqrt(lateral / bend)) : Infinity);
    }
    v[n] = 0;
    for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * brake * this.step));
    v[0] = Math.min(v[0], Math.max(startSpeed, 0.3));
    for (let i = 1; i <= n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * accel * this.step));
  }

  at(s) {
    const f = Math.max(0, Math.min(this.length, s)) / this.step;
    const i = Math.min(this.v.length - 2, Math.floor(f));
    return this.v[i] + (this.v[i + 1] - this.v[i]) * (f - i);
  }
}
