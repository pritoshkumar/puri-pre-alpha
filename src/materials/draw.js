// Small things laid on top of a surface: blades, leaves, stones, flecks, footprints. Everything wraps at the tile edge.
// Coordinates are in samples; heights in metres. Whatever is higher wins, so overlapping pieces occlude properly.

import { clamp01 } from './fields.js';

/**
 * A tapering blade, straw or needle from (ax, ay) to (bx, by), rounded across its width.
 * @param {import('./surface.js').Surface} s
 * @param {number} z0 height at the start
 * @param {number} z1 height at the end
 * @param {[number, number, number]} color linear
 * @param {{thick?: number, rough?: number, root?: number, cover?: boolean}} [opts] thick: height of the rounding; root: brightness
 *   at the start relative to the end (shaded roots); cover: also write alpha
 */
export function blade(s, ax, ay, bx, by, w0, w1, z0, z1, color, { thick = 0.001, rough = 0.8, root = 1, cover = false } = {}) {
  const { n, height, alpha } = s;
  const vx = bx - ax;
  const vy = by - ay;
  const l2 = vx * vx + vy * vy || 1e-9;
  const reach = Math.max(w0, w1) + 0.5;
  const x0 = Math.floor(Math.min(ax, bx) - reach);
  const x1 = Math.ceil(Math.max(ax, bx) + reach);
  const y0 = Math.floor(Math.min(ay, by) - reach);
  const y1 = Math.ceil(Math.max(ay, by) + reach);
  const l = Math.sqrt(l2);
  for (let y = y0; y <= y1; y++) {
    const row = (((y % n) + n) % n) * n;
    const qy = y + 0.5 - ay;
    for (let x = x0; x <= x1; x++) {
      const qx = x + 0.5 - ax;
      const t = (qx * vx + qy * vy) / l2;
      if (t < 0 || t > 1) continue;
      const d = Math.abs(qx * vy - qy * vx) / l;
      const w = Math.max(0.35, w0 + (w1 - w0) * t);
      const edge = w + 0.5 - d;
      if (edge <= 0) continue;
      const a = edge > 1 ? 1 : edge;
      const i = row + (((x % n) + n) % n);
      const e = Math.min(1, d / w);
      const z = z0 + (z1 - z0) * t + thick * (1 - e * e);
      if (cover) alpha[i] = Math.max(alpha[i], a);
      if (z <= height[i] || a < 0.35) continue;
      const k = root + (1 - root) * t;
      s.mix(i, [color[0] * k, color[1] * k, color[2] * k], a);
      s.rough[i] = rough;
      height[i] = z;
    }
  }
}

/**
 * A leaf lying roughly in the plane: pointed oval with a midrib, side veins and a slight fold.
 * (x, y) is the stalk end, `angle` the direction of the tip, length and width in samples.
 * @param {{z?: number, lift?: number, color: number[], back?: number, vein?: number[], rough?: number, tip?: number,
 *          curl?: number, cover?: boolean, thick?: number}} o tip: 0.5 = widest in the middle, smaller = nearer the stalk
 */
export function leaf(s, x, y, angle, length, width, o) {
  const { n, height, alpha } = s;
  const c = Math.cos(angle);
  const d = Math.sin(angle);
  const reach = length / 2 + width / 2 + 1;
  const mx = x + (c * length) / 2;
  const my = y + (d * length) / 2;
  const { z = 0, lift = 0, color, vein = color, rough = 0.55, tip = 0.42, curl = 0, cover = true, thick = 0.0015 } = o;
  const texel = s.du;
  for (let py = Math.floor(my - reach); py <= my + reach; py++) {
    const row = (((py % n) + n) % n) * n;
    for (let px = Math.floor(mx - reach); px <= mx + reach; px++) {
      const qx = px + 0.5 - x;
      const qy = py + 0.5 - y;
      const along = (qx * c + qy * d) / length;
      if (along < 0 || along > 1) continue;
      let across = -qx * d + qy * c;
      across -= curl * length * along * along; // bend sideways
      // Outline: sqrt-like at the stalk, drawn out at the tip.
      const u = along < tip ? along / tip : (1 - along) / (1 - tip);
      const half = (width / 2) * (along < tip ? Math.sqrt(u * (2 - u)) : u * (1.6 - 0.6 * u));
      const edge = half - Math.abs(across) + 0.5;
      if (edge <= 0) continue;
      const a = edge > 1 ? 1 : edge;
      const i = row + (((px % n) + n) % n);
      if (cover) alpha[i] = Math.max(alpha[i], a);
      const e = Math.abs(across) / (half + 0.5);
      const zz = z + lift * along + thick * (e * 1.6 - e * e); // folded up along the midrib
      if (zz <= height[i] || a < 0.35) continue;
      height[i] = zz;
      const rib = clamp01(1.3 - Math.abs(across) / Math.max(0.8, width * 0.035));
      const side = Math.abs(((along * 9 - e * 1.1 + 20) % 1) - 0.5) < 0.07 + 0.02 / Math.max(texel * 200, 0.2) ? 0.3 * (1 - e) : 0;
      const shade = 0.86 + 0.2 * (across > 0 ? 1 - e * 0.4 : 0.35 + e * 0.35);
      const v = Math.min(1, rib * 0.75 + side);
      s.r[i] = (color[0] + (vein[0] - color[0]) * v) * shade;
      s.g[i] = (color[1] + (vein[1] - color[1]) * v) * shade;
      s.b[i] = (color[2] + (vein[2] - color[2]) * v) * shade;
      s.rough[i] = rough;
    }
  }
}

/** A flat fleck (shell fragment, chip, pebble seen from above): oval, optionally domed. Sizes in samples. */
export function fleck(s, x, y, rx, ry, angle, rise, color, rough = 0.6, k = 1) {
  const { n, height } = s;
  const c = Math.cos(angle);
  const d = Math.sin(angle);
  const reach = Math.max(rx, ry) + 1;
  for (let py = Math.floor(y - reach); py <= y + reach; py++) {
    const row = (((py % n) + n) % n) * n;
    for (let px = Math.floor(x - reach); px <= x + reach; px++) {
      const qx = px + 0.5 - x;
      const qy = py + 0.5 - y;
      const a = (qx * c + qy * d) / rx;
      const b = (-qx * d + qy * c) / ry;
      const q = a * a + b * b;
      const soft = 1 / Math.min(rx, ry);
      if (q > 1 + soft) continue;
      const cover = clamp01((1 + soft - q) / soft) * (Math.min(rx, ry) < 0.6 ? Math.min(rx, ry) / 0.6 : 1);
      const i = row + (((px % n) + n) % n);
      s.mix(i, [color[0] * k, color[1] * k, color[2] * k], cover);
      s.rough[i] += (rough - s.rough[i]) * cover;
      height[i] += rise * Math.sqrt(Math.max(0, 1 - q)) * cover;
    }
  }
}
