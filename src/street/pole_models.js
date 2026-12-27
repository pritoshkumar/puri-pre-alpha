// Models of lamps, poles for overhead wires, transformers and feeder pillars. They stand at the origin; +z looks across the
// street, x runs along it. Wires hang where wires.js says (ARMS, CABLES).

import { LAMP, POLE, TWIN } from './poles.js';
import { PAINT } from './steel.js';
import { ARMS, CABLES } from './wires.js';

const METAL = 'metal_painted';
const GALVANISED = 0x9aa1a3;
const DARK = 0x33353a;
const BROWN = 0x6e3a26; // glazed porcelain
const GREY = 0x8b958f;
const lift = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];

/** Round part: profile of [radius, height] standing at (x, y, z). */
const turned = (mb, x, y, z, profile, n, color) => mb.within(lift(x, y, z), () => mb.lathe(METAL, profile, n, { color }));

/** Tapering octagonal lamp post with one curved arm towards the street. */
export function lamp(mb, lod) {
  const steel = { color: GALVANISED };
  const h = LAMP.height - 0.5;
  if (lod === 2) {
    mb.cylinder(METAL, 0, 0, 0, h + 0.4, 0.085, 0.05, 4, { ...steel, caps: 'none' });
    mb.box(METAL, -0.12, h + 0.32, 0, 0.12, h + 0.42, 1.9, { color: 0xb9bdbc, faces: 'xXyY' });
    return;
  }
  const n = lod === 0 ? 8 : 5;
  mb.lathe(METAL, [[0.092, 0], [0.074, h * 0.5], [0.052, h]], n, steel);
  const arm = lod === 0 ? 8 : 3;
  mb.tube(METAL, Array.from({ length: arm + 1 }, (_, i) => {
    const a = (i / arm) * 1.42;
    return [0, h + Math.sin(a) * 0.45, (1 - Math.cos(a)) * 1.55];
  }), 0.03, lod === 0 ? 8 : 4, steel);
  // Flat head with its light below.
  const [y, z] = [h + 0.44, 1.28];
  mb.box(METAL, -0.13, y - 0.02, z, 0.13, y + 0.06, z + 0.62, { color: 0xb9bdbc, faces: lod === 0 ? 'xXyzZY' : 'xXyzY' });
  mb.box(METAL, -0.1, y - 0.03, z + 0.06, 0.1, y - 0.02, z + 0.56, { faces: 'Y', color: 0xfffbe8 });
  if (lod > 0) return;
  for (let i = 0; i < 7; i++) mb.box(METAL, -0.11, y + 0.06, z + 0.06 + i * 0.075, 0.11, y + 0.082, z + 0.08 + i * 0.075, { ...steel, faces: 'xXyzZ' });
  // Foot plate with bolts, door to the fuses, collars.
  mb.box(METAL, -0.17, 0, -0.17, 0.17, 0.022, 0.17, { color: 0x7f8587, faces: 'xXyzZ' });
  for (const [bx, bz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) mb.cylinder(METAL, bx * 0.13, bz * 0.13, 0.022, 0.065, 0.015, 0.015, 6, { color: 0x6d7274 });
  for (const a of [0, 1, 2, 3]) {
    const [c, s] = [Math.cos((a * Math.PI) / 2 + 0.4), Math.sin((a * Math.PI) / 2 + 0.4)];
    mb.tri(METAL, [c * 0.085, 0.022, s * 0.085], [c * 0.085, 0.17, s * 0.085], [c * 0.165, 0.022, s * 0.165], { ...steel });
    mb.tri(METAL, [c * 0.085, 0.022, s * 0.085], [c * 0.165, 0.022, s * 0.165], [c * 0.085, 0.17, s * 0.085], { ...steel });
  }
  mb.box(METAL, -0.045, 0.62, -0.096, 0.045, 0.98, -0.07, { color: 0x858c8e, faces: 'xXyYZ' });
  mb.box(METAL, -0.008, 0.78, -0.104, 0.008, 0.82, -0.096, { color: DARK, faces: 'xXyYZ' });
  mb.lathe(METAL, [[0.056, h - 0.07], [0.066, h - 0.05], [0.066, h], [0.045, h + 0.05]], 8, { color: 0x8b9194 });
  mb.lathe(METAL, [[0.076, 3.02], [0.09, 3.03], [0.09, 3.07], [0.075, 3.08]], 8, { color: 0x8b9194 });
}

/** Pin insulator, 0.13 m high, its groove at `y`. */
function insulator(mb, x, y, z, lod) {
  turned(mb, x, y - 0.09, z, lod === 0 ? [[0.02, 0], [0.045, 0.02], [0.03, 0.045], [0.05, 0.06], [0.028, 0.09], [0.034, 0.115], [0, 0.13]] : [[0.045, 0], [0.032, 0.1], [0, 0.13]], lod === 0 ? 7 : 4, BROWN);
}

/** Brackets for the cables and a bunch of them that comes down the pole. */
function cableHooks(mb, lod, front) {
  const [[out, top], , [, low]] = CABLES;
  mb.box(METAL, -0.02, low - 0.1, front, 0.02, top + 0.06, front + 0.02, { color: DARK, faces: lod === 0 ? 'xXyYz' : 'xXz' });
  if (lod > 0) return;
  for (const [, y] of CABLES) {
    mb.box(METAL, -0.05, y - 0.02, front, 0.05, y + 0.02, out + 0.03, { color: 0x6f7375, faces: 'xXyYz' });
    mb.tube(METAL, [[-0.09, y - 0.09, out], [-0.03, y, out + 0.02], [0.05, y + 0.01, out + 0.03], [0.1, y - 0.12, out - 0.01]], 0.016, 4, { color: DARK });
  }
}

const RINGS = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
/** The concrete shaft alone, at x. */
function shaft(mb, x, h, lod) {
  const [x0, z0, x1, z1] = [0.1, 0.08, 0.07, 0.055];
  const at = ([s, c], y) => [x + s * (x0 + ((x1 - x0) * y) / h), y, c * (z0 + ((z1 - z0) * y) / h)];
  RINGS.forEach((p, i) => mb.quad('concrete', at(p, 0), at(RINGS[(i + 1) % 4], 0), at(RINGS[(i + 1) % 4], h), at(p, h)));
  if (lod < 2) mb.quad('concrete', ...[3, 0, 1, 2].map((i) => at(RINGS[i], h)));
}

/** Three wires one above the other, on brackets at x. */
function stacked(mb, x, front, lod) {
  for (const [off, y] of ARMS.concrete) {
    mb.box(METAL, x - 0.02, y - 0.11, front, x + 0.02, y - 0.09, off + 0.03, { color: 0x6f7375, faces: lod === 0 ? 'xXyYz' : 'xXy' });
    if (lod === 0) mb.box(METAL, x - 0.015, y - 0.26, front, x + 0.015, y - 0.245, off - 0.02, { color: 0x6f7375, faces: 'xXyYz' });
    insulator(mb, x, y, off, lod);
  }
}

/** Tapering concrete pole. */
export function concretePole(mb, lod) {
  shaft(mb, 0, POLE.height, lod);
  if (lod === 2) return;
  stacked(mb, 0, 0.05, lod);
  cableHooks(mb, lod, 0.06);
  if (lod > 0) return;
  // Hoops, a number plate without a number, and a cable that comes down.
  for (const y of [2.5, 5.2, 6.1]) mb.box(METAL, -0.1, y, -0.085, 0.1, y + 0.04, 0.085, { color: 0x6f7375, faces: 'xXzZyY' });
  mb.box(METAL, -0.07, 2.15, 0.072, 0.07, 2.35, 0.084, { color: PAINT.yellow, faces: 'xXyYz' });
  mb.tube(METAL, [[-0.115, 3.1, 0], [-0.108, 5, 0.01], [-0.1, 6.5, 0.03], [-0.05, 6.9, 0.12]], 0.014, 5, { color: DARK });
}

/** Steel tube in three steps with a cross-arm. The lower part has the dark insulating paint reported for iron poles. */
export function steelPole(mb, lod) {
  const paint = { color: 0xa7aeb0 };
  if (lod === 2) {
    mb.cylinder(METAL, 0, 0, 0, POLE.height, 0.075, 0.045, 4, { ...paint, caps: 'none' });
    mb.box(METAL, -0.03, 7.68, -0.6, 0.03, 7.76, 0.6, { ...paint, faces: 'xX' });
    return;
  }
  const n = lod === 0 ? 10 : 5;
  mb.lathe(METAL, [[0.079, 0], [0.079, 1.9], [0.077, 1.901]], n, { color: 0x3b3f42 });
  mb.lathe(METAL, [[0.077, 1.9], [0.077, 4.4], [0.062, 4.5], [0.062, 6.6], [0.049, 6.68], [0.049, POLE.height - 0.02], [0, POLE.height]], n, paint);
  mb.box(METAL, -0.035, 7.68, -0.6, 0.035, 7.76, 0.6, { color: 0x7d8486, faces: 'xXyYzZ' });
  for (const [z, y] of ARMS.steel) insulator(mb, 0, y, z, lod);
  cableHooks(mb, lod, 0.045);
  if (lod > 0) return;
  for (const s of [-1, 1]) mb.tube(METAL, [[0, 7.3, s * 0.05], [0, 7.68, s * 0.42]], 0.014, 4, { color: 0x7d8486 });
  for (const y of [2.6, 5.6]) mb.lathe(METAL, [[0.066, y - 0.02], [0.09, y - 0.018], [0.09, y + 0.018], [0.066, y + 0.02]], n, { color: 0x6f7375 });
  mb.lathe(METAL, [[0.2, 0], [0.17, 0.09], [0.079, 0.11]], n, { color: 0x9a968c }); // collar of cement
  mb.tube(METAL, [[-0.095, 2.7, 0], [-0.09, 4.4, 0.01], [-0.075, 6.3, 0.02], [-0.04, 6.64, 0.1]], 0.014, 5, { color: DARK });
}

/** Small street lamp on a pole for wires. */
export function armLamp(mb, lod) {
  const y = 6.05;
  if (lod < 2) mb.tube(METAL, [[0, y - 0.35, 0.05], [0, y - 0.05, 0.4], [0, y + 0.1, 0.95]], 0.021, lod === 0 ? 6 : 3, { color: 0x8d9296 });
  mb.box(METAL, -0.1, y + 0.05, 0.8, 0.1, y + 0.12, 1.3, { color: 0xc2c5c4, faces: 'xXyYzZ' });
  if (lod === 0) mb.box(METAL, -0.075, y + 0.04, 0.88, 0.075, y + 0.05, 1.27, { faces: 'Y', color: 0xfffbe8 });
}

/** Distribution box above head height and a coil of spare cable. */
export function boxAndCoil(mb, lod) {
  mb.box(METAL, -0.17, 2, 0.07, 0.17, 2.46, 0.25, { color: 0x77827f, faces: lod === 0 ? 'xXyYz' : 'xXyz' });
  if (lod === 2) return;
  mb.box(METAL, -0.2, 2.46, 0.06, 0.2, 2.485, 0.29, { color: 0x6a7472, faces: 'xXyYz' });
  const n = lod === 0 ? 12 : 7;
  for (let k = 0; k < (lod === 0 ? 3 : 1); k++) {
    mb.tube(METAL, Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return [Math.sin(a) * (0.25 - k * 0.02), 5.05 + Math.cos(a) * (0.27 + k * 0.015) + k * 0.02, 0.1 + k * 0.022];
    }), lod === 0 ? 0.013 : 0.025, 3, { color: DARK });
  }
  if (lod > 0) return;
  mb.box(METAL, -0.006, 2.1, 0.25, 0.006, 2.4, 0.253, { color: 0x5d6664, faces: 'xXz' });
  mb.box(METAL, 0.05, 2.2, 0.25, 0.08, 2.26, 0.266, { color: DARK, faces: 'xXyYz' });
  for (const x of [-0.09, 0, 0.09]) mb.tube(METAL, [[x, 2.485, 0.16], [x * 0.9, 3.3, 0.1], [x * 0.5, 6.3, 0.09]], 0.011, 4, { color: DARK });
}

