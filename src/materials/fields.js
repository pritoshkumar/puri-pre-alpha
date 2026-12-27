// Periodic scalar fields: the raw material of every procedural texture.
//
// A field is a Float32Array of n * n samples, row-major. Column = +u, row = +v, row 0 is v = 0. Every function wraps
// in both directions, so anything composed from them tiles exactly. Feature counts are given per tile, never per
// pixel, so the same seed gives the same picture at 256, 512 or 1024.

import { Rng } from '../shared/rng.js';

const TAU = Math.PI * 2;

export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export function smooth(lo, hi, x) {
  const t = clamp01((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
}
export const mod = (a, m) => ((a % m) + m) % m;

/** Interpolation tables along one axis: lattice index, next index, fraction and quintic weight for each sample. */
function axisTable(n, cells) {
  const i0 = new Int32Array(n);
  const i1 = new Int32Array(n);
  const f = new Float32Array(n);
  const w = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const p = ((k + 0.5) / n) * cells;
    const i = Math.floor(p);
    const t = p - i;
    i0[k] = i % cells;
    i1[k] = (i + 1) % cells;
    f[k] = t;
    w[k] = t * t * t * (t * (t * 6 - 15) + 10);
  }
  return { i0, i1, f, w };
}

/** The two terms of the noise along one row of its lattice: value(x) = a[x] + b[x] * (distance from the row). */
function latticeRow(n, { i0, i1, f, w }, gx, gy, row, out) {
  const [a, b] = out;
  for (let x = 0; x < n; x++) {
    const p = row + i0[x];
    const q = row + i1[x];
    const k = w[x];
    a[x] = gx[p] * f[x] * (1 - k) + gx[q] * (f[x] - 1) * k;
    b[x] = gy[p] * (1 - k) + gy[q] * k;
  }
  return out;
}

/** Add periodic gradient noise with cu x cv lattice cells per tile; the added range is about +/- amp. */
function addNoise(out, n, cu, cv, seed, amp = 1) {
  const rng = new Rng(seed, cu, cv);
  const gx = new Float32Array(cu * cv);
  const gy = new Float32Array(cu * cv);
  for (let i = 0; i < gx.length; i++) {
    const a = rng.float() * TAU;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  const columns = axisTable(n, cu);
  const rows = cu === cv ? columns : axisTable(n, cv);
  const gain = amp * 1.5;
  // Along one row of the lattice the noise is A(x) + B(x) * fy, so every pixel is a sum of four products.
  let upper = latticeRow(n, columns, gx, gy, rows.i0[0] * cu, [new Float64Array(n), new Float64Array(n)]);
  let lower = latticeRow(n, columns, gx, gy, rows.i1[0] * cu, [new Float64Array(n), new Float64Array(n)]);
  let at = rows.i0[0];
  for (let y = 0, o = 0; y < n; y++) {
    if (rows.i0[y] !== at) {
      at = rows.i0[y];
      [upper, lower] = [lower, latticeRow(n, columns, gx, gy, rows.i1[y] * cu, upper)];
    }
    const fy = rows.f[y];
    const wy = rows.w[y];
    const [a0, b0] = upper;
    const [a1, b1] = lower;
    const ka0 = gain * (1 - wy);
    const kb0 = ka0 * fy;
    const ka1 = gain * wy;
    const kb1 = ka1 * (fy - 1);
    for (let x = 0; x < n; x++, o++) out[o] += ka0 * a0[x] + kb0 * b0[x] + ka1 * a1[x] + kb1 * b1[x];
  }
  return out;
}

export const noise = (n, cu, cv, seed) => addNoise(new Float32Array(n * n), n, cu, cv, seed, 1);

/** Fractal sum of `octaves` noises starting at cu x cv cells, normalised to about +/- 1. Octaves beyond Nyquist are skipped. */
export function fbm(n, cu, cv, octaves, seed, gain = 0.5) {
  const out = new Float32Array(n * n);
  let total = 0;
  for (let k = 0, g = 1; k < octaves; k++, g *= gain) total += g;
  for (let k = 0, g = 1 / total; k < octaves; k++, g *= gain) {
    const fu = cu << k;
    const fv = cv << k;
    if (Math.max(fu, fv) > n / 2) break;
    addNoise(out, n, fu, fv, `${seed}/${k}`, g * 1.35);
  }
  return out;
}

/** Uncorrelated per-sample noise in +/- 1. The only field that depends on n; use it for sub-texel grain. */
export function grain(n, seed) {
  const out = new Float32Array(n * n);
  let s = new Rng(seed, 'grain').seed | 1;
  for (let i = 0; i < out.length; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    out[i] = s / 2147483648;
  }
  return out;
}

/** Box blur, `passes` times (2 is close to a tent, 3 close to a Gaussian). radius in samples. */
export function blur(src, n, radius, passes = 2) {
  const r = Math.max(1, Math.min(Math.round(radius), (n >> 1) - 1));
  const w = 1 / (2 * r + 1);
  const t = new Float32Array(n * n);
  const out = new Float32Array(n * n);
  const sums = new Float64Array(n);
  let from = src;
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < n; y++) {
      const o = y * n;
      let s = 0;
      for (let k = -r; k <= r; k++) s += from[o + (k < 0 ? k + n : k)];
      for (let x = 0; x < n; x++) {
        t[o + x] = s * w;
        const add = x + r + 1;
        const sub = x - r;
        s += from[o + (add < n ? add : add - n)] - from[o + (sub < 0 ? sub + n : sub)];
      }
    }
    sums.fill(0);
    for (let k = -r; k <= r; k++) {
      const o = (k < 0 ? k + n : k) * n;
      for (let x = 0; x < n; x++) sums[x] += t[o + x];
    }
    for (let y = 0; y < n; y++) {
      const o = y * n;
      const add = ((y + r + 1) % n) * n;
      const sub = ((y - r + n) % n) * n;
      for (let x = 0; x < n; x++) {
        out[o + x] = sums[x] * w;
        sums[x] += t[add + x] - t[sub + x];
      }
    }
    from = out;
  }
  return out;
}

