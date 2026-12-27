// What stands at single mapped points for which the map gives a place but no outline: a bus shelter, a small shrine, a water
// tank, a well. The place is mapped, the form is MODELLED and generic: no names, brands or images. Each is drawn into its tile.
//
// Origin on the ground under the middle, front +z. `solids` as in scenes.js.

import { METAL, THING, move, plate } from './goods.js';
import { disc, rect } from './scenes.js';

const WOOD = 'wood';
const WHITE = 0xf1ede2;
const ROUND = [14, 8];

/** @typedef {{ground: {z: number, halfX: number, halfZ: number}, solids: import('./scenes.js').Solid[], draw: (mb: import('../shared/mesh_builder.js').MeshBuilder, lod: 0 | 1) => void}} Model */

/** Roof on four posts, a bench and a closed back. @type {Model} */
const shelter = {
  ground: { z: 0, halfX: 2.3, halfZ: 0.85 },
  solids: [rect('prop:shelter', 0, -0.74, 2.2, 0.05, 2.1), ...[-2.15, 2.15].map((x) => disc('prop:shelter', x, 0.7, 0.05, 2.5)), rect('prop:bench', 0, -0.43, 1.7, 0.23, 0.45)],
  draw(mb, lod) {
    for (const x of [-2.15, 2.15]) for (const [z, h] of [[-0.74, 2.62], [0.7, 2.47]]) mb.cylinder(METAL, x, z, 0, h, 0.045, 0.045, lod === 0 ? 8 : 4, { color: 0x4d6b7d, caps: 'none' });
    mb.box(METAL, -2.12, 0.45, -0.765, 2.12, 2.05, -0.72, { color: 0xd8dcd6 });
    mb.box(METAL, -2.12, 1.75, -0.72, 2.12, 2.05, -0.71, { color: 0x2f6f8f, faces: 'zy' });
    plate(mb, 'metal_sheet', [[-2.5, 2.46, 1.05], [2.5, 2.46, 1.05], [2.5, 2.66, -1], [-2.5, 2.66, -1]], 0.05, { color: 0xc5cfd2 });
    mb.box('concrete', -1.7, 0.39, -0.6, 1.7, 0.45, -0.2);
    for (const x of [-1.4, 0, 1.4]) mb.box('concrete', x - 0.09, 0, -0.55, x + 0.09, 0.39, -0.25, { faces: 'xXzZ' });
  },
};

/** Two doors, a tank on the roof. @type {Model} */
const toilets = {
  ground: { z: 0.1, halfX: 2.15, halfZ: 1.5 },
  solids: [rect('prop:toilets', 0, 0, 2.05, 1.32, 2.75)],
  draw(mb, lod) {
    mb.box('plaster', -2, 0, -1.25, 2, 2.6, 1.25, { color: 0xdfe6dc, faces: 'xXzZ' });
    mb.box('plaster', -2.05, 0, -1.3, 2.05, 0.35, 1.3, { color: 0x8fa3a0, faces: 'xXyzZ' });
    mb.box('concrete', -2.2, 2.6, -1.45, 2.2, 2.72, 1.5);
    for (const [x, color] of [[-1, 0x3b6ea0], [1, 0xa8506a]]) {
      mb.box('wood_painted', x - 0.42, 0.05, 1.25, x + 0.42, 2.02, 1.29, { color, faces: 'xXyz' });
      if (lod === 0) mb.box('metal_bare', x + 0.28, 0.98, 1.29, x + 0.33, 1.14, 1.32, { faces: 'xXyYz' });
      mb.box('interior_dark', x - 0.3, 2.2, 1.25, x + 0.3, 2.42, 1.262, { faces: 'xXyYz' });
    }
    mb.cylinder(THING, 0.9, -0.4, 2.72, 3.6, 0.52, 0.5, ROUND[lod], { color: 0x23272b, caps: 'top' });
  },
};

