// Bodies modelled like clay on a skeleton: tubes with changing cross-sections for trunk, neck, head and legs, balls for muscles
// and bones, dents for hollows and ridges, everything run together softly. The surface is where `Form.distance` is zero.
//
// A Clay is described once, in the bind pose. `pose(matrices)` moves every lump with the bones it hangs on and gives a Form that
// can be measured. So a lying animal is modelled lying, with its belly flat on the ground and its legs folded for real, instead
// of being bent out of a standing one, and still has exactly the anatomy of the standing one.

import { clamp, openCurve, vcross, vdot, vlen, vmad, vnorm } from '../people/mathx.js';

/** @typedef {Array<[joint: number, weight: number]>} Influences */

/** Numbers per fine station: centre, tangent, up, side, half width, up, down, exponents. */
const S = 17;
/** Numbers per tube. */
const TUBE = 9;
/** Joints a station or a ball can hang on. */
const HOLD = 4;
/** Softnesses beyond which a lump has no say. */
const REACH = 5;

const holdOf = (weights) => {
  const list = weights.filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, HOLD);
  const sum = list.reduce((s, [, w]) => s + w, 0);
  if (!(sum > 0)) throw new Error('clay: a lump hangs on no joint');
  return list.map(([j, w]) => [j, w / sum]);
};

export class Clay {
  constructor() {
    this.lofts = [];
    this.balls = [];
    this.dents = [];
  }

  /**
   * A tube along a curve.
   * @param {Array<{at: number[], w: number, up: number, down: number, n?: number, m?: number, hold: Influences}>} stations
   *   w: half width sideways; up, down: extent towards `up` and away from it; n, m: squareness of the upper and lower half (2 = round)
   * @param {object} o
   * @param {number[]} o.up      reference direction of `up`
   * @param {number} [o.soft]    metres over which it runs into its neighbours
   * @param {number} [o.step]    metres between the stations in between
   * @param {number[]} [o.cap]   metres by which the ends bulge
   * @param {number} [o.part]    number of the part of the body, for colours and texture coordinates
   */
  loft(stations, { up, soft = 0.012, step = 0.03, cap = [0.01, 0.01], part = 0 }) {
    const along = [0];
    for (let i = 1; i < stations.length; i++) along.push(along[i - 1] + vlen([0, 1, 2].map((d) => stations[i].at[d] - stations[i - 1].at[d])));
    const curve = (get) => openCurve(stations.map((s, i) => [along[i], get(s)]));
    const [cx, cy, cz] = [0, 1, 2].map((d) => curve((s) => s.at[d]));
    const [w, u, dn, n, m] = [curve((s) => s.w), curve((s) => s.up), curve((s) => s.down), curve((s) => s.n ?? 2), curve((s) => s.m ?? s.n ?? 2)];
    const total = along[along.length - 1];
    const count = Math.max(stations.length, Math.ceil(total / step) + 1);
    const fine = [];
    for (let k = 0; k < count; k++) {
      const t = (total * k) / (count - 1);
      let i = 0;
      while (i + 2 < along.length && along[i + 1] < t) i++;
      const f = clamp((t - along[i]) / (along[i + 1] - along[i]), 0, 1);
      const [a, b] = [stations[i], stations[i + 1]];
      const e = 1e-4;
      const tangent = vnorm([cx(t + e) - cx(t - e), cy(t + e) - cy(t - e), cz(t + e) - cz(t - e)]);
      const lift = vnorm(vmad(up, tangent, -vdot(up, tangent)));
      fine.push({
        at: [cx(t), cy(t), cz(t)], tangent, lift, w: w(t), up: u(t), down: dn(t), n: n(t), m: m(t),
        hold: holdOf([...a.hold.map(([j, v]) => [j, v * (1 - f)]), ...b.hold.map(([j, v]) => [j, v * f])].reduce((list, [j, v]) => {
          const same = list.find((l) => l[0] === j);
          if (same) same[1] += v;
          else list.push([j, v]);
          return list;
        }, [])),
      });
    }
    this.lofts.push({ fine, soft, cap, part });
    return this;
  }

  /**
   * An ellipsoid.
   * @param {{at: number[], r: number[], hold: Influences, axes?: number[][], soft?: number, part?: number}} o axes: directions of the three radii
   */
  ball({ at, r, hold, axes, soft = 0.014, part = 0 }) {
    this.balls.push({ at, r, hold: holdOf(hold), axes: axes ?? null, soft, part });
    return this;
  }

  /** The surface is moved inwards by `depth` in the middle of an ellipsoid, outwards where depth is negative. */
  dent({ at, r, hold, axes, depth }) {
    this.dents.push({ at, r, hold: holdOf(hold), axes: axes ?? null, depth });
    return this;
  }

