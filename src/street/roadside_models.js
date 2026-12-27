// What fills the edge of a wide road between the stalls: sugar-cane press, cycle repair, hoardings, banners, strings of flags.
// All MODELLED and generic: hoardings and banners bear no writing. Origin on the ground under the middle, front +z.

import { Rng } from '../shared/rng.js';
import { METAL, THING, along, frustum, move, turned } from './goods.js';

const WOOD = 'wood';
const CLOTH = 'fabric';
const IRON = 0x4d5052;
export const PRESS = Object.freeze({ x: 0.96, z: 0.35, height: 1.42 });
export const REPAIR = Object.freeze({ x: 0.86, back: -0.32, front: 0.28, height: 1.86 });
export const HOARDING = Object.freeze({ post: 1.9, r: 0.08, x: 2.5, bottom: 3.5, top: 5.9 });
export const BANNER = Object.freeze({ post: 1.75, r: 0.035, bottom: 2.62, top: 3.4 });

/** Closed ring about the axis of a lathe: tyre, flywheel. */
const hoop = (r, thick, wide) => [[r - thick, wide], [r - thick, -wide], [r, -wide], [r, wide], [r - thick, wide]];

/** Press for sugar cane: iron rollers between two cheeks on a table, a flywheel, canes leaning beside it. */
function press(mb, lod) {
  const green = { color: 0x2f7048 };
  const h = 0.78;
  if (lod === 2) {
    mb.box(WOOD, -0.55, 0.3, -0.31, 0.55, h, 0.31, { faces: 'xXyzZ' });
    mb.box(METAL, -0.2, h, -0.18, 0.36, h + 0.5, 0.18, { ...green, faces: 'xXyzZ' });
    mb.box(THING, -0.95, 0, -0.14, -0.7, 1.4, 0.1, { color: 0x9aa052, faces: 'xXyzZ' });
    return;
  }
  const n = lod === 0 ? 12 : 6;
  mb.box(WOOD, -0.55, h - 0.04, -0.31, 0.55, h, 0.31);
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) mb.box(METAL, s * 0.51 - 0.02, 0, t * 0.27 - 0.02, s * 0.51 + 0.02, h - 0.04, t * 0.27 + 0.02, { color: IRON, faces: 'xXzZ' });
    mb.box(METAL, s * 0.17 - 0.025, h, -0.17, s * 0.17 + 0.025, h + 0.36, 0.17, green);
    if (lod === 0) mb.box(METAL, s * 0.17 - 0.03, h + 0.36, -0.1, s * 0.17 + 0.03, h + 0.47, 0.1, green);
  }
  mb.box(METAL, -0.53, 0.2, -0.29, 0.53, 0.225, 0.29, { color: IRON });
  for (const [y, z] of [[0.13, 0.065], [0.13, -0.065], [0.25, 0]]) mb.within(along(-0.145, h + y, z), () => mb.lathe('metal_bare', [[0.058, 0], [0.058, 0.29]], n - 2));
  mb.within(along(0.32, h + 0.25, 0), () => {
    mb.lathe(METAL, hoop(0.33, 0.045, 0.022), n + 4, { color: 0xb4452f });
    mb.lathe(METAL, [[0, -0.12], [0.03, -0.12], [0.03, 0.05], [0, 0.05]], 6, { color: IRON });
  });
  for (let i = 0; i < (lod === 0 ? 4 : 2); i++) {
    const [c, s] = [Math.cos((i * Math.PI) / 4) * 0.3, Math.sin((i * Math.PI) / 4) * 0.3];
    mb.tube(METAL, [[0.32, h + 0.25 - s, -c], [0.32, h + 0.25 + s, c]], 0.013, 4, { color: 0xb4452f, caps: false });
  }
  // Spout, jug, glasses.
  mb.quad('metal_bare', [-0.14, h + 0.02, 0.3], [0.14, h + 0.02, 0.3], [0.14, h + 0.09, 0.02], [-0.14, h + 0.09, 0.02]);
  mb.within(move(-0.38, h, 0.12), () => mb.lathe('metal_bare', [[0.07, 0], [0.085, 0.12], [0.06, 0.2], [0.07, 0.22], [0.05, 0.2], [0.05, 0.1], [0, 0.1]], n - 3));
  if (lod === 0) for (let i = 0; i < 5; i++) mb.within(move(0.36 + (i % 3) * 0.075, h, 0.2 - (i > 2 ? 0.08 : 0)), () => mb.lathe(THING, [[0.024, 0], [0.032, 0.09], [0.028, 0.09], [0.024, 0.02], [0, 0.02]], 7, { color: 0xd9e2df }));
  const rng = new Rng('cane');
  for (let i = 0; i < (lod === 0 ? 11 : 4); i++) {
    const [x, z] = [-0.9 + (i % 4) * 0.055, -0.16 + Math.floor(i / 4) * 0.15 + rng.range(-0.02, 0.02)];
    mb.tube(THING, [[x, 0, z], [x + 0.2 + rng.range(-0.03, 0.03), 1.35 + rng.range(0, 0.06), z * 0.6]], lod === 0 ? 0.017 : 0.03, 5, { color: rng.pick([0x9aa052, 0x7f8a3c, 0x7a5568, 0xa8a95c]), caps: lod === 0 });
  }
  frustum(mb, THING, 0.76, 0, 0, [0.19, 0.32], [0.1, 0.16], 0.5, { color: 0xc3b98a }); // pressed canes
}