/** A machine for cash behind a glass front. @type {Model} */
const kiosk = {
  ground: { z: 0.05, halfX: 1.1, halfZ: 1.05 },
  solids: [rect('prop:kiosk', 0, 0, 1.02, 0.95, 2.8)],
  draw(mb, lod) {
    mb.box('plaster', -1, 0, -0.9, 1, 2.6, 0.9, { color: WHITE, faces: 'xXZ' });
    mb.box('concrete', -1.08, 2.6, -1, 1.08, 2.72, 1.05);
    mb.box(METAL, -1.02, 2.2, 0.86, 1.02, 2.6, 0.94, { color: 0x2f5f9c });
    for (const [x0, x1] of [[-1, -0.86], [-0.06, 0.06], [0.86, 1]]) mb.box(METAL, x0, 0.02, 0.86, x1, 2.2, 0.92, { color: 0xaeb4b6, faces: 'xXzZ' });
    mb.box('plaster', -1, 0, 0.84, 1, 0.1, 0.92, { color: 0x9aa09c, faces: 'yz' });
    for (const [x0, x1] of [[-0.86, -0.06], [0.06, 0.86]]) mb.quad('glass', [x0, 0.1, 0.88], [x1, 0.1, 0.88], [x1, 2.2, 0.88], [x0, 2.2, 0.88]);
    if (lod === 0) mb.box('metal_bare', -0.15, 0.95, 0.92, -0.11, 1.25, 0.95);
    if (lod === 0) mb.box(METAL, 1, 1.7, -0.6, 1.02, 2.1, 0.1, { color: 0xd9dcd8, faces: 'xyYzZ' });
  },
};

/** Four storeys of a stepped roof over one small room, its door closed. @type {Model} */
const shrine = {
  ground: { z: 0.12, halfX: 1.25, halfZ: 1.45 },
  solids: [rect('prop:shrine', 0, 0, 1.2, 1.2, 0.45), rect('prop:shrine', 0, 0, 0.86, 0.86, 3.7), rect('prop:shrine', 0, 1.37, 0.5, 0.2, 0.22)],
  draw(mb, lod) {
    const wash = { color: 0xf0e3c4 };
    mb.box('temple_limewash', -1.2, 0, -1.2, 1.2, 0.45, 1.2, { color: 0xc98a5a, faces: 'xXyzZ' });
    mb.box('stone_khondalite', -0.5, 0, 1.2, 0.5, 0.22, 1.57, { faces: 'xXyz' });
    mb.box('temple_limewash', -0.8, 0.45, -0.8, 0.8, 2, 0.8, { ...wash, faces: 'xXzZ' });
    mb.box('temple_limewash', -0.86, 0.45, -0.86, 0.86, 0.6, 0.86, { color: 0xb4532f, faces: 'xXyzZ' });
    for (const s of [-1, 1]) mb.box('stone_khondalite', s * 0.5 - 0.08, 0.6, 0.8, s * 0.5 + 0.08, 1.7, 0.86, { faces: 'xXyz' });
    mb.box('stone_khondalite', -0.62, 1.7, 0.8, 0.62, 1.84, 0.9, { faces: 'xXyYz' });
    mb.box('wood_painted', -0.42, 0.6, 0.8, 0.42, 1.7, 0.815, { color: 0x6d3f2a, faces: 'z' });
    if (lod === 0) for (let i = 1; i < 6; i++) mb.box('metal_bare', -0.42 + i * 0.14 - 0.008, 0.62, 0.82, -0.42 + i * 0.14 + 0.008, 1.68, 0.836, { faces: 'xXz' });
    for (let k = 0; k < 4; k++) {
      const [w, y] = [0.98 - k * 0.2, 2 + k * 0.3];
      mb.box('temple_limewash', -w, y, -w, w, y + 0.13, w, { color: k % 2 ? 0xf0e3c4 : 0xe6cfa0 });
      if (k < 3) mb.box('temple_limewash', -w + 0.13, y + 0.13, -w + 0.13, w - 0.13, y + 0.3, w - 0.13, { ...wash, faces: 'xXzZ', ao: 0.8 });
    }
    mb.within(move(0, 3.03, 0), () => {
      mb.lathe('temple_limewash', [[0.3, 0], [0.4, 0.08], [0.4, 0.2], [0.22, 0.3], [0.1, 0.33]], ROUND[lod], { ...wash, smooth: true });
      mb.lathe('metal_gilt', [[0.06, 0.33], [0.11, 0.42], [0.05, 0.52], [0.02, 0.64], [0, 0.7]], lod === 0 ? 8 : 5, { smooth: true });
    });
  },
};