  /**
   * @param {ArrayLike<number> | null} m joint matrices bind -> posed, 12 numbers each; null for the bind pose
   * @param {{floor?: number | null}} [o] floor: nothing reaches below this height
   */
  pose(m = null, { floor = null } = {}) {
    return new Form(this, m, floor);
  }
}

/** Blended matrix of an influence list. */
function matrixFor(m, hold) {
  const out = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const [j, w] of hold) for (let e = 0; e < 12; e++) out[e] += m[j * 12 + e] * w;
  return out;
}
const movePoint = (m, p) => (m ? [0, 4, 8].map((r) => m[r] * p[0] + m[r + 1] * p[1] + m[r + 2] * p[2] + m[r + 3]) : p);
const moveDir = (m, p) => (m ? [0, 4, 8].map((r) => m[r] * p[0] + m[r + 1] * p[1] + m[r + 2] * p[2]) : p);
const UNIT = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

export class Form {
  /** @param {Clay} clay */
  constructor(clay, m, floor) {
    this.clay = clay;
    this.m = m;
    this.floor = floor;
    // --- tubes
    const total = clay.lofts.reduce((s, l) => s + l.fine.length, 0);
    this.stations = new Float64Array(total * S);
    this.first = new Int32Array(clay.lofts.length + 1);
    /** Per tube: box round it, softness, caps. */
    this.tube = new Float64Array(clay.lofts.length * TUBE);
    let k = 0;
    clay.lofts.forEach((loft, l) => {
      this.first[l] = k;
      const placed = loft.fine.map((s) => {
        const b = m ? matrixFor(m, s.hold) : null;
        const tangent = vnorm(moveDir(b, s.tangent));
        const raw = moveDir(b, s.lift);
        const lift = vnorm(vmad(raw, tangent, -vdot(raw, tangent)));
        // A joint that swells or shrinks its flesh does so here, too.
        const side = vcross(lift, tangent);
        const wide = b ? vlen(moveDir(b, vcross(s.lift, s.tangent))) : 1;
        const tall = b ? vlen(raw) : 1;
        return { at: movePoint(b, s.at), tangent, lift, side, w: s.w * wide, up: s.up * tall, down: s.down * tall, n: s.n, m: s.m };
      });
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      const cap = Math.max(...loft.cap);
      for (const s of placed) {
        for (let d = 0; d < 3; d++) {
          const r = Math.max(Math.abs(s.side[d]) * s.w, Math.abs(s.lift[d]) * Math.max(s.up, s.down), Math.hypot(s.side[d] * s.w, s.lift[d] * Math.max(s.up, s.down)) * 1.06) + cap;
          lo[d] = Math.min(lo[d], s.at[d] - r);
          hi[d] = Math.max(hi[d], s.at[d] + r);
        }
        this.stations.set([...s.at, ...s.tangent, ...s.lift, ...s.side, s.w, s.up, s.down, s.n, s.m], k * S);
        k++;
      }
      this.tube.set([...lo, ...hi, loft.soft, ...loft.cap], l * TUBE);
    });
    this.first[clay.lofts.length] = k;
    // --- balls and dents: centre, matrix into the unit ball, then softness and radius or depth
    const lump = (o, last) => {
      const b = m ? matrixFor(m, o.hold) : null;
      const c = movePoint(b, o.at);
      const axes = (o.axes ?? UNIT).map((a) => moveDir(b, a));
      return [...c, ...axes.flatMap((a, i) => { const l = vlen(a); return a.map((v) => v / l / (o.r[i] * l)); }), ...last(axes.map((a, i) => o.r[i] * vlen(a)))];
    };
    this.balls = Float64Array.from(clay.balls.flatMap((o) => lump(o, (r) => [o.soft, Math.max(...r), Math.min(...r)])));
    this.dents = Float64Array.from(clay.dents.flatMap((o) => lump(o, (r) => [o.depth, Math.max(...r), 0])));
    this.count = clay.lofts.length + clay.balls.length;
    this.near = new Float64Array(this.count);
    this.soft = new Float64Array(this.count);
    this.which = new Int32Array(this.count);
    this.segment = new Int32Array(clay.lofts.length);
    this.share = new Float64Array(clay.lofts.length);
  }

