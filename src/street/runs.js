// Long things that follow the ground: colliders for fences and walls, and the bars between their posts.

import { prism } from '../shared/colliders.js';

const LEVEL = 0.12; // m of height within which neighbouring panels share a collider

/**
 * One thin prism per stretch of nearly level ground, a little longer than the line, so that pieces that meet leave no gap.
 * @param {{colliders: any[]}} out @param {(s: number) => [number, number]} at place on a straight line
 * @param {number[]} foot height of the ground at evenly spaced places, first and last included
 * @param {number[]} level height from which `height` is measured, at the same places
 */
export function solidLine(out, at, length, foot, level, height, tag, half = 0.05) {
  const n = foot.length - 1;
  for (let i = 0; i < n; ) {
    let [lo, hi, bed] = [Math.min(level[i], level[i + 1]), Math.max(level[i], level[i + 1]), Math.min(foot[i], foot[i + 1])];
    let j = i + 1;
    while (j < n && Math.max(hi, level[j + 1]) - Math.min(lo, level[j + 1]) <= LEVEL) {
      j++;
      [lo, hi, bed] = [Math.min(lo, level[j]), Math.max(hi, level[j]), Math.min(bed, foot[j])];
    }
    const [p, q] = [at((length * i) / n), at((length * j) / n)];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const [ux, uz] = [((q[0] - p[0]) / l) * half, ((q[1] - p[1]) / l) * half];
    out.colliders.push(prism([[p[0] - ux + uz, p[1] - uz - ux], [q[0] + ux + uz, q[1] + uz - ux], [q[0] + ux - uz, q[1] + uz + ux], [p[0] - ux - uz, p[1] - uz + ux]], bed - 0.4, hi + height, tag));
    i = j;
  }
}

/**
 * Flat bar from p at height yp to q at height yq: both sides, the upper edge, and close by the lower one.
 * @param {[number, number]} n half its thickness, pointing to the right of p -> q seen from above with z to the south
 */
export function rail(mb, material, p, yp, q, yq, [nx, nz], half, color, lod) {
  const at = ([x, z], y, side, dy) => [x + nx * side, y + dy * half, z + nz * side];
  mb.quad(material, at(q, yq, 1, -1), at(p, yp, 1, -1), at(p, yp, 1, 1), at(q, yq, 1, 1), { color });
  mb.quad(material, at(p, yp, -1, -1), at(q, yq, -1, -1), at(q, yq, -1, 1), at(p, yp, -1, 1), { color });
  mb.quad(material, at(p, yp, -1, 1), at(q, yq, -1, 1), at(q, yq, 1, 1), at(p, yp, 1, 1), { color });
  if (lod === 0) mb.quad(material, at(p, yp, 1, -1), at(q, yq, 1, -1), at(q, yq, -1, -1), at(p, yp, -1, -1), { color, ao: 0.6 });
}