/** Tank of a transformer between (x0, y0, z0) and (x1, y1, z1) with cooling fins and terminals. */
function transformer(mb, lod, [x0, y0, z0], [x1, y1, z1]) {
  const skin = { color: GREY, faces: 'xXyYzZ' };
  mb.box(METAL, x0, y0, z0, x1, y1, z1, skin);
  if (lod === 2) return;
  mb.box(METAL, x0 - 0.04, y1, z0 - 0.04, x1 + 0.04, y1 + 0.04, z1 + 0.04, { ...skin, color: 0x7b8580 });
  const w = x1 - x0;
  const mid = (z0 + z1) / 2;
  for (const s of [0.2, 0.5, 0.8]) turned(mb, x0 + w * s, y1 + 0.04, mid + 0.06, lod === 0 ? [[0.05, 0], [0.062, 0.04], [0.036, 0.07], [0.056, 0.11], [0.034, 0.14], [0.05, 0.18], [0.016, 0.24], [0, 0.27]] : [[0.05, 0], [0.03, 0.22], [0, 0.25]], lod === 0 ? 8 : 4, BROWN);
  if (lod > 0) return;
  const n = Math.round((w - 0.1) / 0.09);
  for (let i = 0; i < n; i++) {
    const x = x0 + 0.08 + ((w - 0.16) * i) / (n - 1);
    for (const [za, zb] of [[z0 - 0.09, z0], [z1, z1 + 0.09]]) mb.box(METAL, x - 0.008, y0 + 0.1, za, x + 0.008, y1 - 0.1, zb, { ...skin, faces: za < z0 ? 'xXyYZ' : 'xXyYz' });
  }
  // Oil conservator.
  mb.within([0, 1, 0, x0 - 0.04, 1, 0, 0, y1 + 0.24, 0, 0, -1, z0 + 0.06], () => mb.lathe(METAL, [[0, 0], [0.09, 0.005], [0.09, w * 0.55], [0, w * 0.55 + 0.005]], 9, { color: 0x7b8580 }));
}

