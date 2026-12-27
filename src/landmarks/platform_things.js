// What stands and hangs on the platforms of Puri station: benches back to back, closed kiosks, water taps, litter bins, luggage trolleys, lamp
// posts, the yellow name board and the numbers of the platforms.
//
// Local frame: y = 0 is the platform, +z along it, +x across. Shapes and colours of benches, trolleys, numbers and the yellow boards follow
// photographs of 2015 and 2019 (docs/references/landmarks.md); kiosks, taps and bins are the usual ones of Indian stations. All places are
// MODELLED. The kiosks carry no names.

import { translation } from '../shared/mesh_builder.js';
import { range } from './geom.js';
import { dimmed, lettering, tintFor } from './ornament.js';
import { grain } from './wear.js';

const STEEL = 'metal_painted';
const TONE = Object.freeze({
  slat: tintFor(STEEL, 0xa3362a), cheek: tintFor('concrete', 0xa9a59b), black: tintFor(STEEL, 0x1d1f20), grey: tintFor(STEEL, 0x85888a),
  cart: tintFor(STEEL, 0xc4512b), sack: tintFor('fabric', 0xa58a5c), bins: [tintFor(STEEL, 0x2f6b46), tintFor(STEEL, 0x2d5d8f)],
  kiosks: [0x3f6f8c, 0x8a4a35, 0x4c7a55].map((c) => tintFor(STEEL, c)), shutter: tintFor('shutter', 0x8f9695), basin: 0xc9cdd0, tap: tintFor(STEEL, 0xb9a46a),
  yellow: tintFor(STEEL, 0xefc22e), letter: tintFor(STEEL, 0x23262b), number: tintFor(STEEL, 0x1f3f78), white: tintFor(STEEL, 0xeeeeea), lamp: 0xffffff,
});

/** Solids of each kind: halves across and along, from and to which height, and where they are off the middle. */
export const SOLIDS = Object.freeze({
  benches: [[0.6, 0.95, 0, 0.47], [0.06, 0.95, 0.47, 0.93]],
  kiosk: [[0.95, 1.3, 0, 2.35], [1.1, 1.45, 2.35, 2.45]],
  taps: [[0.42, 1.1, 0, 0.72], [0.1, 1.05, 0.72, 1.3]],
  bins: [[0.23, 0.52, 0, 0.92]],
  trolley: [[0.6, 1.3, 0, 0.76], [0.42, 0.8, 0.76, 1.12, 0, -0.15]],
});
/** Half the width a pair of benches needs across the platform. */
export const BENCH_HALF = SOLIDS.benches[0][0];

/** @param {import('../shared/mesh_builder.js').MeshBuilder} mb @param {0 | 1 | 2} lod @param {keyof typeof SOLIDS} kind */
export function thing(mb, lod, kind, seed = 0) {
  if (lod < 2 || kind === 'kiosk') return void DRAW[kind](mb, lod, seed);
  // Far away one block of the right size and shade.
  const [[x, z, , low], [, , , top] = [0, 0, 0, low]] = SOLIDS[kind];
  const [material, color] = { benches: [STEEL, TONE.slat], taps: ['stone_chlorite', undefined], bins: [STEEL, TONE.bins[0]], trolley: [STEEL, TONE.cart] }[kind];
  mb.box(material, -x, 0, -z, x, kind === 'benches' ? low : top, z, { faces: 'xXyzZ', color, ao: 0.8 });
  if (kind === 'benches') mb.box(material, -0.05, low, -z, 0.05, top, z, { faces: 'xX', color });
}

