// What people keep in their yards, and what lies about on vacant ground: sheds, tanks on stands, pumps, washing, building
// material. Small things that the street has as well are drawn by its own models.
//
// Origin on the ground under the middle, front +z; detail 0 for close by, 1 for across the street.

import { MeshBuilder, placement } from '../shared/mesh_builder.js';
import { Rng } from '../shared/rng.js';
import { CLUTTER, CLUTTER_MODELS } from '../street/clutter_models.js';
import { HOME, HOME_MODELS, LAUNDRY } from '../street/home_models.js';
import { BENCH, KERB } from './panels.js';

const BED = 0.12; // m that things go down into the ground

/** Half width, half depth, height in front and at the back of a shed. */
const SHED = Object.freeze([1.2, 0.95, 2.12, 1.8]);
/** Pier or legs: half width and height; tank: radius and height. */
const TANK = Object.freeze({ half: 0.48, pier: 1.5, legs: 2.05, r: 0.46, h: 1.02 });
/** Heights of the braces between the legs. */
const BRACES = Object.freeze([0.75, 1.45]);
/** Columns of a building that was begun: half width, heights. */
const COLUMN = Object.freeze({ half: 0.115, heights: [2.75, 0.95] });
/** Slabs of a path: half length, half width, height. */
export const SLAB = Object.freeze([0.47, 0.42, 0.035]);
/** Radius and height of the seat around an old tree. */
export const SEAT = Object.freeze([1.65, 0.44]);
/** Heap of broken bricks: radius and height of what is walked on, and of its middle. */
const HEAP = Object.freeze([[1.05, 0.2], [0.55, 0.42]]);

const made = (draw) => (detail) => {
  const mb = new MeshBuilder();
  draw(mb, detail);
  return mb.build();
};
/** One of the things of src/street, in the detail that fits. */
const street = (models, name, rich, plain) => made((mb, detail) => models[name](mb, detail === 0 ? rich : plain));

/** A cooking place or store against the weather: thin walls, a door of planks, a sloping roof with stones on it. */
function shed(variant) {
  const [w, d, front, back] = SHED;
  const [skin, color, roof] = [['brick', 0xc6e4e6, 0xb7b2a8], ['laterite', 0xd2f0f6, 0xa8705a], ['plaster_stained', 0xc9c2b2, 0xc4c0b6]][variant];
  return made((mb, detail) => {
    const o = { color, aos: [0.6, 0.6, 1, 1] };
    const slope = (z) => back + ((front - back) * (z + d)) / (2 * d);
    mb.face(skin, [[-w, -BED, d], [w, -BED, d], [w, front, d], [-w, front, d]], o);
    mb.face(skin, [[w, -BED, -d], [-w, -BED, -d], [-w, back, -d], [w, back, -d]], o);
    mb.face(skin, [[w, -BED, d], [w, -BED, -d], [w, back, -d], [w, front, d]], o);
    mb.face(skin, [[-w, -BED, -d], [-w, -BED, d], [-w, front, d], [-w, back, -d]], o);
    // The door is set off to one side, with a dark gap above it.
    const [a, b] = [-w + 0.28, -w + 1.02];
    if (detail === 0) {
      mb.box('wood', a, 0.03, d, b, 1.72, d + 0.03, { faces: 'xXyz', color: 0x9a8468 });
      for (const y of [0.35, 1.3]) mb.box('wood', a + 0.03, y, d + 0.03, b - 0.03, y + 0.09, d + 0.045, { faces: 'yYz', color: 0x857052 });
      mb.face('interior_dark', [[a, 1.72, d + 0.004], [b, 1.72, d + 0.004], [b, 1.84, d + 0.004], [a, 1.84, d + 0.004]], {});
      mb.face('interior_dark', [[0.3, 1.35, d + 0.004], [0.75, 1.35, d + 0.004], [0.75, 1.68, d + 0.004], [0.3, 1.68, d + 0.004]], {});
    } else mb.face('wood', [[a, 0, d + 0.01], [b, 0, d + 0.01], [b, 1.78, d + 0.01], [a, 1.78, d + 0.01]], { color: 0x9a8468 });
    // Sheets run down the slope and stand over all around.
    const [x, z0, z1] = [w + 0.16, -d - 0.2, d + 0.3];
    const [y0, y1] = [slope(z0) + 0.02, slope(z1) + 0.02];
    const l = Math.hypot(z1 - z0, y1 - y0);
    mb.face('metal_sheet', [[-x, y1, z1], [x, y1, z1], [x, y0, z0], [-x, y0, z0]], { color: roof, uv: [[-x, 0], [x, 0], [x, l], [-x, l]] });
    mb.face('metal_sheet', [[x, y1 - 0.02, z1], [-x, y1 - 0.02, z1], [-x, y0 - 0.02, z0], [x, y0 - 0.02, z0]], { color: roof, ao: 0.55, uv: [[x, 0], [-x, 0], [-x, l], [x, l]] });
    if (detail > 0) return;
    const rng = new Rng('shed', variant);
    for (let i = 0; i < 4; i++) {
      const [sx, sz] = [(i % 2 ? 1 : -1) * rng.range(0.5, 1.05), rng.range(-0.8, 0.9)];
      mb.within(placement(sx, slope(sz) + 0.02, sz, rng.range(0, 3)), () => mb.box('brick', -0.11, 0, -0.055, 0.11, 0.075, 0.055, { faces: 'xXyzZ', color: 0xbce2e6 }));
    }
  });
}