  /** Distance to tube l, along the ray from its middle. Remembers where on the tube that is. */
  #tube(l, x, y, z) {
    const { stations: a, tube } = this;
    const from = this.first[l];
    const to = this.first[l + 1] - 1;
    let best = Infinity;
    let o = from * S;
    let s0 = (x - a[o]) * a[o + 3] + (y - a[o + 1]) * a[o + 4] + (z - a[o + 2]) * a[o + 5];
    for (let i = from; i < to; i++, o += S) {
      const q = o + S;
      const s1 = (x - a[q]) * a[q + 3] + (y - a[q + 1]) * a[q + 4] + (z - a[q + 2]) * a[q + 5];
      let t;
      let beyond = 0;
      if (s0 >= 0) {
        if (s1 <= 0) t = s0 - s1 > 1e-12 ? s0 / (s0 - s1) : 0;
        else if (i === to - 1) {
          t = 1;
          beyond = s1 / tube[l * TUBE + 8];
        } else {
          s0 = s1;
          continue;
        }
      } else if (i === from) {
        t = 0;
        beyond = -s0 / tube[l * TUBE + 7];
      } else {
        s0 = s1;
        continue;
      }
      const r = 1 - t;
      const px = x - a[o] * r - a[q] * t;
      const py = y - a[o + 1] * r - a[q + 1] * t;
      const pz = z - a[o + 2] * r - a[q + 2] * t;
      const across = px * (a[o + 9] * r + a[q + 9] * t) + py * (a[o + 10] * r + a[q + 10] * t) + pz * (a[o + 11] * r + a[q + 11] * t);
      const high = px * (a[o + 6] * r + a[q + 6] * t) + py * (a[o + 7] * r + a[q + 7] * t) + pz * (a[o + 8] * r + a[q + 8] * t);
      const w = a[o + 12] * r + a[q + 12] * t;
      const e = high >= 0 ? 13 : 14;
      const h = a[o + e] * r + a[q + e] * t;
      const n = a[o + e + 2] * r + a[q + e + 2] * t;
      const u = Math.abs(across) / w;
      const v = Math.abs(high) / h;
      let f = n < 2.02 && n > 1.98 ? Math.sqrt(u * u + v * v) : (u ** n + v ** n) ** (1 / n);
      let long = across * across + high * high;
      if (beyond > 0) {
        f = Math.sqrt(f * f + beyond * beyond);
        const d = i === from ? s0 : s1;
        long += d * d;
      }
      long = Math.sqrt(long);
      const d = f > 0.05 ? long - long / f : -Math.min(w, h) * (1 - f);
      if (d < best) {
        best = d;
        this.segment[l] = i;
        this.share[l] = t;
      }
      s0 = s1;
    }
    return best;
  }

  #ball(o, x, y, z) {
    const b = this.balls;
    const dx = x - b[o];
    const dy = y - b[o + 1];
    const dz = z - b[o + 2];
    const u = b[o + 3] * dx + b[o + 4] * dy + b[o + 5] * dz;
    const v = b[o + 6] * dx + b[o + 7] * dy + b[o + 8] * dz;
    const w = b[o + 9] * dx + b[o + 10] * dy + b[o + 11] * dz;
    const f = Math.sqrt(u * u + v * v + w * w);
    if (f < 0.05) return -b[o + 14] * (1 - f);
    const gx = b[o + 3] * u + b[o + 6] * v + b[o + 9] * w;
    const gy = b[o + 4] * u + b[o + 7] * v + b[o + 10] * w;
    const gz = b[o + 5] * u + b[o + 8] * v + b[o + 11] * w;
    return (f * (f - 1)) / Math.sqrt(gx * gx + gy * gy + gz * gz);
  }

  /** Distances to all lumps near enough to matter. @returns how many; this.near, this.soft, this.which hold them */
  #measure(x, y, z) {
    const { tube, balls, near, soft, which } = this;
    const tubes = this.segment.length;
    let count = 0;
    let least = Infinity;
    for (let l = 0; l < tubes; l++) {
      const o = l * TUBE;
      const k = tube[o + 6];
      const reach = least + REACH * k;
      const dx = x < tube[o] ? tube[o] - x : x > tube[o + 3] ? x - tube[o + 3] : 0;
      const dy = y < tube[o + 1] ? tube[o + 1] - y : y > tube[o + 4] ? y - tube[o + 4] : 0;
      const dz = z < tube[o + 2] ? tube[o + 2] - z : z > tube[o + 5] ? z - tube[o + 5] : 0;
      if (dx + dy + dz > 0 && (reach < 0 || dx * dx + dy * dy + dz * dz > reach * reach)) continue;
      const d = this.#tube(l, x, y, z);
      if (d < least) least = d;
      near[count] = d;
      soft[count] = k;
      which[count++] = l;
    }
    for (let o = 0, i = tubes; o < balls.length; o += 15, i++) {
      const dx = x - balls[o];
      const dy = y - balls[o + 1];
      const dz = z - balls[o + 2];
      const k = balls[o + 12];
      const reach = least + REACH * k + balls[o + 13];
      if (reach < 0 || dx * dx + dy * dy + dz * dz > reach * reach) continue;
      const d = this.#ball(o, x, y, z);
      if (d < least) least = d;
      near[count] = d;
      soft[count] = k;
      which[count++] = i;
    }
    this.least = least;
    return count;
  }

  /** Signed distance to the surface, roughly in metres and exactly zero on it; negative inside. */
  distance(x, y, z) {
    const count = this.#measure(x, y, z);
    const { near, soft, least, dents } = this;
    let sum = 0;
    let weighted = 0;
    for (let i = 0; i < count; i++) {
      const e = (near[i] - least) / soft[i];
      if (e > REACH) continue;
      const w = Math.exp(-e);
      sum += w;
      weighted += w * soft[i];
    }
    let d = sum > 1.0001 ? least - (weighted / sum) * Math.log(sum) : least;
    if (d < 0.12) {
      for (let o = 0; o < dents.length; o += 15) {
        const dx = x - dents[o];
        const dy = y - dents[o + 1];
        const dz = z - dents[o + 2];
        const reach = dents[o + 13];
        if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
        const u = dents[o + 3] * dx + dents[o + 4] * dy + dents[o + 5] * dz;
        const v = dents[o + 6] * dx + dents[o + 7] * dy + dents[o + 8] * dz;
        const w = dents[o + 9] * dx + dents[o + 10] * dy + dents[o + 11] * dz;
        const f = 1 - u * u - v * v - w * w;
        if (f > 0) d += dents[o + 12] * f * f;
      }
    }
    if (this.floor !== null) {
      const below = this.floor - y;
      const gap = Math.abs(d - below) / 0.004;
      d = Math.max(d, below) + (gap < 12 ? 0.004 * Math.log(1 + Math.exp(-gap)) : 0);
    }
    return d;
  }

  /** Gradient of the distance, not normalised. */
  slope(x, y, z, e, out) {
    out[0] = (this.distance(x + e, y, z) - this.distance(x - e, y, z)) / (2 * e);
    out[1] = (this.distance(x, y + e, z) - this.distance(x, y - e, z)) / (2 * e);
    out[2] = (this.distance(x, y, z + e) - this.distance(x, y, z - e)) / (2 * e);
    return out;
  }

  /**
   * Which joints flesh at this place hangs on.
   * @param {Float64Array} hold gets the share of every joint, adding up to 1
   * @param {number} soft metres over which neighbouring lumps share it
   * @returns {number} which part of the body it is: that of the nearest lump
   */
  feel(x, y, z, hold, soft = 0.014) {
    const count = this.#measure(x, y, z);
    const { near, which, least, clay } = this;
    const tubes = clay.lofts.length;
    hold.fill(0);
    let part = 0;
    let closest = Infinity;
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const id = which[i];
      const lump = id < tubes ? clay.lofts[id] : clay.balls[id - tubes];
      if (near[i] < closest) {
        closest = near[i];
        part = lump.part;
      }
      const w = Math.exp(-(near[i] - least) / soft);
      if (w < 1e-3) continue;
      sum += w;
      if (id < tubes) {
        const k = this.segment[id] - this.first[id];
        const t = this.share[id];
        for (const [j, v] of lump.fine[k].hold) hold[j] += v * w * (1 - t);
        for (const [j, v] of lump.fine[k + 1].hold) hold[j] += v * w * t;
      } else for (const [j, v] of lump.hold) hold[j] += v * w;
    }
    for (let j = 0; j < hold.length; j++) hold[j] /= sum;
    return part;
  }

  /** Points in the middle of the lumps, from which the surface can be looked for. */
  middles() {
    const out = [];
    for (let l = 0; l + 1 < this.first.length; l++) {
      const o = ((this.first[l] + this.first[l + 1]) >> 1) * S;
      out.push([this.stations[o], this.stations[o + 1], this.stations[o + 2]]);
    }
    for (let o = 0; o < this.balls.length; o += 15) out.push([this.balls[o], this.balls[o + 1], this.balls[o + 2]]);
    return out;
  }

  /** Box round everything. @returns {[number[], number[]]} */
  box() {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    const grow = (c, r) => c.forEach((v, d) => {
      lo[d] = Math.min(lo[d], v - r);
      hi[d] = Math.max(hi[d], v + r);
    });
    for (let o = 0; o < this.stations.length; o += S) grow([...this.stations.subarray(o, o + 3)], Math.max(...this.stations.subarray(o + 12, o + 15)));
    for (let o = 0; o < this.balls.length; o += 15) grow([...this.balls.subarray(o, o + 3)], this.balls[o + 13]);
    return [lo, hi];
  }
}