const DRAW = {
  benches(mb, lod) {
    const [, along] = SOLIDS.benches[0];
    if (lod === 1) {
      mb.box(STEEL, -0.6, 0.4, -along, 0.6, 0.47, along, { faces: 'xXyzZ', color: TONE.slat });
      mb.box(STEEL, -0.055, 0.52, -along, 0.055, 0.93, along, { faces: 'xXyzZ', color: TONE.slat });
      for (const z of [-0.7, 0.7]) mb.box('concrete', -0.4, 0, z - 0.06, 0.4, 0.4, z + 0.06, { faces: 'xXzZ', color: TONE.cheek, ao: 0.7 });
      return;
    }
    const slat = (x0, x1, y0, y1) => mb.box(STEEL, x0, y0, -along, x1, y1, along, { faces: 'xXyzZ', color: TONE.slat });
    for (const k of [0, 1, 2]) {
      for (const x of [0.225 + k * 0.155, -0.225 - k * 0.155]) slat(x - 0.065, x + 0.065, 0.43, 0.47);
      slat(-0.055, 0.055, 0.53 + k * 0.14, 0.645 + k * 0.14);
    }
    for (const z of [-0.7, 0.7]) {
      const cheek = (x, y0, y1, faces, ao) => mb.box('concrete', -x, y0, z - 0.05, x, y1, z + 0.05, { faces, color: TONE.cheek, ao });
      cheek(0.42, 0, 0.36, 'xXzZ', 0.7);
      cheek(0.6, 0.36, 0.43, 'xXyYzZ', 0.85);
      cheek(0.035, 0.43, 0.9, 'xXzZ', 0.9);
    }
  },

  /** Shut: a box with a rolling shutter and a counter on either side. */
  kiosk(mb, lod, seed) {
    const paint = TONE.kiosks[seed % TONE.kiosks.length];
    const [x, z] = [0.95, 1.3];
    mb.box(STEEL, -1.1, 2.35, -1.45, 1.1, 2.45, 1.45, { faces: 'xXyYzZ', color: TONE.grey });
    if (lod === 2) return void mb.box(STEEL, -x, 0, -z, x, 2.35, z, { faces: 'xXzZ', color: paint, ao: 0.8 });
    mb.box(STEEL, -x, 0.12, -z, x, 2.35, z, { faces: 'xXzZ', color: paint, ao: 0.85 });
    mb.box('concrete', -x - 0.03, 0, -z - 0.03, x + 0.03, 0.12, z + 0.03, { faces: 'xXyzZ', color: TONE.cheek, ao: 0.6 });
    for (const s of [1, -1]) {
      const face = (material, d, z0, z1, y0, y1, look) => {
        const c = [[s * (x + d), y0, s * z1], [s * (x + d), y0, s * z0], [s * (x + d), y1, s * z0], [s * (x + d), y1, s * z1]];
        mb.face(material, c, look);
      };
      face('shutter', 0.012, -1.16, 1.16, 1.0, 1.92, { color: TONE.shutter, ao: 0.85 });
      if (lod) continue;
      face(STEEL, 0.012, -1.2, 1.2, 1.98, 2.3, { color: dimmed(TONE.white, 0.8), ao: 0.8 }); // board without a name
      face(STEEL, 0.012, -1.16, 1.16, 0.2, 0.88, { color: dimmed(paint, 0.82), ao: 0.7 });
      mb.box(STEEL, s > 0 ? x : -x - 0.14, 0.92, -1.22, s > 0 ? x + 0.14 : -x, 0.97, 1.22, { faces: 'xXyYzZ', color: TONE.grey });
      mb.box(STEEL, s > 0 ? x : -x - 0.05, 1.0, -0.05, s > 0 ? x + 0.05 : -x, 1.08, 0.05, { faces: 'xXyzZ', color: TONE.black });
    }
    // Door at one end.
    if (lod === 0) mb.quad(STEEL, [-0.38, 0.14, z + 0.01], [0.38, 0.14, z + 0.01], [0.38, 2.05, z + 0.01], [-0.38, 2.05, z + 0.01], { color: dimmed(paint, 0.7), ao: 0.85 });
  },

  /** Trough of dark stone with a wall in the middle and taps on both sides. */
  taps(mb, lod) {
    const [x, z, , top] = SOLIDS.taps[0];
    const [rim, deep] = [0.06, 0.16];
    mb.box('stone_chlorite', -x, 0, -z, x, top, z, { faces: lod ? 'xXyzZ' : 'xXzZ', ao: 0.8 });
    mb.box('stone_chlorite', -0.1, lod ? top : top - deep, -1.05, 0.1, 1.3, 1.05, { faces: 'xXyzZ' });
    if (lod) return;
    for (const s of [1, -1]) {
      const [a, b] = [0.1, x - rim]; // the basin between the wall and the rim
      const flat = (x0, x1, y, look) => mb.face('stone_chlorite', [[Math.min(s * x0, s * x1), y, z], [Math.max(s * x0, s * x1), y, z], [Math.max(s * x0, s * x1), y, -z], [Math.min(s * x0, s * x1), y, -z]], look);
      flat(b, x, top, {});
      flat(a, b, top - deep, { color: TONE.basin, ao: 0.55 });
      const inner = [[s * b, top - deep, s * -z], [s * b, top - deep, s * z], [s * b, top, s * z], [s * b, top, s * -z]];
      mb.face('stone_chlorite', inner, { ao: 0.6 });
      for (const k of [-0.75, -0.25, 0.25, 0.75]) {
        const x0 = s > 0 ? 0.1 : -0.24;
        mb.box(STEEL, x0, 1.0, k - 0.015, x0 + 0.14, 1.03, k + 0.015, { faces: 'xXyYzZ', color: TONE.tap });
        mb.box(STEEL, s * 0.225 - 0.015, 0.95, k - 0.015, s * 0.225 + 0.015, 1.06, k + 0.015, { faces: 'xXyzZ', color: TONE.tap });
      }
    }
  },

  bins(mb, lod) {
    [-0.27, 0.27].forEach((z, i) => {
      const look = { color: TONE.bins[i], ao: 0.85 };
      if (lod) return void mb.box(STEEL, -0.2, 0.12, z - 0.2, 0.2, 0.88, z + 0.2, { faces: 'xXyzZ', ...look });
      mb.cylinder(STEEL, 0, z, 0.14, 0.76, 0.16, 0.2, 8, { ...look, caps: 'bottom' });
      mb.cylinder(STEEL, 0, z, 0.76, 0.88, 0.215, 0.12, 8, { color: dimmed(TONE.bins[i], 0.8), caps: 'top' });
    });
    if (lod === 0) for (const z of [-0.5, 0, 0.5]) mb.box(STEEL, -0.02, 0, z - 0.02, 0.02, 0.92, z + 0.02, { faces: 'xXyzZ', color: TONE.grey });
  },

  /** Flat cart of the porters, with a few sacks. */
  trolley(mb, lod, seed) {
    const cart = { color: TONE.cart };
    mb.box(STEEL, -0.6, 0.67, -1.3, 0.6, 0.76, 1.3, { faces: 'xXyYzZ', ...cart });
    for (const [x, z] of [[-0.46, -0.85], [0.46, -0.85], [-0.46, 0.85], [0.46, 0.85]]) {
      if (lod) mb.box(STEEL, x - 0.04, 0, z - 0.24, x + 0.04, 0.5, z + 0.24, { faces: 'xXzZ', color: TONE.black });
      else mb.within([0, 1, 0, x, 1, 0, 0, 0.28, 0, 0, -1, z], () => mb.cylinder(STEEL, 0, 0, -0.04, 0.04, 0.28, 0.28, 10, { color: TONE.black, caps: 'both' }));
    }
    if (lod === 0) {
      for (const z of [-0.85, 0.85]) mb.box(STEEL, -0.42, 0.25, z - 0.03, 0.42, 0.31, z + 0.03, { faces: 'yYzZ', color: TONE.black });
      for (const x of [-0.3, 0.3]) for (const z of [-0.85, 0.85]) mb.box(STEEL, x - 0.03, 0.31, z - 0.05, x + 0.03, 0.67, z + 0.05, { faces: 'xXzZ', ...cart, ao: 0.7 });
      mb.tube(STEEL, [[-0.4, 0.72, 1.28], [-0.4, 1.12, 1.5], [0.4, 1.12, 1.5], [0.4, 0.72, 1.28]], 0.02, 5, cart);
    }
    [[-0.22, -0.62], [0.24, -0.5], [-0.2, 0.2], [0.23, 0.32]].forEach(([x, z], i) => sack(mb, lod, x, z, 0.17 * (grain(seed, i) - 0.5), 0.3 + 0.06 * grain(seed + 1, i)));
  },
};