/** Bilinear lookup at sample coordinates (x, y), wrapping. */
export function sample(src, n, x, y) {
  const xf = Math.floor(x);
  const yf = Math.floor(y);
  const fx = x - xf;
  const fy = y - yf;
  const x0 = ((xf % n) + n) % n;
  const y0 = (((yf % n) + n) % n) * n;
  const x1 = x0 + 1 === n ? 0 : x0 + 1;
  const y1 = y0 + n === n * n ? 0 : y0 + n;
  const a = src[y0 + x0] + (src[y0 + x1] - src[y0 + x0]) * fx;
  const b = src[y1 + x0] + (src[y1 + x1] - src[y1 + x0]) * fx;
  return a + (b - a) * fy;
}

/** Domain warp: out(p) = src(p + amount * (du, dv)); amount in samples. */
export function warp(src, n, du, dv, amount) {
  const out = new Float32Array(n * n);
  for (let y = 0, o = 0; y < n; y++) {
    for (let x = 0; x < n; x++, o++) out[o] = sample(src, n, x + du[o] * amount, y + dv[o] * amount);
  }
  return out;
}

/**
 * Average along the direction field `angle` (radians, sign irrelevant) over +/- `half` samples: brush marks, fibres, straw.
 * Three passes of three taps with strides growing by three do the work of 27 taps per sample.
 */
export function smear(src, n, angle, half) {
  const count = n * n;
  const mask = n - 1;
  const ux = new Float32Array(count);
  const uy = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    ux[i] = Math.cos(angle[i]);
    uy[i] = Math.sin(angle[i]);
  }
  let from = src;
  for (const share of [1 / 13, 3 / 13, 9 / 13]) {
    const step = Math.max(1, half * share);
    const to = new Float32Array(count);
    for (let y = 0, o = 0; y < n; y++) {
      for (let x = 0; x < n; x++, o++) {
        const dx = ux[o] * step;
        const dy = uy[o] * step;
        // Biased by a multiple of n so that truncation rounds like floor.
        const ax = (x + 0.5 + dx + 4096) & mask;
        const ay = (y + 0.5 + dy + 4096) & mask;
        const bx = (x + 0.5 - dx + 4096) & mask;
        const by = (y + 0.5 - dy + 4096) & mask;
        to[o] = (from[o] + from[ay * n + ax] + from[by * n + bx]) / 3;
      }
    }
    from = to;
  }
  return from;
}

