// Cut-out cards of what lies loose on the ground (material `grit`, layout GRIT in src/materials/recipes_litter.js): sand and
// gravel that thin out from an edge, cracks and the bitumen in them, leaves, petals, straw, paper. Only close by (level 0).
// All MODELLED.
//
// Cards float LOW to HIGH above their surface, never in its plane, and cast no height of their own: nobody stands on them.

import { GRIT } from '../materials/recipes_litter.js';
import { hash, soilTone } from './partition.js';

const LOW = 0.0025; // m above the surface
const HIGH = 0.006;

/** Loose sand is as dark as the trodden soil it comes from (yards.js, `packed` in pavings.js). */
const TONE = 0.88;
const local = [1, 1, 1];

/**
 * A strip of sand or gravel along a chain of points.
 * @param {import('./sheets.js').Sheets} sheets
 * @param {number} lift
 * @param {'sand' | 'gravel'} what
 * @param {Array<{x: number, z: number, dx: number, dz: number, reach: number, u: number, ao: number}>} points
 *   (dx, dz): displacement per metre of reach, away from the edge; u: length along the edge
 * @param {number} [tone] darker when it is wet
 */
export function strip(sheets, lift, what, points, tone = TONE) {
  const { relief } = sheets;
  const sheet = sheets.sheet('grit');
  const { v0, v1 } = GRIT[what];
  sheet.reserve(points.length * 2, (points.length - 1) * 6);
  const base = sheet.count;
  for (const { x, z, dx, dz, reach, u, ao } of points) {
    soilTone(x, z, local);
    for (let k = 0; k < 3; k++) local[k] *= tone;
    const [px, pz] = [x + dx * reach, z + dz * reach];
    // A narrow strip shows only the thin end of the texture: grains keep their size, there are just fewer of them.
    sheet.vertex(x, relief.at(x, z) + lift + HIGH, z, 0, 1, 0, u, Math.max(v0, v1 - reach), local[0], local[1], local[2], ao);
    sheet.vertex(px, relief.at(px, pz) + lift + LOW, pz, 0, 1, 0, u, v1, local[0], local[1], local[2], 1);
  }
  for (let k = 0; k + 1 < points.length; k++) {
    const p = base + k * 2;
    // Next to a sharp corner only one of the diagonals lies inside the quad.
    if (sheet.isUp(p + 2, p + 1, p + 3)) {
      if (sheet.isUp(p, p + 1, p + 2)) sheet.triangle(p, p + 1, p + 2);
      sheet.triangle(p + 2, p + 1, p + 3);
    } else {
      if (sheet.isUp(p, p + 1, p + 3)) sheet.triangle(p, p + 1, p + 3);
      if (sheet.isUp(p, p + 3, p + 2)) sheet.triangle(p, p + 3, p + 2);
    }
  }
}

/** Sand or gravel that lies around a hole or a bare spot with the outline `ring` about (x, z), up to most(x, z) metres wide. */
export function rim(sheets, lift, what, ring, x, z, most) {
  const points = [...ring, ring[0]].map(([px, pz], i) => {
    const l = Math.hypot(px - x, pz - z);
    return { x: px, z: pz, dx: (px - x) / l, dz: (pz - z) / l, reach: most(px, pz) * (0.55 + 0.45 * hash(Math.round(px * 20), Math.round(pz * 20), 176)), u: i * 0.4, ao: 0.9 };
  });
  strip(sheets, lift, what, points.reverse());
}

/**
 * A crack or a band of bitumen along a chain of points.
 * @param {'crack' | 'seam'} what
 * @param {number[][]} points [x, z] each
 * @param {number} k 0..1: where in the texture it starts, and whether it is mirrored
 * @param {{tone?: number, wide?: number, taper?: number}} [look] wide: how much larger than in the texture; taper: width at both
 *   ends as a share of that
 */