const LEGS = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4 + 0.39) * 2.6, Math.sin((i * Math.PI) / 4 + 0.39) * 2.6]);
/** Concrete tank on columns. @type {Model} */
const tank = {
  ground: { z: 0, halfX: 2.8, halfZ: 2.8 },
  solids: [...LEGS.map(([x, z]) => disc('prop:tank_leg', x, z, 0.2, 10.5)), disc('prop:tank_leg', 0, 0, 0.18, 10.5)],
  draw(mb, lod) {
    const n = lod === 0 ? 20 : 10;
    for (const [x, z] of LEGS) mb.cylinder('concrete', x, z, 0, 10.6, 0.19, 0.17, lod === 0 ? 8 : 5, { caps: 'none' });
    mb.cylinder(METAL, 0, 0, 0, 10.8, 0.16, 0.16, lod === 0 ? 8 : 4, { color: 0x6d7f86, caps: 'none' });
    for (const y of [3.6, 7.2]) for (let i = 0; i < 8; i++) {
      const [[ax, az], [bx, bz]] = [LEGS[i], LEGS[(i + 1) % 8]];
      const at = (x, z) => [x, y, z];
      mb.tube('concrete', [at(ax, az), at(bx, bz)], 0.15, 4);
    }
    mb.lathe('plaster_stained', [[0, 10.45], [2.9, 10.45], [3.3, 10.9], [3.3, 14], [3.42, 14], [3.42, 14.15], [2, 14.75], [0, 15]], n, { color: 0xd9d4c6 });
    if (lod > 0) return;
    // The ladder begins out of reach and is held by the beams between the columns.
    const steel = { color: 0x7d8a8f };
    for (const s of [-0.18, 0.18]) {
      mb.tube(METAL, [[3.5, 2.6, s], [3.5, 14.6, s], [3.1, 14.9, s]], 0.02, 4, steel);
      for (const y of [3.6, 7.2]) mb.tube(METAL, [[2.35, y, s], [3.5, y, s]], 0.02, 4, steel);
    }
    for (let y = 2.75; y < 14.4; y += 0.35) mb.tube(METAL, [[3.5, y, -0.18], [3.5, y, 0.18]], 0.012, 3, steel);
  },
};

/** Well with a wall around it, a beam over it and a bucket on a rope. @type {Model} */
const well = {
  ground: { z: 0, halfX: 1.25, halfZ: 1.05 },
  solids: [disc('prop:well', 0, 0, 1, 0.78), ...[-1, 1].map((s) => disc('prop:well', s * 1.08, 0, 0.09, 2.1))],
  draw(mb, lod) {
    const n = lod === 0 ? 18 : 9;
    mb.lathe('plaster_stained', [[1, 0], [1, 0.78], [0.78, 0.78], [0.78, 0]], n, { color: 0xcfc6b4 });
    mb.lathe('interior_dark', [[0.78, 0.12], [0, 0.12]], n);
    for (const s of [-1, 1]) mb.cylinder('concrete', s * 1.08, 0, 0, 2.1, 0.08, 0.07, lod === 0 ? 7 : 4, { caps: 'top' });
    mb.tube(WOOD, [[-1.16, 2, 0], [1.16, 2, 0]], 0.05, lod === 0 ? 7 : 4, { caps: true });
    if (lod > 0) return;
    mb.cable([[0.1, 1.95, 0], [0.12, 1.2, 0.02], [0.1, 0.98, 0]], 0.008, { color: 0xb9a57c });
    mb.within(move(0.1, 0.78, 0.86), () => mb.lathe('metal_bare', [[0.1, 0], [0.14, 0.22], [0.13, 0.22], [0.095, 0.02], [0, 0.02]], 9));
  },
};

/** Low round basin with a bowl in its middle, without water. @type {Model} */
const fountain = {
  ground: { z: 0, halfX: 2.6, halfZ: 2.6 },
  solids: [disc('prop:fountain', 0, 0, 2.55, 0.5), disc('prop:fountain', 0, 0, 0.45, 1.75)],
  draw(mb, lod) {
    const n = lod === 0 ? 24 : 12;
    mb.lathe('plaster', [[2.55, 0], [2.55, 0.42], [2.6, 0.42], [2.6, 0.5], [2.25, 0.5], [2.25, 0.18]], n, { color: 0xd5dcd8 });
    mb.lathe('tile_wall', [[2.25, 0.18], [0, 0.18]], n, { color: 0x86b4c0 });
    mb.lathe('plaster', [[0.45, 0.18], [0.3, 0.35], [0.22, 1.1], [0.95, 1.35], [1, 1.42], [0.85, 1.42], [0.2, 1.24], [0.1, 1.5], [0.14, 1.66], [0, 1.75]], lod === 0 ? 14 : 8, { color: 0xe6e8e2, smooth: true });
  },
};