/**
 * Periodic Voronoi cells. Distances are in the units of U and V (metres), so cells stay isotropic on oblong tiles.
 * @returns {{f1: Float32Array, edge: Float32Array, id: Int32Array, px: Float32Array, py: Float32Array, count: number,
 *            dx: Float32Array, dy: Float32Array}}
 *   f1 distance to the nearest site, edge distance to the cell border, id cell index, (dx, dy) offset from the site.
 */
export function cells(n, cu, cv, U, V, seed, jitter = 0.9) {
  const rng = new Rng(seed, cu, cv, 'cells');
  const count = cu * cv;
  const px = new Float32Array(count);
  const py = new Float32Array(count);
  const su = U / cu;
  const sv = V / cv;
  for (let j = 0; j < cv; j++) {
    for (let i = 0; i < cu; i++) {
      px[j * cu + i] = (i + 0.5 + (rng.float() - 0.5) * jitter) * su;
      py[j * cu + i] = (j + 0.5 + (rng.float() - 0.5) * jitter) * sv;
    }
  }
  const f1 = new Float32Array(n * n);
  const edge = new Float32Array(n * n);
  const dx = new Float32Array(n * n);
  const dy = new Float32Array(n * n);
  const id = new Int32Array(n * n);
  const nx = new Float64Array(9);
  const ny = new Float64Array(9);
  const ni = new Int32Array(9);
  for (let j = 0; j < cv; j++) {
    const y0 = Math.ceil((j / cv) * n - 0.5);
    const y1 = Math.ceil(((j + 1) / cv) * n - 0.5);
    for (let i = 0; i < cu; i++) {
      const x0 = Math.ceil((i / cu) * n - 0.5);
      const x1 = Math.ceil(((i + 1) / cu) * n - 0.5);
      let k = 0;
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++, k++) {
          const ii = i + a;
          const jj = j + b;
          const wi = (ii + cu) % cu;
          const wj = (jj + cv) % cv;
          const c = wj * cu + wi;
          ni[k] = c;
          nx[k] = px[c] + (ii - wi) * su;
          ny[k] = py[c] + (jj - wj) * sv;
        }
      }
      for (let y = y0; y < y1; y++) {
        const qy = ((y + 0.5) / n) * V;
        for (let x = x0; x < x1; x++) {
          const qx = ((x + 0.5) / n) * U;
          let d1 = 1e30;
          let d2 = 1e30;
          let a = 0;
          let b = 0;
          for (let m = 0; m < 9; m++) {
            const ex = nx[m] - qx;
            const ey = ny[m] - qy;
            const d = ex * ex + ey * ey;
            if (d < d1) {
              d2 = d1;
              b = a;
              d1 = d;
              a = m;
            } else if (d < d2) {
              d2 = d;
              b = m;
            }
          }
          const o = y * n + x;
          f1[o] = Math.sqrt(d1);
          const sx = nx[b] - nx[a];
          const sy = ny[b] - ny[a];
          edge[o] = (d2 - d1) / (2 * Math.sqrt(sx * sx + sy * sy) + 1e-9);
          id[o] = ni[a];
          dx[o] = qx - nx[a];
          dy[o] = qy - ny[a];
        }
      }
    }
  }
  return { f1, edge, id, px, py, dx, dy, count };
}

/** Uniform random numbers per index, e.g. one tone per stone. */
export function perId(count, seed, lo = 0, hi = 1) {
  const rng = new Rng(seed, count, 'per-id');
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) out[i] = lo + (hi - lo) * rng.float();
  return out;
}

/**
 * Visit the samples within `reach` samples of a point, wrapping. fn(index, dx, dy) gets offsets in samples.
 */
