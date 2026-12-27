// What the forecourt of a railway station has besides stalls: boards for the stands of rickshaws and for fares, a shed for those
// who wait, seats of masonry around trees, kerbs, chains, luggage. All MODELLED and generic. Boards show pictures; words come
// from the sign atlas if it has them. No fare is stated: its fields are blank.
//
// Origin on the ground under the middle, front +z. Those with draw(mb, lod, o) are drawn into their tile, see `single` in scenes.js.

import { METAL, THING, ball, move } from './goods.js';
import { PAINT, board } from './steel.js';

const BLUE = 0x1f5a96;
const CREAM = 0xeae0c8;

/** Half the width, half the depth, height. */
export const LUGGAGE = Object.freeze({ street_luggage: [0.62, 0.25, 0.7] });
export const BOARDS = Object.freeze({
  stand: Object.freeze({ width: 1.5, height: 1, bottom: 2.3 }),
  fares: Object.freeze({ width: 1.7, height: 1.25, bottom: 0.95 }),
});
/** A shed of so many bays with a bench in each: half its length and depth, middles of its posts and benches. */
export const shedOf = (bays) => ({
  x: bays * 2.133 + 0.4, z: 1.55, posts: Array.from({ length: bays + 1 }, (_, i) => (i - bays / 2) * 4.266), post: 1.2,
  benches: Array.from({ length: bays }, (_, i) => (i - (bays - 1) / 2) * 4.266), bench: 1.35, eaves: 2.6, ridge: 3.15,
});
export const SEAT = Object.freeze({ height: 0.46, wide: 0.52 });
export const KERB = 0.15;
export const CHAIN = Object.freeze({ span: 2.2, height: 0.72, r: 0.04 });

/** Suitcase, travelling bag, bundle of cloth, lunch box. */
function luggage(mb, lod) {
  const [navy, maroon, cloth] = [0x2f4d74, 0x7d333a, 0xc98f3a];
  if (lod === 2) {
    mb.box(THING, -0.58, 0, -0.13, -0.16, 0.66, 0.12, { color: navy, faces: 'xXyzZ' });
    mb.box(THING, -0.12, 0, -0.22, 0.56, 0.3, 0.22, { color: 0x8f5a3a, faces: 'xXyzZ' });
    return;
  }
  mb.box(THING, -0.58, 0.04, -0.12, -0.16, 0.66, 0.11, { color: navy });
  if (lod === 0) {
    for (let i = 0; i < 4; i++) mb.box(THING, -0.545 + i * 0.1, 0.08, 0.11, -0.505 + i * 0.1, 0.62, 0.122, { color: 0x3a5c86, faces: 'xXyYz' });
    for (const x of [-0.53, -0.21]) mb.box('rubber', x - 0.025, 0, -0.09, x + 0.025, 0.045, 0.08, { faces: 'xXzZ' });
    mb.tube(METAL, [[-0.45, 0.66, -0.04], [-0.45, 0.7, -0.04], [-0.29, 0.7, -0.04], [-0.29, 0.66, -0.04]], 0.011, 5, { color: 0x3a3d40 });
  }
  // The bag lies along x, its section a little flat.
  const n = lod === 0 ? 10 : 6;
  mb.within([0, 1.05, 0, -0.12, 0.92, 0, 0, 0.13, 0, 0, 1, 0.1], () => mb.lathe('fabric', lod === 0 ? [[0, 0], [0.1, 0.012], [0.135, 0.06], [0.14, 0.27], [0.135, 0.46], [0.1, 0.51], [0, 0.52]] : [[0, 0], [0.135, 0.05], [0.135, 0.47], [0, 0.52]], n, { color: maroon, smooth: true }));
  if (lod === 0) for (const x of [0.02, 0.28]) mb.tube('fabric', [[x, 0.02, 0.215], [x, 0.18, 0.235], [x + 0.03, 0.31, 0.12], [x, 0.24, 0]], 0.012, 4, { color: 0x3c1f22 });
  ball(mb, 0.33, 0.15, -0.09, 0.17, cloth, { n: lod === 0 ? 10 : 6, tall: 0.88 });
  if (lod === 0) {
    for (const [a, c] of [[0.5, 0xc98f3a], [2.4, 0xd9a552], [4.3, 0xc98f3a]]) mb.tri('fabric', [0.33, 0.29, -0.09], [0.33 + Math.cos(a) * 0.1, 0.37, -0.09 + Math.sin(a) * 0.1], [0.33 + Math.cos(a + 0.7) * 0.09, 0.35, -0.09 + Math.sin(a + 0.7) * 0.09], { color: c });
    mb.within(move(0.53, 0, 0.13), () => mb.lathe('metal_bare', [[0.055, 0], [0.06, 0.07], [0.056, 0.075], [0.06, 0.08], [0.06, 0.15], [0.05, 0.18], [0, 0.185]], 9));
  }
}