/** Sack or parcel sewn into jute, 0.42 x 0.7 m, lying on the deck. */
function sack(mb, lod, x, z, turn, high) {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  mb.within([c, 0, s, x, 0, 1, 0, 0.76, -s, 0, c, z], () => {
    const look = { color: TONE.sack, ao: 0.9 };
    if (lod) return void mb.box('fabric', -0.21, 0, -0.34, 0.21, high, 0.34, { faces: 'xXyzZ', ...look });
    const ring = (h, a, b, y) => [[-a, y, -b + h], [-a + h, y, -b], [a - h, y, -b], [a, y, -b + h], [a, y, b - h], [a - h, y, b], [-a + h, y, b], [-a, y, b - h]].reverse();
    const rows = [ring(0.06, 0.2, 0.34, 0), ring(0.08, 0.215, 0.355, high * 0.3), ring(0.08, 0.205, 0.34, high * 0.72), ring(0.07, 0.13, 0.27, high)];
    rows.slice(1).forEach((up, k) => rows[k].forEach((p, i) => mb.face('fabric', [p, rows[k][(i + 1) % 8], up[(i + 1) % 8], up[i]], { ...look, ao: [0.6, 0.85, 1][k] })));
    mb.face('fabric', rows[3], look);
  });
}

/** Pole with a tube lamp on either side, on the open part of a platform. */
export const LAMP = Object.freeze({ radius: 0.075, height: 4.9 });
export function lampPost(mb, lod) {
  const { radius: r, height } = LAMP;
  if (lod) {
    mb.box(STEEL, -r, 0, -r, r, height, r, { faces: 'xXzZ', color: TONE.grey, ao: 0.8 });
    return void mb.box(STEEL, -1.15, 4.58, -0.04, 1.15, 4.7, 0.04, { faces: lod === 1 ? 'yYzZ' : 'zZ', color: TONE.white });
  }
  mb.cylinder(STEEL, 0, 0, 0, height, r, r * 0.8, 6, { color: TONE.grey, caps: 'top' });
  mb.box('concrete', -0.17, 0, -0.17, 0.17, 0.12, 0.17, { faces: 'xXyzZ', color: TONE.cheek, ao: 0.7 });
  mb.box(STEEL, -1.15, 4.66, -0.025, 1.15, 4.71, 0.025, { faces: 'yYzZ', color: TONE.grey });
  for (const s of [1, -1]) mb.box(STEEL, s > 0 ? 0.45 : -1.15, 4.57, -0.05, s > 0 ? 1.15 : -0.45, 4.66, 0.05, { faces: 'xXyYzZ', color: TONE.lamp });
}