/** What a man who mends bicycles beside the road has about him: tyres on a stand, box of tools, tub of water, pump. */
const CHEST = 0.43;
function repair(mb, lod) {
  const n = [14, 7, 4][lod];
  for (const s of [-1, 1]) mb.tube(WOOD, [[s * 0.66, 0, -0.2], [s * 0.66, REPAIR.height, -0.2]], 0.026, lod === 0 ? 6 : 3, { caps: lod === 0 });
  mb.tube(WOOD, [[-0.76, 1.78, -0.2], [0.76, 1.78, -0.2]], 0.022, lod === 0 ? 6 : 3, { caps: lod === 0 });
  [-0.38, 0.02, 0.4].forEach((x, i) => {
    if (lod === 2 && i === 1) return;
    mb.within([1, 0, 0, x, 0, 0, -1, 1.47 - (i % 2) * 0.03, 0, 1, 0, -0.17 + i * 0.03], () => mb.lathe('rubber', hoop(0.32, lod === 2 ? 0.05 : 0.032, 0.015), n));
  });
  // Chest for the tools; the bowl of water in which one looks for holes stands on a crate.
  mb.box(WOOD, -0.84, 0, -0.1, -0.3, CHEST, 0.24, { faces: 'xXyzZ' });
  mb.box(WOOD, -0.08, 0, -0.17, 0.32, 0.3, 0.21, { faces: 'xXyzZ' });
  if (lod === 2) return;
  mb.within(move(0.12, 0.3, 0.02), () => mb.lathe(THING, [[0.18, 0], [0.24, 0.17], [0.225, 0.17], [0.19, 0.12], [0, 0.12]], n, { color: 0x2a67b0 }));
  mb.within(move(0.62, 0, 0.14), () => {
    mb.lathe(METAL, [[0.1, 0], [0.1, 0.02], [0.028, 0.025], [0.028, 0.5], [0.008, 0.51], [0.008, 0.66], [0, 0.66]], lod === 0 ? 8 : 5, { color: 0x3a3d40 });
    mb.box(WOOD, -0.12, 0.65, -0.014, 0.12, 0.68, 0.014, { faces: lod === 0 ? undefined : 'yzZ' });
  });
  if (lod === 1) return;
  // Lying tyres, a chain wheel, spanners on the box.
  for (const [k, y] of [0.02, 0.055, 0.09].entries()) mb.within(move(0.62 + k * 0.012, y, -0.16), () => mb.lathe('rubber', hoop(0.27, 0.035, 0.016), 14));
  for (const [x, z, a] of [[-0.7, 0.02, 0.4], [-0.55, 0.1, -0.7], [-0.42, 0, 1.2]]) mb.within(turned(x, CHEST, z, a), () => mb.box('metal_bare', -0.09, 0, -0.012, 0.09, 0.012, 0.012, { faces: 'xXyzZ' }));
}

/** Board of sheet metal on two steel posts, high above the wall behind it. The picture has no writing. */
function hoarding(picture) {
  return (mb, lod) => {
    const { post, r, x, bottom, top } = HOARDING;
    const steel = { color: 0x7d8386 };
    for (const s of [-1, 1]) {
      mb.cylinder(METAL, s * post, 0, 0, top - 0.1, r, r * 0.9, [8, 5, 3][lod], { ...steel, caps: 'none' });
      if (lod === 0) mb.tube(METAL, [[s * post, bottom + 0.3, 0], [s * (post - 0.9), top - 0.3, 0]], 0.03, 4, steel);
    }
    if (lod < 2) for (const y of [bottom + 0.25, (bottom + top) / 2, top - 0.25]) mb.box(METAL, -x + 0.05, y - 0.03, 0.05, x - 0.05, y + 0.03, 0.11, { ...steel, faces: lod === 0 ? 'xXyYZ' : 'yYZ' });
    mb.box(METAL, -x, bottom, 0.11, x, top, 0.14, { color: 0xb9b6ac, faces: lod === 2 ? 'Z' : undefined });
    const face = (x0, y0, x1, y1, color, up = 0) => mb.quad(METAL, [x0, y0, 0.14 + up], [x1, y0, 0.14 + up], [x1, y1, 0.14 + up], [x0, y1, 0.14 + up], { color });
    picture(face, { x, bottom, top, lod, mb });
  };
}

