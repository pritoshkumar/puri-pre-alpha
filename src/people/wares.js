// What roadside sellers have in front of them: a mat with flowers, vegetables or coconuts. MODELLED, everyday goods without
// lettering. Each stands at the origin with its base at y = 0 and faces +z, towards the customers; the seller sits at z = -0.72.
// The crowd lays them out as figures of their own (things.js); prototypes[name](lod) gives the plain MeshPart[].

import { MeshBuilder, multiply, placement, rotationX, rotationZ } from '../shared/mesh_builder.js';
import { Rng } from '../shared/rng.js';

/** Metres across and from front to back; the crowd keeps people off this rectangle. */
export const MAT = Object.freeze({ width: 0.95, depth: 0.62 });

const JUTE = [0xb79d6c, 0xa88a5a, 0x8f7a58];
const WICKER = 0x9a7646;
const MARIGOLD = [0xe8831c, 0xf0a51f, 0xe06a14, 0xf2bb35];
const WHITE_FLOWER = [0xf3efe2, 0xeee6cf];
const RED_FLOWER = [0xb3202a, 0xc93644];
const LEAF = [0x4d7a33, 0x5f8a3a, 0x3f6b2f];

/** Rounded body of any proportions; `turn` places it. */
function ball(mb, turn, rx, ry, color, [segments, rings]) {
  const profile = Array.from({ length: rings + 1 }, (_, i) => {
    const t = (i / rings) * Math.PI;
    return [i === 0 || i === rings ? 0 : rx * Math.sin(t), -ry * Math.cos(t)];
  });
  mb.within(turn, () => mb.lathe('goods', profile, segments, { color, smooth: true, ao: 0.9 }));
}

/** Low heap of loose goods. */
const heap = (mb, x, z, y, r, h, color, segments) => mb.within(placement(x, y, z), () => mb.lathe('goods', [[r, 0], [r * 0.82, h * 0.5], [r * 0.45, h * 0.88], [0, h]], segments, { color, smooth: true, ao: 0.75 }));
/** A point on such a heap. */
const onHeap = (rng, x, z, y, r, h) => {
  const a = rng.range(0, 2 * Math.PI);
  const d = r * Math.sqrt(rng.float()) * 0.92;
  return [x + d * Math.cos(a), y + h * (1 - (d / r) ** 2) * 0.96 + 0.004, z + d * Math.sin(a)];
};

/** Flat round basket. @returns {number} height at which its goods begin; they reach out to `FULL[lod]` of its radius */
function basket(mb, x, z, r, lod) {
  const rim = 0.045;
  mb.within(placement(x, 0.012, z), () => {
    if (lod === 2) mb.lathe('goods', [[r, 0], [r, rim]], 5, { color: WICKER });
    else mb.lathe('goods', [[r * 0.84, 0], [r, rim], [r * 1.03, rim + 0.008], [r * 0.95, rim + 0.004], [r * 0.93, rim * 0.6]], [14, 8][lod], { color: WICKER, ao: 0.8 });
  });
  return 0.012 + rim * (lod === 2 ? 1 : 0.62);
}
const FULL = [0.93, 0.93, 1];

/** Garland laid in a ring. */
function garland(mb, x, z, r, y, color, lod) {
  const n = lod === 0 ? 14 : 7;
  const points = Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * 2 * Math.PI;
    const s = 1 + 0.12 * Math.sin(3 * a + x * 9);
    return [x + r * s * Math.cos(a), y + 0.016, z + r * 0.8 * s * Math.sin(a)];
  });
  mb.tube('goods', points, points.map((_, i) => ((i % n) % 2 ? 0.018 : 0.0135)), lod === 0 ? 5 : 4, { color });
}

