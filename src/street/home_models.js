// What people keep in front of their houses in a lane: plants in pots, water pots and a gas cylinder, a string cot, stacked
// chairs, washing on a line. All MODELLED and generic. Origin on the ground under the middle, front +z.

import { Rng } from '../shared/rng.js';
import { THING, frustum, move, turned } from './goods.js';

const WOOD = 'wood';

/** Half the width, half the depth, height of each thing. */
export const HOME = Object.freeze({
  street_pots: [0.7, 0.2, 0.72],
  street_chair_stack: [0.28, 0.3, 1.14],
  street_cot: [0.95, 0.43, 0.34], // low enough to step on, so that nobody is caught behind it
});
/** Washing on a line between two posts: half the distance between them, their radius and height. */
export const LAUNDRY = Object.freeze({ post: 1.45, r: 0.03, height: 1.92 });

const TERRACOTTA = 0xb0623e;
/** Middle, radius, height and colour of each pot, how tall its plant is, and the colours of its leaves. */
const POTS = [
  [-0.54, 0.02, 0.135, 0.24, TERRACOTTA, 0.4, [0x4d7a35, 0x5d8a40]],
  [-0.21, -0.03, 0.155, 0.27, 0xd9d2c2, 0.42, [0xa8432f, 0x7f8a3a, 0xc2852f]],
  [0.12, 0.03, 0.125, 0.29, 0x2f66a8, 0.3, [0x3f6a2f, 0x568a45]],
  [0.36, -0.04, 0.115, 0.2, TERRACOTTA, 0.36, [0x6b9447, 0x4d7a35]],
  [0.58, 0.05, 0.1, 0.18, 0x9d5436, 0.26, [0x7f9a55, 0x5d8a40]],
];

/** Leaf from a point outwards, bent across its middle and seen from both sides. */
function blade(mb, y, turn, reach, up, w, color) {
  mb.within(turned(0, y, 0, turn), () => {
    const [root, tip] = [[0.01, 0, 0], [reach, up, 0]];
    const [a, b] = [w, -w].map((z) => [reach * 0.45, up * 0.8, z]);
    for (const [p, q, r] of [[root, a, b], [a, tip, b]]) {
      mb.tri(THING, p, q, r, { color, ao: 0.85 });
      mb.tri(THING, p, r, q, { color });
    }
  });
}