/** Blue board with a white P. @type {Model} */
const parking = {
  ground: { z: 0, halfX: 0.36, halfZ: 0.1 },
  solids: [disc('prop:post', 0, 0, 0.045, 2.95)],
  draw(mb, lod) {
    mb.cylinder(METAL, 0, 0, 0, 2.95, 0.035, 0.035, lod === 0 ? 8 : 4, { color: 0x9aa0a2 });
    mb.box(METAL, -0.34, 2.24, 0.035, 0.34, 2.92, 0.055, { color: 0x1f5fa8 });
    const white = { color: 0xf4f4f0, faces: 'z' };
    for (const [x0, y0, x1, y1] of [[-0.14, 2.32, -0.04, 2.84], [-0.04, 2.76, 0.12, 2.84], [-0.04, 2.54, 0.12, 2.62], [0.08, 2.6, 0.17, 2.78]]) mb.box(METAL, x0, y0, 0.055, x1, y1, 0.059, white);
  },
};

/** Upright stone on a plinth. @type {Model} */
const stone = {
  ground: { z: 0, halfX: 0.82, halfZ: 0.82 },
  solids: [rect('prop:stone', 0, 0, 0.8, 0.8, 0.25), rect('prop:stone', 0, 0, 0.62, 0.62, 0.5), rect('prop:stone', 0, 0, 0.5, 0.2, 2.3)],
  draw(mb) {
    mb.box('stone_khondalite', -0.8, 0, -0.8, 0.8, 0.25, 0.8, { faces: 'xXyzZ' });
    mb.box('stone_khondalite', -0.62, 0.25, -0.62, 0.62, 0.5, 0.62, { faces: 'xXyzZ' });
    const at = (x, y, z) => [x, y, z];
    const [a, b, t, h] = [0.48, 0.36, 0.16, 2.3];
    mb.quad('stone_khondalite', at(-a, 0.5, t), at(a, 0.5, t), at(b, h, t), at(-b, h, t));
    mb.quad('stone_khondalite', at(a, 0.5, -t), at(-a, 0.5, -t), at(-b, h, -t), at(b, h, -t));
    for (const s of [-1, 1]) mb.quad('stone_khondalite', at(s * a, 0.5, s * t), at(s * a, 0.5, -s * t), at(s * b, h, -s * t), at(s * b, h, s * t));
    mb.quad('stone_khondalite', at(-b, h, t), at(b, h, t), at(b, h, -t), at(-b, h, -t));
  },
};

/** Canopy over two pumps. @type {Model} */
const fuel = {
  ground: { z: 0, halfX: 5, halfZ: 3.4 },
  solids: [...[-3.6, 3.6].flatMap((x) => [-1.6, 1.6].map((z) => rect('prop:column', x, z, 0.19, 0.19, 5))), ...[-1.1, 1.1].map((x) => rect('prop:pump', x, 0, 0.5, 0.28, 1.65)), rect('prop:kerb', 0, 0, 2.2, 0.55, 0.16)],
  draw(mb, lod) {
    for (const x of [-3.6, 3.6]) for (const z of [-1.6, 1.6]) mb.box(METAL, x - 0.18, 0, z - 0.18, x + 0.18, 5, z + 0.18, { color: 0xe8e8e4, faces: 'xXzZ' });
    mb.box(METAL, -5, 5, -3.4, 5, 5.75, 3.4, { color: 0xf0efe9 });
    mb.box(METAL, -5.02, 5.12, -3.42, 5.02, 5.34, 3.42, { color: 0xc9762c, faces: 'xXzZ' });
    mb.box('concrete', -2.2, 0, -0.55, 2.2, 0.16, 0.55, { faces: 'xXyzZ' });
    for (const x of [-1.1, 1.1]) {
      mb.box(METAL, x - 0.4, 0.16, -0.26, x + 0.4, 1.65, 0.26, { color: 0xdfe3e2, faces: 'xXyzZ' });
      mb.box(METAL, x - 0.41, 0.16, -0.27, x + 0.41, 0.6, 0.27, { color: 0x3f6f9a, faces: 'xXyzZ' });
      for (const s of [-1, 1]) mb.box('glass', x - 0.28, 1.12, s > 0 ? 0.26 : -0.27, x + 0.28, 1.5, s > 0 ? 0.27 : -0.26, { faces: s > 0 ? 'zxy' : 'Zxy' });
      if (lod > 0) continue;
      for (const s of [-1, 1]) mb.tube('rubber', [[x + s * 0.42, 1.3, 0.05], [x + s * 0.5, 0.85, 0.12], [x + s * 0.47, 0.45, 0.1], [x + s * 0.43, 0.95, -0.1]], 0.018, 5, { caps: true });
    }
  },
};

export const POINT_MODELS = Object.freeze({ shelter, toilets, kiosk, shrine, tank, well, fountain, parking, stone, fuel });