/** One pole with a transformer on brackets behind it, out of reach. */
export function poleTransformer(mb, lod) {
  concretePole(mb, lod);
  const [y0, z1] = [4.1, -0.14];
  transformer(mb, lod, [-0.36, y0, -0.6], [0.36, y0 + 0.8, z1]);
  if (lod === 2) return;
  for (const s of [-1, 1]) mb.box(METAL, s * 0.3 - 0.03, y0 - 0.08, -0.66, s * 0.3 + 0.03, y0, 0.14, { color: 0x6f7375, faces: lod === 0 ? 'xXyYzZ' : 'xXYzZ' });
  if (lod > 0) return;
  mb.box(METAL, -0.5, 6.3, -0.12, 0.5, 6.36, -0.06, { color: 0x6f7375, faces: 'xXyYzZ' });
  for (const x of [-0.4, 0, 0.4]) {
    mb.cylinder(METAL, x, -0.17, 6, 6.3, 0.024, 0.024, 6, { color: 0xcfc9b8 });
    mb.tube(METAL, [[x, 6, -0.17], [x * 0.8, 5.6, -0.3], [x * 0.55, y0 + 1.1, -0.32]], 0.008, 4, { color: DARK });
  }
  mb.tube(METAL, [[0.12, y0 + 0.1, z1], [0.13, y0 - 0.3, -0.02], [0.125, 2.6, 0]], 0.018, 5, { color: DARK });
}