const MODELS = {
  street_pots(mb, lod) {
    if (lod === 2) {
      mb.box(THING, -0.66, 0, -0.13, 0.66, 0.22, 0.13, { color: 0xa5745a, faces: 'xXyzZ' });
      frustum(mb, THING, 0, 0.2, 0, [0.5, 0.1], [0.66, 0.18], 0.36, { color: 0x5b7f3c });
      return;
    }
    const rng = new Rng('pots');
    for (const [x, z, r, h, color, tall, greens] of POTS) {
      mb.within(move(x, 0, z), () => {
        mb.lathe(THING, lod === 0 ? [[r * 0.68, 0], [r * 0.95, h - 0.04], [r * 1.06, h - 0.035], [r * 1.06, h], [r * 0.9, h], [r * 0.86, h - 0.03]] : [[r * 0.7, 0], [r * 1.05, h]], lod === 0 ? 11 : 6, { color });
        mb.lathe('earth', [[r * 0.9, h - (lod === 0 ? 0.03 : 0.001)], [0, h - 0.02]], lod === 0 ? 7 : 4, { ao: 0.7 });
        const n = lod === 0 ? 11 : 5;
        for (let i = 0; i < n; i++) {
          const k = lod === 0 ? 1 : 1.35;
          blade(mb, h - 0.02, (i / n) * 6.283 + rng.range(-0.3, 0.3), rng.range(0.1, 0.19) * k, tall * rng.range(0.4, 1), rng.range(0.028, 0.045) * k * 1.2, rng.pick(greens));
        }
      });
    }
  },
  street_cot(mb, lod) {
    // Wooden frame with woven tape, a folded blanket at one end.
    const [x, z, y] = [0.9, 0.38, 0.29];
    const tape = { color: 0xcdbb94 };
    if (lod === 2) {
      mb.box(WOOD, -x, 0.22, -z, x, 0.33, z, { faces: 'xXyzZ' });
      for (const s of [-1, 1]) mb.box(WOOD, s * (x - 0.04) - 0.03, 0, -z, s * (x - 0.04) + 0.03, 0.22, z, { faces: 'xXzZ' });
      return;
    }
    const n = lod === 0 ? 7 : 4;
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) mb.cylinder(WOOD, s * x, t * z, 0, 0.35, 0.026, 0.034, n);
      mb.tube(WOOD, [[-x, y, s * z], [x, y, s * z]], 0.026, n);
      mb.tube(WOOD, [[s * x, y, -z], [s * x, y, z]], 0.026, n);
    }
    const [nx, nz] = lod === 0 ? [6, 4] : [2, 2];
    const at = (i, j) => {
      const [a, b] = [(i / nx) * 2 - 1, (j / nz) * 2 - 1];
      return [a * x, y + 0.02 - 0.075 * (1 - a * a) * (1 - b * b), b * z];
    };
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) mb.quad(THING, at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j), (i + j) % 2 ? tape : { color: 0xb9a57c });
    for (let k = 0; k < (lod === 0 ? 3 : 1); k++) mb.box(THING, -0.78 + k * 0.01, y + (lod === 0 ? k * 0.034 : 0), -0.27, -0.4 - k * 0.012, y + (lod === 0 ? k * 0.034 + 0.031 : 0.1), 0.25, { color: [0x7d3b46, 0x486b8a, 0x7d3b46][k], faces: 'xXyzZ' });
  },
  /** Moulded chairs, one in another, painted by the instance. */
  street_chair_stack(mb, lod) {
    const [w, d, seat, rise] = [0.22, 0.21, 0.42, 0.085];
    if (lod === 2) {
      mb.box(THING, -w, 0, -d - 0.04, w, 0.72, d, { faces: 'xXyzZ', ao: 0.8 });
      mb.box(THING, -w, 0.72, -d - 0.07, w, 1.12, -d, { faces: 'xXyzZ' });
      return;
    }
    const n = lod === 0 ? 4 : 2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) mb.tube(THING, [[sx * (w + 0.01), 0, sz * (d + 0.01)], [sx * (w - 0.02), seat, sz * (d - 0.02)]], [0.02, 0.026], lod === 0 ? 5 : 3);
    for (let k = 0; k < n; k++) {
      const y = seat + (k * rise * 3) / (n - 1);
      mb.box(THING, -w, y - 0.03, -d, w, y, d, { ao: k === n - 1 ? 1 : 0.85, faces: 'xXyzZ' });
      for (const s of [-1, 1]) {
        mb.box(THING, s * (w + 0.02) - 0.018, y + 0.19, -d - 0.02, s * (w + 0.02) + 0.018, y + 0.215, d - 0.02);
        mb.box(THING, s * (w + 0.02) - 0.014, y, d - 0.05, s * (w + 0.02) + 0.014, y + 0.19, d - 0.02, { faces: 'xXzZ' });
      }
      const at = (x, up, off) => [x, y + up, -d - 0.005 - up * 0.12 - off];
      mb.quad(THING, at(-w, 0, 0), at(w, 0, 0), at(w, 0.38, 0), at(-w, 0.38, 0));
      mb.quad(THING, at(w, 0, 0.014), at(-w, 0, 0.014), at(-w, 0.38, 0.014), at(w, 0.38, 0.014), { ao: 0.9 });
    }
  },
  /** Posts and cloth are of one material, so that they are drawn at once. */
  street_laundry(mb, lod) {
    const { post, r, height } = LAUNDRY;
    const line = height - 0.06;
    const sag = (x) => line - 0.09 * (1 - (x / post) ** 2);
    for (const s of [-1, 1]) mb.tube('fabric', [[s * post, 0, 0], [s * post, height, 0]], [r, r * 0.8], [6, 4, 3][lod], { color: 0x8a6d49 });
    if (lod < 2) mb.cable(Array.from({ length: 7 }, (_, i) => { const x = -post + (i * post) / 3; return [x, sag(x), 0]; }), 0.003, { color: 0xd8d2c0 });
    const rng = new Rng('laundry');
    // Left end, width, how far it hangs down in front and behind, colour, colour of its border.
    for (const [x0, w, front, back, color, edge] of [
      [-1.3, 0.78, 1.18, 0.5, 0xc2563f, 0xe0b04a], [-0.44, 0.42, 0.62, 0.4, 0xe9e5da, 0x9b3a34], [0.06, 0.5, 0.72, 0.15, 0x4d7fa8, 0x4d7fa8], [0.64, 0.62, 0.98, 0.7, 0x6f8f5a, 0xe6d9b4],
    ]) {
      const nx = lod === 0 ? 5 : 1;
      const wave = (u, down) => (lod === 0 ? 0.035 * Math.sin(u * 14 + x0 * 5) * down : 0);
      const hang = (drop, z) => {
        const steps = lod === 2 ? [0, 1] : [0, 0.88, 1];
        for (let i = 0; i < nx; i++) for (let j = 0; j + 1 < steps.length; j++) {
          const at = (a, t) => { const x = x0 + (a / nx) * w; return [x, sag(x) - t * drop, z + wave(a / nx, t) + 0.012 * Math.sign(z) * t]; };
          mb.quad('fabric', at(i, steps[j + 1]), at(i + 1, steps[j + 1]), at(i + 1, steps[j]), at(i, steps[j]), { color: j === 1 ? edge : color });
        }
      };
      hang(front * rng.range(0.94, 1.04), 0.008);
      if (lod < 2) hang(back, -0.008);
    }
  },
};

export const HOME_MODELS = Object.freeze(MODELS);
