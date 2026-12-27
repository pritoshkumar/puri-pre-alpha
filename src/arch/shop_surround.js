// The mouth of a shop: cement bands on the piers, the steel channels its rolling shutter runs in, the rolled-up curtain below the
// lintel with the last slats, their bar and handles still in sight, and a stone sill. All MODELLED and the same for every trade.
//
// Nothing here is solid or needs room: it lies inside the opening, before the counter, or at most BAND metres out on the pier.
// It takes no numbers from the dice that place other things, only from a fork of them.

import { D, F, L, R, T, mix, shade } from './pen.js';

/** How far the bands stand out of the wall, and their width; two neighbours share a pier of at least 0.18 m. */
export const BAND = 0.022;
const WIDE = 0.056;
/** Channels in the corners of the opening: narrower than the gap beside the counter. */
const CHANNEL = 0.046;
const WHITE = 0xffffff;

/**
 * Rolled-up shutter with its channels, in the light of the room; instead of the plain box that stood for it.
 * @param {number} c paint of the shutters of this house
 */
export function rolledCurtain(pen, { x0, x1, y0, y1 }, c, rng, detail) {
  const [a, b] = [x0 + CHANNEL, x1 - CHANNEL];
  const drop = 0.29 + 0.1 * rng.fork('curtain').float(); // from the lintel to the bar
  const z = -0.132;
  if (detail >= 2) {
    pen.box('metal_painted', x0, x1, y1 - 0.26, y1 - 0.01, -0.36, -0.13, shade(c, 0.85), F | D, 0.8);
    return;
  }
  // The coil: a barrel of slats, seen from below and in front.
  const [y, r] = [y1 - 0.135, 0.125];
  const n = detail === 0 ? 5 : 3;
  const at = (i) => {
    const w = (-0.62 + (0.9 * i) / n) * Math.PI;
    return [y + r * Math.sin(w), z - 0.004 - r + r * Math.cos(w)];
  };
  for (let i = 0; i < n; i++) {
    const [[ya, za], [yb, zb]] = [at(i), at(i + 1)];
    pen.face('shutter', [x0, ya, za, x1, ya, za, x1, yb, zb, x0, yb, zb], shade(c, 0.92), 0.8);
  }
  // The end that never goes up: slats, a bar of folded steel, handles.
  pen.front('shutter', a, b, y1 - drop, y1 - 0.12, z, c, 0.9, 0.7);
  pen.box('metal_painted', a, b, y1 - drop - 0.045, y1 - drop, z - 0.012, z + 0.018, shade(c, 0.78), F | T | D, 0.9);
  if (detail === 0) for (const t of [0.3, 0.7]) {
    const x = a + (b - a) * t;
    pen.box('metal_bare', x - 0.06, x + 0.06, y1 - drop + 0.03, y1 - drop + 0.046, z, z + 0.034, WHITE, F | T | D, 0.95);
  }
  for (const [p, q, side] of [[x0, a, R], [b, x1, L]]) {
    pen.box('metal_painted', p, q, y0, y1 - 0.02, z - 0.03, z + 0.05, shade(c, 0.8), F | side, 0.85);
    // The slot the slats run in.
    if (detail === 0) pen.front('interior_dark', (p + q) / 2 - 0.007, (p + q) / 2 + 0.007, y0 + 0.02, y1 - 0.03, z + 0.052, 0x8a8a8a, 0.6);
  }
}

/**
 * Bands on the piers and the sill, in the open light of the street.
 * @param {number} wall colour of the wall at the ground floor @param {number} depth how far in the sill reaches
 */
export function drawMouth(pen, { x0, x1, y0, y1 }, wall, depth, detail) {
  if (detail >= 2) return;
  const c = mix(shade(wall, 0.84), 0x9f998c, 0.55);
  for (const [a, b] of [[x0 - WIDE, x0], [x1, x1 + WIDE]]) {
    // Rubbed and splashed up to the knee, so darker there.
    const knee = y0 + 0.42;
    pen.front('plaster', a, b, y0, knee, BAND, shade(c, 0.74), 0.7, 0.92, shade(c, 0.95));
    pen.front('plaster', a, b, knee, y1, BAND, shade(c, 0.95), 0.92, 0.85, c);
    pen.left('plaster', a, 0, BAND, y0, y1, c, 0.75, 0.85);
    pen.right('plaster', b, 0, BAND, y0, y1, c, 0.75, 0.85);
  }
  // Dark slab on the threshold, worn by feet.
  pen.box('stone_chlorite', x0, x1, y0, y0 + 0.026, -depth, 0.03, 0xf2efe8, F | T, 0.9);
}

/**
 * Hem of a canvas awning cut in bows, with a band of another tone sewn on. `at(u)`: [x, y] of its front edge.
 * @param {number} most metres it hangs down at the lowest
 */
export function scallops(pen, at, z, n, c, most) {
  const pale = mix(c, 0xf3eee0, 0.5);
  for (let i = 0; i < n; i++) {
    const p = [0, 0.18, 0.5, 0.82, 1].map((t) => at((i + t) / n));
    const low = [0.42, 0.86, 1, 0.86, 0.42];
    const ring = p.flatMap(([x, y], k) => [x, y - most * low[k], z]);
    pen.face('fabric', [...ring, p[4][0], p[4][1], z - 0.004, p[0][0], p[0][1], z - 0.004], i % 2 ? c : pale, 0.95);
  }
}

/**
 * Painted boards of a counter's foot: a dark skirting that shoes have scuffed, and panels with a groove round each.
 * @param {number} z of the face they lie on, which stays the outermost but for three millimetres
 */
export function panels(pen, x0, x1, y0, y1, z, c) {
  const kick = y0 + Math.min(0.07, (y1 - y0) * 0.3);
  pen.front('wood_painted', x0, x1, y0, kick, z + 0.003, shade(c, 0.42), 0.6, 0.8);
  if (y1 - kick < 0.1) return;
  const n = Math.max(2, Math.round((x1 - x0) / 0.62));
  const [w, lo, hi] = [(x1 - x0) / n, kick + 0.03, y1 - 0.03];
  for (let i = 0; i < n; i++) {
    const [a, b] = [x0 + w * i + 0.035, x0 + w * (i + 1) - 0.035];
    pen.front('wood_painted', a, b, lo, hi, z + 0.0015, shade(c, 0.5), 0.7, 0.85);
    pen.front('wood_painted', a + 0.011, b - 0.007, lo + 0.007, hi - 0.012, z + 0.003, shade(c, 1.07), 0.78, 0.95);
  }
}