/** A water tank of plastic: on a pier of masonry, or on four legs of steel. */
function tank(variant) {
  const { half, pier, legs, r, h } = TANK;
  return made((mb, detail) => {
    const n = [14, 7][detail];
    const top = variant === 0 ? pier : legs;
    if (variant === 0) {
      mb.box('plaster_stained', -half, -BED, -half, half, pier - 0.09, half, { faces: 'xXzZ', color: 0xd8d0c0 });
      mb.box('concrete', -half - 0.06, pier - 0.09, -half - 0.06, half + 0.06, pier, half + 0.06, { faces: detail === 0 ? 'xXyYzZ' : 'xXyzZ' });
    } else {
      const steel = { color: 0x7d5a4a };
      for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) mb.box('metal_painted', x * (half - 0.03) - 0.03, -BED, z * (half - 0.03) - 0.03, x * (half - 0.03) + 0.03, legs - 0.06, z * (half - 0.03) + 0.03, { ...steel, faces: 'xXzZ' });
      mb.box('metal_painted', -half, legs - 0.06, -half, half, legs, half, steel);
      for (const y of BRACES) for (const s of [-1, 1]) {
        mb.box('metal_painted', -half + 0.06, y, s * (half - 0.03) - 0.015, half - 0.06, y + 0.04, s * (half - 0.03) + 0.015, { ...steel, faces: detail === 0 ? 'yYzZ' : 'zZ' });
        mb.box('metal_painted', s * (half - 0.03) - 0.015, y, -half + 0.06, s * (half - 0.03) + 0.015, y + 0.04, half - 0.06, { ...steel, faces: detail === 0 ? 'xXyY' : 'xX' });
      }
    }
    const body = detail === 0
      ? [[r * 0.96, 0], [r, 0.05], [r, 0.26], [r * 0.965, 0.29], [r, 0.32], [r, 0.52], [r * 0.965, 0.55], [r, 0.58], [r, 0.78], [r * 0.72, 0.93], [0.17, 0.96], [0.17, h], [0, h]]
      : [[r, 0], [r, 0.78], [0, h]];
    mb.lathe('plastic', body.map(([a, y]) => [a, y + top]), n, { color: variant === 0 ? 0x2b2b2d : 0x2f5f98 });
    // The pipe down to the tap.
    if (detail === 0) mb.box('plastic', half - 0.16, 0.3, half + 0.005, half - 0.13, top + 0.12, half + 0.035, { faces: 'xXz', color: 0xd9d8d2 });
  });
}

/** Broken bricks and mortar, tipped off a cart. */
function rubble(variant) {
  const [[wide, edge], [narrow, high]] = HEAP;
  return made((mb, detail) => {
    const rng = new Rng('rubble', variant);
    const n = [11, 6][detail];
    const skin = variant === 0 ? 'brick' : 'earth';
    const color = [0xb4d0d2, 0xc9b6a2][variant];
    const ring = (r, y) => Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const k = r * rng.range(0.88, 1.08);
      return [Math.cos(a) * k, y * rng.range(0.85, 1.12), Math.sin(a) * k];
    });
    const rows = [ring(wide * 1.18, 0).map(([x, , z]) => [x, -0.05, z]), ring(wide * 0.86, edge * 0.92), ring(narrow * 0.8, high * 0.93)];
    for (let k = 0; k + 1 < rows.length; k++) for (let i = 0; i < n; i++) {
      const [p, q, s, t] = [rows[k][i], rows[k][(i + 1) % n], rows[k + 1][(i + 1) % n], rows[k + 1][i]];
      const o = { color, ao: 0.8 + 0.1 * k };
      mb.tri(skin, q, p, t, o);
      mb.tri(skin, q, t, s, o);
    }
    const tip = [rng.range(-0.1, 0.1), high, rng.range(-0.1, 0.1)];
    for (let i = 0; i < n; i++) mb.tri(skin, rows[2][(i + 1) % n], rows[2][i], tip, { color });
    if (detail > 0) return;
    for (let i = 0; i < 14; i++) {
      const [a, r] = [rng.range(0, 6.28), rng.range(0.15, 1.12) * wide];
      const y = Math.max(0, high * (1 - r / (wide * 1.12)));
      const [l, h, w] = [rng.range(0.05, 0.12), rng.range(0.03, 0.05), rng.range(0.04, 0.06)];
      const lean = placement(Math.cos(a) * r, y - 0.015, Math.sin(a) * r, rng.range(0, 3.1));
      mb.within(lean, () => mb.box(rng.chance(0.75) ? 'brick' : 'concrete', -l, -0.03, -w, l, h + 0.02, w, { faces: 'xXyzZ', color: rng.pick([0xbce2e6, 0xd0e6e2, 0xa6bec0]) }));
    }
  });
}