export function trace(sheets, lift, what, points, k, { tone = 1, wide = 1, taper = 1 } = {}) {
  const last = points.length - 1;
  if (last < 1) return;
  const { relief } = sheets;
  const { v, half } = GRIT[what];
  const sheet = sheets.sheet('grit');
  sheet.reserve(points.length * 2, last * 6);
  const base = sheet.count;
  const rise = LOW + (HIGH - LOW) * hash(Math.round(points[0][0] * 50), Math.round(points[0][1] * 50), 171);
  const flip = k < 0.5 ? 1 : -1;
  let u = k * 2;
  points.forEach(([x, z], i) => {
    const [[px, pz], [qx, qz]] = [points[Math.max(0, i - 1)], points[Math.min(last, i + 1)]];
    if (i > 0) u += Math.hypot(x - px, z - pz) / wide;
    const w = (half * wide * (i === 0 || i === last ? taper : 1)) / (Math.hypot(qx - px, qz - pz) || 1);
    for (const side of [-1, 1]) {
      const [ex, ez] = [x - (qz - pz) * w * side, z + (qx - px) * w * side];
      sheet.vertex(ex, relief.at(ex, ez) + lift + rise, ez, 0, 1, 0, u, v + half * side * flip, tone, tone, tone, 1);
    }
  });
  for (let p = base; p < base + last * 2; p += 2) {
    if (sheet.isUp(p, p + 3, p + 2)) sheet.triangle(p, p + 3, p + 2);
    if (sheet.isUp(p, p + 1, p + 3)) sheet.triangle(p, p + 1, p + 3);
  }
}

/** A way from a to b that is nowhere quite straight: `parts` + 1 points. @param {(salt: number) => number} q */
export function meander([ax, az], [bx, bz], parts, sway, q) {
  const [dx, dz] = [(bx - ax) / parts, (bz - az) / parts];
  const l = Math.hypot(dx, dz) || 1;
  let off = 0;
  return Array.from({ length: parts + 1 }, (_, i) => {
    const p = [ax + dx * i - (dz / l) * off, az + dz * i + (dx / l) * off];
    off = off * 0.7 + sway * (2 * q(400 + i) - 1);
    return p;
  });
}

/** One thing: see GRIT.things. @param {number} a its direction, @param {number} size 1 = as in the texture, @param {1 | -1} [flip] -1: mirrored */
export function thing(sheets, lift, x, z, which, a, size, tone, flip = 1) {
  const { u, v, half } = which;
  card(sheets, lift, x, z, Math.cos(a), Math.sin(a), half * size, half * size, u, v, flip, tone, 1 / size);
}

export const THINGS = Object.freeze(Object.fromEntries([...new Set(GRIT.things.map((t) => t.what))].map((what) => [what, GRIT.things.filter((t) => t.what === what)])));

/** A rectangle around (x, z) with its long axis (ux, uz); its picture is centred on (u, v), `flip` -1 mirrors it. */
function card(sheets, lift, x, z, ux, uz, hx, hz, u, v, flip, tone, scale = 1) {
  const { relief } = sheets;
  const sheet = sheets.sheet('grit');
  sheet.reserve(4, 6);
  const base = sheet.count;
  // One end a little higher than the other, so that cards that overlap do not share a plane.
  const rise = LOW + (HIGH - LOW) * hash(Math.round(x * 50), Math.round(z * 50), 171);
  const put = (a, b) => {
    const [px, pz] = [x + ux * hx * a - uz * hz * b, z + uz * hx * a + ux * hz * b];
    sheet.vertex(px, relief.at(px, pz) + lift + rise + 0.001 * a, pz, 0, 1, 0, u + hx * a * scale, v + hz * b * flip * scale, tone, tone, tone, 1);
  };
  put(-1, -1);
  put(1, -1);
  put(1, 1);
  put(-1, 1);
  sheet.triangle(base, base + 2, base + 1);
  sheet.triangle(base, base + 3, base + 2);
}