/** Vehicles seen from the side, facing left, one unit long: convex pieces, holes in the colour of the board, wheels [x, y, r]. */
const PICTURES = {
  auto: {
    body: [[[0.02, 0.14], [0.5, 0.14], [0.5, 0.42], [0.44, 0.6], [0.02, 0.6]], [[-0.3, 0.53], [0.02, 0.53], [0.02, 0.6], [-0.22, 0.6]], [[-0.42, 0.32], [-0.36, 0.32], [-0.24, 0.56], [-0.3, 0.56]], [[-0.48, 0.13], [-0.25, 0.13], [-0.25, 0.3], [-0.42, 0.35]], [[-0.25, 0.13], [0.02, 0.13], [0.02, 0.21], [-0.25, 0.21]]],
    holes: [[[0.06, 0.27], [0.25, 0.27], [0.25, 0.52], [0.06, 0.52]]], wheels: [[-0.35, 0.075, 0.075], [0.31, 0.075, 0.075]],
  },
  toto: {
    body: [
      [[-0.44, 0.57], [0.5, 0.57], [0.46, 0.65], [-0.36, 0.65]], [[-0.42, 0.13], [0.5, 0.13], [0.5, 0.21], [-0.42, 0.21]], [[-0.47, 0.13], [-0.38, 0.13], [-0.36, 0.42], [-0.43, 0.42]],
      ...[-0.38, -0.02, 0.24, 0.47].map((x) => [[x - 0.015, 0.21], [x + 0.015, 0.21], [x + 0.015, 0.57], [x - 0.015, 0.57]]),
      [[0, 0.21], [0.19, 0.21], [0.19, 0.29], [0, 0.29]], [[0.28, 0.21], [0.47, 0.21], [0.47, 0.42], [0.28, 0.29]],
    ],
    holes: [], wheels: [[-0.37, 0.065, 0.065], [0.33, 0.065, 0.065]],
  },
  car: {
    body: [[[-0.5, 0.11], [0.5, 0.11], [0.5, 0.29], [-0.5, 0.25]], [[-0.26, 0.26], [0.38, 0.28], [0.22, 0.47], [-0.1, 0.47]]],
    holes: [[[-0.18, 0.29], [0.03, 0.29], [0.03, 0.43], [-0.08, 0.43]], [[0.07, 0.29], [0.29, 0.29], [0.19, 0.43], [0.07, 0.43]]], wheels: [[-0.3, 0.085, 0.085], [0.31, 0.085, 0.085]],
  },
};
/** One of them on a board, `w` wide, its lowest point at (x, y). */
function picture(mb, name, x, y, z, w, lod, paper = BLUE, ink = 0xf4f3ec) {
  const { body, holes, wheels } = PICTURES[name];
  const at = (up) => ([a, b]) => [x + a * w, y + b * w, z + up];
  for (const p of body) mb.face(METAL, p.map(at(0)), { color: ink });
  if (lod === 0) for (const p of holes) mb.face(METAL, p.map(at(0.002)), { color: paper });
  const n = lod === 0 ? 14 : 6;
  for (const [a, b, r] of wheels) mb.face(METAL, Array.from({ length: n }, (_, i) => at(0.003)([a + r * Math.cos((i / n) * 2 * Math.PI), b + r * Math.sin((i / n) * 2 * Math.PI)])), { color: ink });
}

/** A face of the sign atlas on a board, as large as it fits; nothing if there is none. */
function lettering(mb, face, x, y, z, w, h) {
  if (!face) return;
  const k = Math.min(w / face.width, h / face.height) / 2;
  const [a, b] = [face.width * k, face.height * k];
  const [u0, v0, u1, v1] = face.uv;
  mb.quad('sign', [x - a, y - b, z], [x + a, y - b, z], [x + a, y + b, z], [x - a, y + b, z], { uv: [[u0, v1], [u1, v1], [u1, v0], [u0, v0]] });
}
const FRONT = 0.068; // m: in front of the plate of board() in steel.js