/** Two poles that carry a large transformer on a platform between them. */
export function twinTransformer(mb, lod) {
  const h = POLE.height;
  for (const s of [-1, 1]) shaft(mb, s * TWIN, h, lod);
  const steel = { color: 0x767d7f };
  const beam = (y, z, half, faces = 'xXyYzZ') => mb.box(METAL, -half, y, z - 0.03, half, y + 0.1, z + 0.03, { ...steel, faces });
  const deck = 3.1;
  if (lod === 2) {
    beam(7.45, 0, 1.35, 'zZ');
    transformer(mb, lod, [-0.6, deck, -0.32], [0.6, deck + 1.1, 0.32]);
    return;
  }
  for (const [y, half] of [[7.42, 1.4], [6.35, 1.35]]) beam(y, 0.1, half, lod === 0 ? undefined : 'yYzZ');
  for (const z of [-0.2, 0.2]) beam(deck - 0.1, z, 1.35, lod === 0 ? undefined : 'yYzZ');
  // Stub that carries the wires of the row, and the row's cables on the beam below.
  mb.box(METAL, -0.035, 6.2, 0.02, 0.035, 8.02, 0.08, { ...steel, faces: 'xXyzZ' });
  stacked(mb, 0, 0.08, lod);
  cableHooks(mb, lod, 0.08);
  transformer(mb, lod, [-0.6, deck, -0.3], [0.6, deck + 1.05, 0.3]);
  // Switchboard above head height.
  mb.box(METAL, 0.4, 2, -0.16, TWIN - 0.12, 2.82, 0.16, { color: 0x77827f, faces: 'xXyYzZ' });
  if (lod > 0) return;
  mb.box(METAL, 0.36, 2.82, -0.2, TWIN - 0.1, 2.85, 0.2, { color: 0x6a7472, faces: 'xXyYzZ' });
  mb.box(METAL, 0.68, 2.08, 0.16, 0.692, 2.74, 0.164, { color: 0x5d6664, faces: 'xXz' });
  mb.box(METAL, -TWIN - 0.13, 2.1, 0.085, -TWIN + 0.13, 2.4, 0.097, { color: PAINT.white, faces: 'xXyYz' });
  mb.tri(METAL, [-TWIN - 0.09, 2.14, 0.099], [-TWIN + 0.09, 2.14, 0.099], [-TWIN, 2.34, 0.099], { color: PAINT.red });
  for (const x of [-0.45, 0, 0.45]) {
    // Fuse, lead from above, lead to the transformer.
    turned(mb, x, 5.95, 0.17, [[0.02, 0], [0.034, 0.05], [0.022, 0.1], [0.034, 0.15], [0.022, 0.2], [0.034, 0.25], [0.02, 0.36]], 7, 0xcfc9b8);
    mb.tube(METAL, [[x, 7.44, 0.12], [x * 1.05, 6.9, 0.2], [x, 6.3, 0.17]], 0.007, 4, { color: DARK });
    mb.tube(METAL, [[x, 5.95, 0.17], [x * 0.98, 5.2, 0.2], [x * 0.8, deck + 1.35, 0.06]], 0.007, 4, { color: DARK });
  }
  for (const z of [-0.08, 0, 0.08]) mb.tube(METAL, [[0.55, deck + 0.2, z], [0.78, deck + 0.05, z], [0.74, 2.85, z]], 0.02, 5, { color: DARK });
  for (const s of [-1, 1]) for (const y of [deck - 0.1, 6.35, 7.42]) mb.box(METAL, s * TWIN - 0.13, y + 0.02, -0.11, s * TWIN + 0.13, y + 0.07, 0.14, { color: 0x6a7072, faces: 'xXyYzZ' });
}