/** A column of concrete with the rods for the next one standing out of it. */
function column(variant) {
  const { half, heights } = COLUMN;
  const h = heights[variant];
  return made((mb, detail) => {
    mb.box('concrete', -half, -BED, -half, half, h, half, { faces: 'xXyzZ', color: 0xe9e4da });
    if (detail > 0) return;
    const rng = new Rng('column', variant);
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const long = h + rng.range(0.45, 0.62) + (variant ? 0.35 : 0);
      const [bx, bz] = [x * (half - 0.03) + rng.range(-0.05, 0.05), z * (half - 0.03) + rng.range(-0.05, 0.05)];
      mb.tube('metal_bare', [[x * (half - 0.03), h - 0.05, z * (half - 0.03)], [bx, long, bz]], 0.007, 3, { color: 0x9a6a50, caps: false });
    }
  });
}

/** The round seat of masonry around an old tree, limewashed, with a red edge. People sit on it in the shade. */
function seat(detail) {
  const mb = new MeshBuilder();
  const [r, h] = SEAT;
  const n = [22, 10][detail];
  mb.lathe('plaster_stained', [[r, -BED], [r, h - 0.07]], n, { color: 0xf3ede0, ao: 0.82 });
  mb.lathe('plaster', detail === 0 ? [[r, h - 0.07], [r + 0.05, h - 0.06], [r + 0.05, h], [r - 0.42, h]] : [[r, h - 0.07], [r + 0.04, h], [r - 0.42, h]], n, { color: 0xb4614c });
  mb.lathe('stone_paving', [[r - 0.42, h], [0.62, h + 0.01]], n, { color: 0xe6dccb });
  mb.lathe('earth', [[0.62, h + 0.01], [0, h + 0.05]], Math.max(6, n >> 1), { ao: 0.8 });
  return mb.build();
}

/** The deep-well pump of the street; from farther away without its spout, but with the lever that stands out behind it. */
function pump(mb, detail) {
  CLUTTER_MODELS.street_hand_pump(mb, detail === 0 ? 0 : 2);
  if (detail === 0) return;
  // The plain shape of the street has neither lever nor bucket, and both are solid here.
  mb.tube('metal_painted', [[0, 1.12, -0.2], [0, 1.2, -0.45], [0, 0.98, -0.58]], 0.018, 3, { color: 0x3c7f9a, caps: false });
  mb.push([1, 0, 0, 0.02, 0, 1, 0, 0, 0, 0, 1, 0.27]);
  mb.lathe('metal_bare', [[0.11, 0.05], [0.15, 0.38], [0, 0.3]], 5, { color: 0xb9bdbf });
  mb.pop();
}

/** One slab of a path from the gate to the door. */
function slab(detail) {
  const mb = new MeshBuilder();
  const [l, w, h] = SLAB;
  mb.box('concrete', -l, -0.03, -w, l, h, w, { faces: detail === 0 ? 'xXyzZ' : 'y', color: 0xf0ebe0 });
  return mb.build();
}

/** Firewood and dry fronds, stacked against a wall. */
function firewood(detail) {
  const mb = new MeshBuilder();
  const rng = new Rng('firewood');
  if (detail > 0) {
    mb.box('bark', -0.7, -0.03, -0.22, 0.7, 0.55, 0.22, { faces: 'xXyzZ', color: 0xc2ad92 });
    return mb.build();
  }
  for (let row = 0; row < 5; row++) for (let i = 0; i < 6 - (row >> 1); i++) {
    const r = rng.range(0.035, 0.06);
    const [y, z] = [0.05 + row * 0.108, -0.19 + i * 0.076 + (row % 2) * 0.03];
    const l = rng.range(0.55, 0.72);
    const dx = rng.range(-0.06, 0.06);
    mb.tube('bark', [[-l + dx, y, z], [l + dx, y + rng.range(-0.02, 0.02), z + rng.range(-0.02, 0.02)]], r, 5, { color: rng.pick([0xcab79c, 0xb9a488, 0xd6c6ac]), caps: true });
  }
  return mb.build();
}