export function around(n, cx, cy, reach, fn) {
  const x0 = Math.floor(cx - reach);
  const x1 = Math.ceil(cx + reach);
  const y0 = Math.floor(cy - reach);
  const y1 = Math.ceil(cy + reach);
  for (let y = y0; y <= y1; y++) {
    const row = (((y % n) + n) % n) * n;
    for (let x = x0; x <= x1; x++) fn(row + (((x % n) + n) % n), x + 0.5 - cx, y + 0.5 - cy);
  }
}

/**
 * Draw a polyline as max(field, profile). Points in samples; width(t) gives the half width in samples along 0..1.
 * profile: 1 on the axis falling to 0 at the half width.
 */
export function stroke(field, n, points, width, value = 1, sharp = 1) {
  const last = points.length - 1;
  for (let s = 0; s < last; s++) {
    const [ax, ay] = points[s];
    const [bx, by] = points[s + 1];
    const vx = bx - ax;
    const vy = by - ay;
    const l2 = vx * vx + vy * vy || 1e-9;
    const w0 = typeof width === 'function' ? width(s / last) : width;
    const w1 = typeof width === 'function' ? width((s + 1) / last) : width;
    const reach = Math.max(w0, w1) + 1;
    const x0 = Math.floor(Math.min(ax, bx) - reach);
    const x1 = Math.ceil(Math.max(ax, bx) + reach);
    const y0 = Math.floor(Math.min(ay, by) - reach);
    const y1 = Math.ceil(Math.max(ay, by) + reach);
    for (let y = y0; y <= y1; y++) {
      const row = (((y % n) + n) % n) * n;
      const qy = y + 0.5 - ay;
      for (let x = x0; x <= x1; x++) {
        const qx = x + 0.5 - ax;
        let t = (qx * vx + qy * vy) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = qx - vx * t;
        const ey = qy - vy * t;
        const w = w0 + (w1 - w0) * t;
        if (w <= 0) continue;
        // Half a sample of softness keeps thin lines from breaking up into dots.
        const d = Math.sqrt(ex * ex + ey * ey);
        const v = value * clamp01((w + 0.5 - d) * sharp) * Math.min(1, w * 2);
        const i = row + (((x % n) + n) % n);
        if (v > field[i]) field[i] = v;
      }
    }
  }
}

/**
 * Meandering crack paths: random walks whose heading wanders around a preferred direction, with side branches.
 * @returns {Array<{points: Array<[number, number]>, width: number}>} in samples
 */
function crackPaths(n, seed, { count, length, heading = null, wander = 0.35, branch = 0.25, width = 1, step = 0.012 }) {
  const rng = new Rng(seed, 'cracks');
  const paths = [];
  const walk = (x, y, dir, len, w, depth) => {
    const points = [[x, y]];
    const steps = Math.max(2, Math.round(len / step));
    let a = dir;
    for (let i = 0; i < steps; i++) {
      a += (rng.float() - 0.5) * wander * 2;
      a += (dir - a) * 0.12;
      const l = step * n * rng.range(0.6, 1.4);
      x += Math.cos(a) * l;
      y += Math.sin(a) * l;
      points.push([x, y]);
      if (depth < 2 && rng.chance(branch * step * 8)) {
        walk(x, y, a + (rng.chance(0.5) ? 1 : -1) * rng.range(0.5, 1.2), len * rng.range(0.15, 0.45), w * 0.6, depth + 1);
      }
    }
    paths.push({ points, width: w });
  };
  for (let i = 0; i < count; i++) {
    const dir = heading === null ? rng.float() * TAU : heading + rng.gaussian(0, 0.25) + (rng.chance(0.5) ? Math.PI : 0);
    walk(rng.float() * n, rng.float() * n, dir, length * rng.range(0.5, 1.3), width * rng.range(0.6, 1.3), 0);
  }
  return paths;
}

/** Crack network as a 0..1 field (1 = crack floor). */
export function cracks(n, seed, opts) {
  const field = new Float32Array(n * n);
  for (const { points, width } of crackPaths(n, seed, opts)) {
    stroke(field, n, points, (t) => width * Math.min(1, 4 * Math.min(t, 1 - t) + 0.15));
  }
  return field;
}