const DRAW = {
  flowers(mb, rng, lod) {
    const colours = rng.chance(0.5) ? [MARIGOLD, WHITE_FLOWER, RED_FLOWER] : [WHITE_FLOWER, MARIGOLD, MARIGOLD];
    [-0.31, 0, 0.31].forEach((x, k) => {
      const [r, z] = [0.138, rng.range(-0.13, -0.09)];
      const y = basket(mb, x, z, r, lod);
      const list = colours[k];
      heap(mb, x, z, y, r * FULL[lod], 0.062, list[0], [12, 7, 5][lod]);
      for (let i = 0; i < [20, 7, 0][lod]; i++) {
        const [px, py, pz] = onHeap(rng, x, z, y, r * 0.9, 0.062);
        const s = rng.range(0.016, 0.024);
        ball(mb, placement(px, py, pz, rng.range(0, 6)), s, s * 0.62, rng.pick(list), lod === 0 ? [6, 2] : [4, 2]);
      }
    });
    if (lod === 2) return;
    [[-0.3, MARIGOLD[0]], [-0.08, WHITE_FLOWER[0]], [0.13, MARIGOLD[1]], [0.33, RED_FLOWER[0]]].forEach(([x, color]) => {
      const z = 0.17 + rng.range(-0.02, 0.03);
      garland(mb, x, z, 0.085, 0.012, color, lod);
      if (lod === 0) garland(mb, x + 0.01, z - 0.006, 0.058, 0.026, color, lod);
    });
  },
  vegetables(mb, rng, lod) {
    const round = [[7, 4], [5, 3], [4, 2]][lod];
    // Two baskets and gourds behind, heaps in front.
    const greens = basket(mb, -0.28, -0.12, 0.15, lod);
    heap(mb, -0.28, -0.12, greens, 0.15 * FULL[lod], 0.08, LEAF[0], [10, 7, 5][lod]);
    for (let i = 0; i < [16, 5, 0][lod]; i++) {
      const [x, y, z] = onHeap(rng, -0.28, -0.12, greens, 0.12, 0.08);
      ball(mb, multiply(placement(x, y, z, rng.range(0, 6)), rotationX(rng.range(0.8, 1.5))), 0.022, 0.055, rng.pick(LEAF), [5, 2]);
    }
    const roots = basket(mb, 0.08, -0.13, 0.145, lod);
    const brown = rng.chance(0.5) ? [0xb08a5a, 0xa07a4c, 0xbf9a68] : [0x9c4f5e, 0xb3687a, 0x8d4454]; // potatoes or onions
    heap(mb, 0.08, -0.13, roots, 0.145 * FULL[lod], 0.06, brown[1], [10, 7, 5][lod]);
    for (let i = 0; i < [20, 6, 0][lod]; i++) {
      const [x, y, z] = onHeap(rng, 0.08, -0.13, roots, 0.12, 0.06);
      const s = rng.range(0.024, 0.032);
      ball(mb, placement(x, y, z, rng.range(0, 6)), s, s * 0.85, rng.pick(brown), round);
    }
    const gourds = [3, 3, 1][lod];
    for (let i = 0; i < gourds; i++) {
      const x = lod === 2 ? 0.36 : 0.29 + i * 0.066;
      ball(mb, multiply(placement(x, 0.012 + 0.032, -0.12, rng.range(-0.05, 0.05)), rotationX(Math.PI / 2)), lod === 2 ? 0.06 : 0.032, 0.14, rng.pick([0x9fb565, 0x7f9c4c, 0xb4c27a]), [round[0], round[1] + 1]);
    }
    if (lod === 2) heap(mb, -0.29, 0.17, 0.012, 0.13, 0.07, 0xc4311f, 5);
    else {
      // Tomatoes in a small pyramid.
      const s = lod === 0 ? 0.031 : 0.045;
      [lod === 0 ? 4 : 3, lod === 0 ? 3 : 2].forEach((across, layer) => {
        for (let i = 0; i < across; i++) for (let j = 0; j < across - 1; j++) {
          ball(mb, placement(-0.29 + (i - (across - 1) / 2) * 2 * s, 0.012 + s * (0.88 + 1.4 * layer), 0.17 + (j - (across - 2) / 2) * 2 * s), s, s * 0.88, rng.pick([0xc4311f, 0xd2452a, 0xb82a1c]), round);
        }
      });
    }
    // Aubergines and beans.
    for (let i = 0; i < [7, 3, 0][lod]; i++) {
      const upper = i > 3 ? 1 : 0;
      ball(mb, multiply(placement(0.002 + (i % 4) * 0.053 + upper * 0.026, 0.012 + 0.0245 + upper * 0.041, 0.17, rng.range(-0.2, 0.2)), rotationX(Math.PI / 2)), 0.0255, 0.065, rng.pick([0x3f2347, 0x4c2a55, 0x35203f]), round);
    }
    if (lod > 0) heap(mb, 0.33, 0.17, 0.012, 0.1, 0.045, 0x4f8a2f, [0, 6, 5][lod]);
    else {
      heap(mb, 0.33, 0.17, 0.012, 0.085, 0.034, 0x3f7a2b, 8);
      for (let i = 0; i < 20; i++) {
        const [x, y, z] = onHeap(rng, 0.33, 0.17, 0.012, 0.09, 0.036);
        ball(mb, multiply(placement(x, y, z, rng.range(0, 6)), rotationZ(1.5)), 0.0065, 0.045, rng.pick([0x4f8a2f, 0x3f7a2b, 0x6fa03c]), [4, 2]);
      }
    }
  },
  coconuts(mb, rng, lod) {
    const round = [[9, 6], [6, 4], [4, 2]][lod];
    const husk = rng.chance(0.6) ? [0x6f8f3f, 0x7f9c48, 0x5f8038] : [0xc58a35, 0xb8792c, 0xd09a45]; // green or king coconuts
    const [rx, ry] = [0.08, 0.1];
    const lay = (x, y, z, cut) => {
      const lie = multiply(placement(x, y, z, rng.range(0, 6)), rotationX(cut ? 0.1 : rng.range(0.5, 1.5)));
      ball(mb, lie, rx, ry, rng.pick(husk), round);
      // The stalk, or the slice taken off for drinking.
      if (lod === 0) mb.within(multiply(lie, placement(0, ry * 0.93, 0)), () => mb.lathe('goods', [[cut ? 0.034 : 0.018, 0], [0, cut ? 0.004 : 0.012]], 7, { color: cut ? 0xefe7cf : 0x7a6a42 }));
    };
    if (lod === 2) heap(mb, -0.14, -0.02, 0.012, 0.28, 0.2, husk[0], 6);
    else {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) lay(-0.375 + i * 0.158 + (j % 2) * 0.025, 0.012 + rx, -0.21 + j * 0.16, false);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) lay(-0.285 + i * 0.16, 0.012 + rx * 2.5, -0.13 + j * 0.16, false);
      lay(0.36, 0.012 + ry * 0.98, 0.18, true);
    }
    // Dry ones for the kitchen.
    for (let i = 0; i < [6, 4, 2][lod]; i++) {
      const upper = i > 3 ? 1 : 0;
      ball(mb, placement(0.3 + (i % 2) * 0.115, 0.012 + 0.054 + upper * 0.08, upper ? -0.145 : -0.2 + Math.floor(i / 2) * 0.115, rng.range(0, 6)), 0.054, 0.056, rng.pick([0x5b3d26, 0x6b4a2e]), round);
    }
  },
};

const VARIANTS = 2;
const kept = new Map();
function build(kind, variant, lod) {
  const key = `${kind} ${variant} ${lod}`;
  if (!kept.has(key)) {
    const mb = new MeshBuilder();
    const rng = new Rng('people/wares', kind, variant);
    const [w, d] = [MAT.width / 2, MAT.depth / 2];
    mb.box('goods', -w, 0, -d, w, 0.012, d, { color: rng.pick(JUTE), faces: 'yxXzZ' });
    DRAW[kind](mb, rng.fork('goods'), lod);
    kept.set(key, mb.build());
  }
  return kept.get(key);
}

/** The kinds of goods that the crowd hands out. */
export const WARES = Object.freeze(Object.keys(DRAW));

/**
 * Models by name, as docs/ARCHITECTURE.md section 4 asks for: prototypes[name](lod) -> MeshPart[]. Each function is also its
 * own `make`, for code that expects {make(lod)}.
 */
export const prototypes = Object.freeze(Object.fromEntries(WARES.flatMap((kind) => Array.from({ length: VARIANTS }, (_, v) => {
  const make = (lod = 0) => build(kind, v, Math.min(2, lod));
  make.make = make;
  return [`wares_${kind}_${v}`, make];
}))));