// --- boards ---

/** Name board on two posts: width, height, height of its lower edge. */
export const NAME = Object.freeze({ width: 2.6, height: 1.45, post: 0.05, depth: 0.06 });
/** Yellow, black letters: the name in Odia as it is published, below it in Latin letters. The line in Hindi is missing: there is no font for it. */
export function nameBoard(mb, lod, face, { spread, foot }) {
  const { width, height, post, depth } = NAME;
  const [w, y0, y1] = [width / 2, foot, foot + height];
  for (const x of [-spread, spread]) mb.box(STEEL, x - post, 0, -post, x + post, y0, post, { faces: 'xXzZ', color: TONE.grey, ao: 0.8 });
  mb.box(STEEL, -w, y0, -depth / 2, w, y1, depth / 2, { faces: 'xXyYzZ', color: TONE.yellow });
  if (lod === 2) return;
  for (const turned of [false, true]) {
    mb.within(turned ? [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0] : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], () => {
      const z = depth / 2;
      const field = (x0, a, x1, b, d, look) => mb.quad(look.uv ? 'sign' : STEEL, [x0, a, d], [x1, a, d], [x1, b, d], [x0, b, d], look);
      if (face) {
        // The whole field in the colour of the lettering's own background, taken from its margin.
        const [u0, v0, u1, v1] = face.uv;
        const at = [u0 + (u1 - u0) * 0.02, v0 + (v1 - v0) * 0.04];
        field(-w + 0.04, y0 + 0.04, w - 0.04, y1 - 0.04, z + 0.002, { uv: [at, at, at, at] });
        lettering(mb, face, { half: w - 0.25, y0: y0 + 0.66, y1: y1 - 0.08, z: z - 0.004 });
      }
      word(mb, 'PURI', 0, y0 + 0.17, 0.43, z + 0.007, TONE.letter);
      if (lod) return;
      for (const [x0, a, x1, b] of [[-w + 0.02, y0 + 0.02, w - 0.02, y0 + 0.05], [-w + 0.02, y1 - 0.05, w - 0.02, y1 - 0.02], [-w + 0.02, y0 + 0.05, -w + 0.05, y1 - 0.05], [w - 0.05, y0 + 0.05, w - 0.02, y1 - 0.05]]) field(x0, a, x1, b, z + 0.005, { color: TONE.letter });
    });
  }
}

