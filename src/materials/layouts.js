// Laid patterns: courses of blocks, bricks, tiles, flags. All periodic over U x V metres.

import { Rng } from '../shared/rng.js';

/**
 * Courses along v, blocks along u, optionally seen through a small displacement so that edges are not ruler-straight.
 * @param {number} n samples per side
 * @param {number} U
 * @param {number} V
 * @param {Array<{h: number, joints: number[]}>} rows bottom to top; heights add up to V; joints ascending in [0, U)
 * @param {{du: Float32Array, dv: Float32Array, amount: number} | null} [wobble] displacement fields (+/- 1) and metres
 * @returns {{id: Int32Array, ju: Float32Array, jv: Float32Array, lu: Float32Array, lv: Float32Array, count: number,
 *            width: Float32Array, height: Float32Array}}
 *   ju, jv: distance to the nearest vertical and bed joint; lu, lv: position relative to the block centre (metres);
 *   width, height per block
 */
export function masonry(n, U, V, rows, wobble = null) {
  const total = rows.reduce((sum, r) => sum + r.h, 0);
  if (Math.abs(total - V) > 1e-6) throw new Error(`Courses add up to ${total}, not ${V}`);
  const LUT = 2048;
  const rowOf = new Int16Array(LUT);
  const v0 = new Float64Array(rows.length + 1);
  rows.forEach((r, k) => (v0[k + 1] = v0[k] + r.h));
  for (let k = 0, r = 0; k < LUT; k++) {
    while (r < rows.length - 1 && ((k + 0.5) / LUT) * V >= v0[r + 1]) r++;
    rowOf[k] = r;
  }
  const first = [0];
  const blockOf = [];
  const left = [];
  const width = [];
  const height = [];
  rows.forEach(({ h, joints }, r) => {
    const base = first[r];
    const table = new Int16Array(LUT);
    for (let k = 0; k < LUT; k++) {
      const u = ((k + 0.5) / LUT) * U;
      let b = joints.length - 1;
      while (b >= 0 && joints[b] > u) b--;
      table[k] = b < 0 ? joints.length - 1 : b; // left of the first joint lies the last block, wrapped around
    }
    joints.forEach((u, b) => {
      left.push(u);
      width.push(b + 1 < joints.length ? joints[b + 1] - u : joints[0] + U - u);
      height.push(h);
    });
    blockOf.push(table);
    first.push(base + joints.length);
  });

  const count = n * n;
  const id = new Int32Array(count);
  const ju = new Float32Array(count);
  const jv = new Float32Array(count);
  const lu = new Float32Array(count);
  const lv = new Float32Array(count);
  for (let y = 0, i = 0; y < n; y++) {
    for (let x = 0; x < n; x++, i++) {
      let u = ((x + 0.5) / n) * U;
      let v = ((y + 0.5) / n) * V;
      if (wobble) {
        u += wobble.du[i] * wobble.amount;
        v += wobble.dv[i] * wobble.amount;
        u -= Math.floor(u / U) * U;
        v -= Math.floor(v / V) * V;
      }
      let r = rowOf[Math.min(LUT - 1, (v / V) * LUT) | 0];
      if (v < v0[r]) r--;
      else if (v >= v0[r + 1] && r + 1 < rows.length) r++;
      const table = blockOf[r];
      const b = table[Math.min(LUT - 1, (u / U) * LUT) | 0];
      const k = first[r] + b;
      let a = u - left[k];
      // The table is only exact to one of its steps; anything further left belongs to the block that wraps around.
      if (a < 0) a = a > (-2 * U) / LUT ? 0 : a + U;
      const w = width[k];
      const c = v - v0[r];
      const h = height[k];
      id[i] = k;
      ju[i] = Math.max(0, Math.min(a, w - a));
      jv[i] = Math.max(0, Math.min(c, h - c));
      lu[i] = a - w / 2;
      lv[i] = c - h / 2;
    }
  }
  return { id, ju, jv, lu, lv, count: first[rows.length], width: Float32Array.from(width), height: Float32Array.from(height) };
}

/** Distance to the outline of a block with rounded corners, from the two joint distances. */
export function rounded(ju, jv, radius) {
  if (ju >= radius || jv >= radius) return Math.min(ju, jv);
  const a = radius - ju;
  const b = radius - jv;
  return Math.max(0, radius - Math.sqrt(a * a + b * b));
}

/** Regular bond: `perRow` equal blocks, each course shifted by the next entry of `shifts` (share of a block). */
export function bond(U, V, perRow, courses, shifts) {
  const w = U / perRow;
  return Array.from({ length: courses }, (_, r) => {
    const s = shifts[r % shifts.length] * w;
    return { h: V / courses, joints: Array.from({ length: perRow }, (_, b) => (s + b * w) % U).sort((a, b) => a - b) };
  });
}

/** Random ashlar: given course heights, block lengths drawn from [min, max], joints kept apart from the course below. */
export function ashlar(U, heights, min, max, seed) {
  const rng = new Rng(seed, 'ashlar');
  let below = [];
  return heights.map((h) => {
    let best = null;
    for (let attempt = 0; attempt < 24; attempt++) {
      const lengths = [];
      let sum = 0;
      while (sum < U - 1e-9) {
        const l = rng.range(min, max);
        lengths.push(l);
        sum += l;
      }
      // Too long by `sum - U`: scale the whole course, which keeps it periodic.
      const k = U / sum;
      const start = rng.range(0, U);
      let at = start;
      const joints = lengths.map((l) => {
        const u = at % U;
        at += l * k;
        return u;
      });
      const apart = Math.min(Infinity, ...joints.flatMap((u) => below.map((b) => Math.min(Math.abs(u - b), U - Math.abs(u - b)))));
      const squeeze = Math.min(...lengths) * k;
      const score = Math.min(apart, 0.12) + Math.min(squeeze, min) * 0.5;
      if (!best || score > best.score) best = { score, joints };
    }
    below = best.joints;
    return { h, joints: best.joints.slice().sort((a, b) => a - b) };
  });
}