/** @type {Record<string, (mb: import('../shared/mesh_builder.js').MeshBuilder, lod: 0 | 1, o: any) => void>} */
const DRAW = {
  /** Which rickshaws wait here. */
  stand(mb, lod, { vehicle, face }) {
    const { width, height, bottom } = BOARDS.stand;
    board(mb, { width, height, bottom, color: BLUE, rim: PAINT.white }, null, lod);
    picture(mb, vehicle, 0, bottom + (face ? 0.36 : 0.18), FRONT, face ? 0.92 : 1.1, lod);
    lettering(mb, face, 0, bottom + 0.19, FRONT, width * 0.94, 0.25);
  },
  /** Fares, by vehicle; the fields are blank. */
  fares(mb, lod, { face }) {
    const { width, height, bottom } = BOARDS.fares;
    const [w, top] = [width / 2, bottom + height];
    board(mb, { width, height, bottom, color: 0xf3f1e8, rim: BLUE }, null, lod);
    const flat = (x0, y0, x1, y1, color, up = 0) => mb.quad(METAL, [x0, y0, FRONT + up], [x1, y0, FRONT + up], [x1, y1, FRONT + up], [x0, y1, FRONT + up], { color });
    flat(-w, top - 0.26, w, top, BLUE);
    lettering(mb, face, 0, top - 0.13, FRONT + 0.004, width * 0.94, 0.2);
    const row = (height - 0.26) / 3;
    ['auto', 'toto', 'car'].forEach((name, i) => {
      const y = bottom + row * (2 - i);
      picture(mb, name, -w + 0.3, y + 0.05, FRONT, 0.36, lod, 0xf3f1e8, 0x33404c);
      if (i < 2) flat(-w + 0.04, y - 0.006, w - 0.04, y + 0.006, 0x8b9298);
    });
    for (const x of [-w + 0.6, 0.3]) flat(x - 0.006, bottom + 0.04, x + 0.006, top - 0.3, 0x8b9298);
  },
  /** Roof of sheets on steel posts, benches back to back below it. */
  shed(mb, lod, { bays }) {
    const { x: lx, z: lz, posts, post, benches, bench, eaves, ridge } = shedOf(bays);
    const steel = { color: 0x5b7f8c };
    const n = lod === 0 ? 8 : 4;
    for (const x of posts) {
      for (const s of [-1, 1]) mb.cylinder(METAL, x, s * post, 0, eaves + 0.08, 0.05, 0.05, n, { ...steel, caps: 'none' });
      mb.tube(METAL, [[x, eaves + 0.02, -post], [x, eaves + 0.02, post]], 0.035, lod === 0 ? 6 : 4, steel);
      if (lod === 0) for (const s of [-1, 1]) mb.tube(METAL, [[x, eaves + 0.02, s * 0.1], [x, ridge - 0.06, 0]], 0.025, 5, steel);
    }
    for (const s of [-1, 1]) {
      const [low, high] = [[s * lz, eaves], [0, ridge]];
      // Both sides of the sheet: lit from above, dark below.
      const at = (x, [z, y], up) => [x, y + up, z];
      const corners = (up) => [at(-lx * s, low, up), at(lx * s, low, up), at(lx * s, high, up), at(-lx * s, high, up)];
      mb.quad('metal_sheet', ...corners(0.02), { color: 0xb7c2c6 });
      mb.quad('metal_sheet', ...corners(0).reverse(), { color: 0x8f999c, ao: 0.7 });
      if (lod === 0) for (const t of [0.12, 0.6]) mb.tube(METAL, [-1, 1].map((k) => [k * (lx - 0.15), eaves + (ridge - eaves) * t - 0.03, s * lz * (1 - t)]), 0.022, 4, steel);
    }
    for (const x of benches) {
      mb.box('concrete', x - bench, 0.38, -0.49, x + bench, 0.45, 0.49);
      mb.box('concrete', x - bench, 0.45, -0.045, x + bench, 0.86, 0.045, { faces: 'xXyzZ' });
      for (const k of [-0.75, 0.75]) mb.box('concrete', x + k * bench - 0.08, 0, -0.4, x + k * bench + 0.08, 0.38, 0.4, { faces: 'xXzZ' });
    }
  },
  /** Ring of masonry around the kerb of a tree; r: its inner radius. */
  seat(mb, lod, { r }) {
    const { height: h, wide } = SEAT;
    const n = lod === 0 ? 24 : 12;
    const [a, b] = [r, r + wide];
    mb.lathe('plaster_stained', [[b - 0.05, 0], [b - 0.05, h - 0.07]], n, { color: 0xb5523c });
    mb.lathe('concrete', [[b - 0.05, h - 0.07], [b, h - 0.07], [b, h], [a, h], [a, 0.1]], n);
  },
  /** Raised edge, or an island if it is wider. */
  kerb(mb, lod, { halfX, halfZ }) {
    mb.box('kerb', -halfX, 0, -halfZ, halfX, KERB, halfZ, { color: 0xffffff, faces: 'xXyzZ' });
    if (halfZ > 0.3 && halfX > 0.3) mb.quad('paver', [-halfX + 0.12, KERB + 0.003, halfZ - 0.12], [halfX - 0.12, KERB + 0.003, halfZ - 0.12], [halfX - 0.12, KERB + 0.003, -halfZ + 0.12], [-halfX + 0.12, KERB + 0.003, -halfZ + 0.12]);
  },
  /** Chain that sags from post to post, along x. */
  chain(mb, lod, { spans }) {
    const { span, height, r } = CHAIN;
    const x0 = (-spans * span) / 2;
    for (let i = 0; i <= spans; i++) {
      mb.cylinder(METAL, x0 + i * span, 0, 0, height, r, r, lod === 0 ? 8 : 4, { color: i % 2 ? CREAM : 0xb5423a, caps: 'top' });
      if (i === spans) break;
      const n = lod === 0 ? 8 : 3;
      mb.cable(Array.from({ length: n + 1 }, (_, k) => [x0 + (i + k / n) * span, height - 0.07 - 0.16 * (1 - ((2 * k) / n - 1) ** 2), 0]), 0.009, { color: 0x4a4d50 });
    }
  },
};

export const STATION_MODELS = Object.freeze(Object.fromEntries(Object.entries(DRAW).map(([name, draw]) => [name, { draw }])));
export const LUGGAGE_MODELS = Object.freeze({ street_luggage: luggage });
