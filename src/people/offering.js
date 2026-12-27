// What people take to a temple in their hands: flowers in a bowl stitched from leaves, or in a small basket with a coconut.
// MODELLED, everyday things. The base stands at the origin, y up, metres; props of a person, see things.js.

import { MeshBuilder, multiply, placement, rotationX, rotationZ } from '../shared/mesh_builder.js';
import { Rng } from '../shared/rng.js';

export const OFFERINGS = Object.freeze(['bowl', 'basket']);

const LEAF = 0x5d6a35;
const DRY_LEAF = 0x7d7a44;
const WICKER = 0x9a7646;
const MARIGOLD = [0xe8831c, 0xf0a51f, 0xe06a14];
const RED = [0xb3202a, 0xc93644];
const WHITE = [0xf3efe2, 0xeee6cf];
const TULSI = [0x3f6b2f, 0x4d7a33];

/** Flower: a round tuft, flatter than wide. */
function flower(mb, rng, x, y, z, r, color, lod) {
  const turn = multiply(placement(x, y, z, rng.range(0, 6.28)), multiply(rotationX(rng.range(-0.5, 0.5)), rotationZ(rng.range(-0.5, 0.5))));
  const profile = lod === 0 ? [[0, -r * 0.35], [r * 0.8, -r * 0.2], [r, r * 0.12], [r * 0.6, r * 0.5], [0, r * 0.5]] : [[r, -r * 0.2], [r * 0.7, r * 0.4], [0, r * 0.5]];
  mb.within(turn, () => mb.lathe('goods', profile, lod === 0 ? 7 : 5, { color, smooth: lod === 0, ao: 0.92 }));
}

/** @param {'bowl' | 'basket'} kind @param {0 | 1 | 2 | 3} lod */
export function offering(kind, lod) {
  const mb = new MeshBuilder();
  const rng = new Rng('people/offering', kind);
  const bowl = kind === 'bowl';
  const [r, h] = bowl ? [0.086, 0.042] : [0.108, 0.07];
  if (lod >= 2) {
    mb.lathe('goods', [[r * 0.7, 0], [r, h]], 5, { color: bowl ? LEAF : WICKER });
    mb.lathe('goods', [[r, h], [r * 0.5, h + 0.03], [0, h + 0.036]], 5, { color: 0xd8781c });
    return mb.build();
  }
  const sides = [16, 8][lod];
  if (bowl) {
    // Leaves side by side: the rim goes up and down.
    const at = (f, y, i) => {
      const a = (i / sides) * 2 * Math.PI;
      const tip = i % 2 ? 1.07 : 0.97;
      return [r * f * tip * Math.sin(a), y * (i % 2 ? 1.12 : 0.94), r * f * tip * Math.cos(a)];
    };
    for (let i = 0; i < sides; i++) {
      const color = i % 4 < 2 ? LEAF : DRY_LEAF;
      const j = i + 1;
      // Outside and inside are divided along the same line.
      const [a, b, c, d] = [at(0.62, 0, i), at(0.62, 0, j), at(1, h, j), at(1, h, i)];
      const [p, q] = [at(0.7, 0.012, i), at(0.7, 0.012, j)];
      mb.tri('goods', a, b, c, { color });
      mb.tri('goods', a, c, d, { color });
      mb.tri('goods', p, c, q, { color: DRY_LEAF, ao: 0.7 });
      mb.tri('goods', p, d, c, { color: DRY_LEAF, ao: 0.7 });
      mb.tri('goods', at(0.62, 0, j), at(0.62, 0, i), [0, 0, 0], { color, ao: 0.6 });
    }
  } else {
    mb.lathe('goods', [[0, 0], [r * 0.78, 0], [r * 0.92, h * 0.5], [r, h], [r * 1.05, h + 0.006], [r * 0.97, h + 0.008], [r * 0.9, h * 0.6]], sides, { color: WICKER, ao: 0.85 });
    // Handle of cane from side to side.
    const n = lod === 0 ? 8 : 4;
    const arc = Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI;
      return [r * Math.cos(a), h + 0.12 * Math.sin(a), 0];
    });
    mb.tube('goods', arc, 0.0055, lod === 0 ? 5 : 3, { color: 0x86663a });
  }
  // The heap of flowers rests on what is hidden below it.
  mb.lathe('goods', [[r * 0.9, h * 0.62], [r * 0.55, h * 0.95], [0, h * 1.05]], sides / 2, { color: 0x6a4a1c, ao: 0.6 });
  const n = lod === 0 ? 13 : 6;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4;
    const d = r * 0.78 * Math.sqrt((i + 0.4) / n);
    const list = i % 5 === 1 ? RED : i % 5 === 3 ? WHITE : MARIGOLD;
    if (!bowl && lod === 0 && d > r * 0.5 && Math.cos(a) > 0.55) continue; // there lies the coconut
    flower(mb, rng, d * Math.sin(a), h * 0.92 + 0.022 * (1 - (d / r) ** 2), d * Math.cos(a), rng.range(0.021, 0.027) * (lod === 0 ? 1 : 1.35), rng.pick(list), lod);
  }
  if (lod === 0) {
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + 0.5;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const [x, z] = [r * 0.8 * s, r * 0.8 * c];
      const [p, q, tip] = [[x - 0.012 * c, h + 0.008, z + 0.012 * s], [x + 0.012 * c, h + 0.008, z - 0.012 * s], [x * 1.4, h + 0.026, z * 1.4]];
      const color = rng.pick(TULSI);
      mb.tri('goods', p, q, tip, { color, ao: 0.9 });
      mb.tri('goods', ...[q, p, tip].map((v) => [v[0], v[1] - 0.0008, v[2]]), { color, ao: 0.7 });
    }
  }
  if (!bowl) {
    const s = 0.043;
    mb.within(multiply(placement(0.004, h + 0.026, 0.045), rotationX(0.5)), () => {
      mb.lathe('goods', [[0, -s], [s * 0.72, -s * 0.72], [s, 0], [s * 0.75, s * 0.7], [s * 0.3, s * 1.02], [0, s * 1.15]], lod === 0 ? 9 : 6, { color: 0x6b4a2b, smooth: true, ao: 0.95 });
    });
  }
  return mb.build();
}