/** Bare sheets, weathered, some of the last picture's colour left at the edges. */
function weathered(face, { x, bottom, top, lod }) {
  const n = lod === 2 ? 1 : 4;
  const w = (2 * x) / n;
  for (let i = 0; i < n; i++) face(-x + i * w, bottom, -x + (i + 1) * w - (lod === 0 ? 0.012 : 0), top, [0xe7e2d4, 0xd9d6cb, 0xe3dccb, 0xd3d2c8][i]);
  if (lod === 2) return;
  face(-x, bottom, -x + 0.75, bottom + 0.42, 0x6c93a8, 0.004);
  face(x - 1.1, top - 0.5, x, top, 0xb98d6a, 0.004);
  face(x - 0.35, bottom, x, bottom + 0.9, 0x9fae8e, 0.005);
}

/** Painted shore: sky, sun, sea, sand. */
function shore(face, { x, bottom, top, lod, mb }) {
  const h = top - bottom;
  const bands = [[0, 0.24, 0xdcc18c], [0.24, 0.3, 0xe9e6d8], [0.3, 0.5, 0x2f7f9c], [0.5, 0.72, 0xf0b36a], [0.72, 1, 0x7fb4cf]];
  for (const [a, b, color] of bands) face(-x, bottom + a * h, x, bottom + b * h, color);
  if (lod === 2) return;
  const [cx, cy, n] = [0.9, bottom + 0.5 * h, lod === 0 ? 14 : 7];
  for (let i = 0; i < n; i++) {
    const at = (k) => [cx + Math.cos((k / n) * Math.PI) * 0.42, cy + Math.sin((k / n) * Math.PI) * 0.42, 0.145];
    mb.tri(METAL, [cx, cy, 0.145], at(i), at(i + 1), { color: 0xd9482f });
  }
  // A palm on the left.
  mb.quad(METAL, [-1.75, bottom + 0.1 * h, 0.146], [-1.62, bottom + 0.1 * h, 0.146], [-1.42, bottom + 0.76 * h, 0.146], [-1.48, bottom + 0.76 * h, 0.146], { color: 0x4a3a2c });
  for (let i = 0; i < 7; i++) {
    const a = -0.5 + (i * (Math.PI + 1)) / 6;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const [px, py] = [-1.45, bottom + 0.76 * h];
    mb.tri(METAL, [px - s * 0.05, py + c * 0.05, 0.147], [px + s * 0.05, py - c * 0.05, 0.147], [px + c * 0.75, py + s * 0.45 - 0.08, 0.147], { color: 0x2f5a3a });
  }
}

/** Cloth between two bamboo poles, plain, with a woven border. */
function banner(mb, lod) {
  const { post, r, bottom, top } = BANNER;
  const bamboo = { color: 0x8a6a44, caps: 'none' };
  for (const s of [-1, 1]) mb.cylinder(CLOTH, s * post, 0, 0, top + 0.2, r, r * 0.8, [6, 4, 3][lod], bamboo);
  const n = [8, 3, 1][lod];
  const w = post - 0.06;
  const at = (i, y) => [-w + (2 * w * i) / n, y - 0.05 * (1 - ((2 * i) / n - 1) ** 2), lod === 0 ? 0.05 * Math.sin(i * 1.9) * Math.sin((i / n) * Math.PI) : 0];
  for (let i = 0; i < n; i++) {
    for (const [y0, y1, color] of lod === 2 ? [[bottom, top, 0xffffff]] : [[bottom, bottom + 0.11, 0xc9a86a], [bottom + 0.11, top - 0.11, 0xffffff], [top - 0.11, top, 0xc9a86a]]) mb.quad(CLOTH, at(i, y0), at(i + 1, y0), at(i + 1, y1), at(i, y1), { color });
  }
}

/** Small flags of paper and cloth on a string between two points of the world; they hang 0.18 m below its ends at most. */
export function drawFlags(mb, { a, b }, lod) {
  const [sag, drop] = [0.06, 0.12];
  const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const at = (u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * u];
  const colors = [0xd9a62e, 0xc8433a, 0xeae4d4, 0x2f7a4d, 0x2f6fa8, 0xd9772e];
  const n = Math.max(3, Math.round(length / (lod === 0 ? 0.3 : 0.6)));
  mb.cable(Array.from({ length: 7 }, (_, i) => at(i / 6)), 0.002, { color: 0xc9bfa8 });
  for (let i = 0; i < n; i++) {
    const [p, q] = [at((i + 0.18) / n), at((i + 0.82) / n)];
    mb.tri(CLOTH, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - drop, (p[2] + q[2]) / 2], q, p, { color: colors[i % 6] });
  }
}

export const ROADSIDE_MODELS = Object.freeze({
  street_cane_press: press,
  street_repair: repair,
  street_hoarding: hoarding(weathered),
  street_hoarding_shore: hoarding(shore),
  street_banner: banner,
});