/** Cabinet of an underground line on a plinth. */
export const CABINET = Object.freeze({ halfX: 0.52, halfZ: 0.25, height: 1.32 });
export function feederPillar(mb, lod) {
  const { halfX: a, halfZ: b, height: h } = CABINET;
  const paint = 0x7f8f8a;
  mb.box('concrete', -a, 0, -b, a, 0.22, b, { faces: 'xXyzZ' });
  mb.box(METAL, -a + 0.06, 0.22, -b + 0.05, a - 0.06, h - 0.06, b - 0.05, { color: paint, faces: lod === 2 ? 'xXyzZ' : 'xXzZ' });
  if (lod === 2) return;
  const [e, f] = [a - 0.01, b - 0.01];
  mb.prism(METAL, [[-e, f], [e, f], [e, -f], [-e, -f]].reverse(), h - 0.06, h, { color: 0x6f7e79, caps: 'both' });
  if (lod > 0) return;
  const z = b - 0.05;
  mb.box(METAL, -0.008, 0.27, z, 0.008, h - 0.1, z + 0.004, { color: 0x55615d, faces: 'xXz' });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) mb.box(METAL, s * 0.23 - 0.13, 0.36 + i * 0.045, z, s * 0.23 + 0.13, 0.375 + i * 0.045, z + 0.014, { color: 0x6c7b76, faces: 'xXyYz' });
    for (const y of [0.42, 1.08]) mb.cylinder(METAL, s * (a - 0.075), z + 0.01, y, y + 0.09, 0.012, 0.012, 6, { color: 0x6c7b76 });
  }
  mb.box(METAL, 0.03, 0.72, z, 0.06, 0.84, z + 0.03, { color: DARK, faces: 'xXyYz' });
  mb.box(METAL, -0.32, 0.86, z, -0.14, 1.04, z + 0.004, { color: PAINT.yellow, faces: 'xXyYz' });
  mb.tri(METAL, [-0.3, 0.88, z + 0.006], [-0.16, 0.88, z + 0.006], [-0.23, 1.02, z + 0.006], { color: PAINT.black });
}