/** Number of a platform, white on blue, hanging from the roof. y: of the steel it hangs from. */
export const NUMBER = Object.freeze({ size: 0.62, foot: 2.5, depth: 0.05 });
export function numberBoard(mb, lod, number, y) {
  if (lod === 2) return;
  const { size, foot, depth } = NUMBER;
  const h = size / 2;
  mb.box(STEEL, -h, foot, -depth / 2, h, foot + size, depth / 2, { faces: 'xXyYzZ', color: TONE.number });
  if (lod) return;
  for (const x of [-0.2, 0.2]) mb.box(STEEL, x - 0.01, foot + size, -0.01, x + 0.01, y, 0.01, { faces: 'xXzZ', color: TONE.black });
  for (const turned of [false, true]) {
    mb.within(turned ? [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0] : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], () => {
      word(mb, String(number), 0, foot + 0.11, 0.4, depth / 2 + 0.005, TONE.white);
      const line = (x0, y0, x1, y1) => mb.quad(STEEL, [x0, y0, depth / 2 + 0.004], [x1, y0, depth / 2 + 0.004], [x1, y1, depth / 2 + 0.004], [x0, y1, depth / 2 + 0.004], { color: TONE.white });
      line(-h + 0.03, foot + 0.03, h - 0.03, foot + 0.045);
      line(-h + 0.03, foot + size - 0.045, h - 0.03, foot + size - 0.03);
    });
  }
}

const bar = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** Piece of a bow round (cx, cy) with half axes rx, ry on the outside and thickness t, between two angles in degrees. */
const bow = (cx, cy, rx, ry, t, from, to, n) => {
  const at = (k, d) => {
    const a = ((from + ((to - from) * k) / n) * Math.PI) / 180;
    return [cx + (rx - d) * Math.cos(a), cy + (ry - d) * Math.sin(a)];
  };
  return range(n, (k) => [at(k, 0), at(k + 1, 0), at(k + 1, t), at(k, t)]);
};
const P = [bar(0, 0, 0.19, 1), bar(0.19, 0.83, 0.37, 1), bar(0.19, 0.42, 0.37, 0.59), ...bow(0.37, 0.71, 0.29, 0.29, 0.17, -90, 90, 6)];
/** [width, strokes] in a box of height 1. */
const GLYPHS = {
  P: [0.66, P],
  U: [0.74, [bar(0, 0.34, 0.19, 1), bar(0.55, 0.34, 0.74, 1), ...bow(0.37, 0.34, 0.37, 0.34, 0.18, 180, 360, 7)]],
  R: [0.72, [...P, [[0.49, 0], [0.72, 0], [0.46, 0.46], [0.25, 0.46]]]],
  I: [0.19, [bar(0, 0, 0.19, 1)]],
  1: [0.42, [bar(0.2, 0, 0.4, 1), [[0, 0.68], [0.2, 0.8], [0.2, 1], [0, 0.86]]]],
  2: [0.6, [...bow(0.3, 0.7, 0.3, 0.3, 0.17, -35, 170, 5), [[0, 0.15], [0.25, 0.15], [0.546, 0.528], [0.406, 0.625]], bar(0, 0, 0.6, 0.17)]],
  3: [0.6, [...bow(0.28, 0.735, 0.28, 0.265, 0.16, -80, 155, 5), ...bow(0.28, 0.29, 0.32, 0.29, 0.17, -155, 85, 6)]],
  4: [0.66, [bar(0.38, 0, 0.56, 1), bar(0, 0.2, 0.38, 0.36), bar(0.56, 0.2, 0.66, 0.36), [[0, 0.36], [0.2, 0.36], [0.38, 0.72], [0.38, 1]]]],
  5: [0.6, [bar(0.06, 0.84, 0.56, 1), bar(0.06, 0.48, 0.23, 0.84), ...bow(0.28, 0.31, 0.32, 0.31, 0.17, -155, 115, 7)]],
  6: [0.6, [...bow(0.3, 0.3, 0.3, 0.3, 0.17, 0, 360, 10), ...bow(0.56, 0.36, 0.56, 0.64, 0.17, 105, 182, 4)]],
};

/** A word or a number centred on x, its foot at y, in front of local z. */
function word(mb, text, x, y, size, z, color) {
  const glyphs = [...text].map((c) => GLYPHS[c]);
  const gap = 0.13;
  let at = x - ((glyphs.reduce((sum, [w]) => sum + w, 0) + gap * (glyphs.length - 1)) * size) / 2;
  mb.within(translation(0, y, z), () => {
    for (const [w, strokes] of glyphs) {
      for (const q of strokes) mb.face(STEEL, q.map(([u, v]) => [at + u * size, v * size, 0]), { color });
      at += (w + gap) * size;
    }
  });
}