/** @type {Record<string, (detail: 0 | 1) => import('../shared/mesh_builder.js').MeshPart[]>} */
export const fixtures = Object.freeze({
  shed_0: shed(0), shed_1: shed(1), shed_2: shed(2), tank_0: tank(0), tank_1: tank(1), rubble_0: rubble(0), rubble_1: rubble(1),
  column_0: column(0), column_1: column(1), slab, firewood, seat,
  tulsi: street(CLUTTER_MODELS, 'street_tulsi', 0, 2), pump: made(pump), cycle: street(CLUTTER_MODELS, 'street_bicycle', 1, 2),
  bricks: street(CLUTTER_MODELS, 'street_bricks', 0, 1), sand: street(CLUTTER_MODELS, 'street_sand', 0, 1),
  washing: street(HOME_MODELS, 'street_laundry', 0, 1), pots: street(HOME_MODELS, 'street_pots', 1, 2), cot: street(HOME_MODELS, 'street_cot', 0, 2),
});

/** A solid of a thing at scale 1: a box with its half sizes, or something round; from y0 to y1, at (x, z) beside the origin. */
const box = (hx, hz, y1, { x = 0, z = 0, y0 = -0.1 } = {}) => ({ x, z, hx, hz, y0, y1 });
const disc = (r, y1, { x = 0, z = 0, y0 = -0.1 } = {}) => ({ x, z, r, y0, y1 });

/** Legs and braces under a tank: nobody gets in between them. */
const FRAME = [-1, 1].flatMap((s) => {
  const [at, long] = [s * (TANK.half - 0.03), TANK.half - 0.06];
  return [box(0.03, 0.03, TANK.legs, { x: at, z: at }), box(0.03, 0.03, TANK.legs, { x: at, z: -at }),
    ...BRACES.flatMap((y0) => [box(long, 0.015, y0 + 0.04, { z: at, y0 }), box(0.015, long, y0 + 0.04, { x: at, y0 })])];
});

/** What is solid of each thing: above a step nowhere more than a quarter of a metre from what is seen. Slabs are walked on without noticing them. */
export const SOLIDS = Object.freeze({
  kerb: [disc(KERB, 0.36)],
  bench: [box(BENCH[0], BENCH[1], 0.46), box(BENCH[0], 0.0275, BENCH[2], { z: -BENCH[1] + 0.0275, y0: 0.4 })],
  shed: [box(SHED[0], SHED[1], (SHED[2] + SHED[3]) / 2)],
  tank_0: [box(TANK.half, TANK.half, TANK.pier), disc(TANK.r, TANK.pier + TANK.h, { y0: TANK.pier })], tank_1: [...FRAME, disc(TANK.r, TANK.legs + TANK.h, { y0: TANK.legs })],
  rubble: HEAP.map(([r, h]) => disc(r, h)), column_0: [box(COLUMN.half, COLUMN.half, COLUMN.heights[0])], column_1: [box(COLUMN.half, COLUMN.half, COLUMN.heights[1])],
  seat: [disc(SEAT[0], SEAT[1])], slab: [], firewood: [box(0.7, 0.24, 0.55)],
  tulsi: [box(0.4, 0.4, 0.14), box(0.3, 0.3, 0.26), box(0.25, 0.25, 0.92)], pump: [disc(0.58, 0.09), disc(0.16, 1.2, { z: -0.1 }), disc(0.11, 1.2, { z: -0.4, y0: 1 }), disc(0.15, 0.33, { x: 0.02, z: 0.27 })],
  // Wheels and frame, saddle, handlebar.
  cycle: [box(0.06, 0.86, 0.7, { z: 0.015, y0: 0.12 }), box(0.09, 0.14, 0.92, { z: -0.21, y0: 0.6 }), box(0.19, 0.09, 1, { z: 0.29, y0: 0.88 })],
  // One steps onto the heap; the shovel that sticks in it leans.
  bricks: [box(...CLUTTER.street_bricks)], sand: [disc(0.62, 0.26), disc(0.36, 0.42), disc(0.09, 0.66, { x: 0.37, z: 0.17, y0: 0.3 }), disc(0.09, 0.98, { x: 0.54, z: 0.26, y0: 0.6 })],
  washing: [-1, 1].map((s) => disc(LAUNDRY.r + 0.005, LAUNDRY.height, { x: s * LAUNDRY.post })), pots: [box(HOME.street_pots[0] - 0.04, HOME.street_pots[1] - 0.03, 0.44)], cot: [box(...HOME.street_cot)],
});
export const solidsOfThing = (name) => SOLIDS[name] ?? SOLIDS[name.replace(/_\d+$/, '')];
export const heightOf = (name) => (name.startsWith('tank') ? TANK.legs + TANK.h : solidsOfThing(name).reduce((h, s) => Math.max(h, s.y1), 0));
