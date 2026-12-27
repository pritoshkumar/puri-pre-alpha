// Loose things at the edges of streets: heaps under tarpaulin, building material, bicycles, chairs, benches, bins, taps. Crates,
// sacks, drums and the like are single pieces: wares_models.js. All MODELLED and generic, without lettering. Origin on the ground under the middle, front +z. Each is
// one draw call: all of cloth or without any.

import { Rng } from '../shared/rng.js';
import { METAL, THING, frustum, move, sheet, stretch, turned } from './goods.js';

const WOOD = 'wood';
const STEEL = 0x9aa0a2;

/** Outline and height of each thing: half its width, half its depth, height; `low` is stepped over or walked on. */
export const CLUTTER = Object.freeze({
  street_packed: [0.97, 0.57, 1],
  street_bamboo: [2.1, 0.24, 0.3],
  street_bricks: [0.66, 0.42, 0.72],
  street_sand: [1.1, 0.95, 0.5],
  street_bicycle: [0.25, 0.9, 1.03],
  street_chair: [0.29, 0.29, 0.8],
  street_bench: [0.82, 0.3, 0.84],
  street_bins: [0.52, 0.24, 1.12],
  street_tap: [0.32, 0.36, 1.05],
  street_hand_pump: [0.42, 0.62, 1.42],
  street_milestone: [0.22, 0.13, 0.72],
  street_tulsi: [0.42, 0.42, 1.35],
});

/** Ring of a drum or bucket. */
const vessel = (mb, x, z, profile, color, lod, material = THING) => mb.within(move(x, 0, z), () => mb.lathe(material, profile, [12, 6, 4][lod], { color }));

/** Spoked wheel in the plane of y and z about (0, r, z). */
function wheel(mb, z, r, lod) {
  mb.within([0, 1, 0, 0, 1, 0, 0, r, 0, 0, -1, z], () => {
    const n = lod === 0 ? 14 : 8;
    mb.lathe('rubber', lod === 0 ? [[r - 0.03, -0.012], [r, 0], [r - 0.03, 0.012], [r - 0.03, -0.012]] : [[r - 0.03, -0.012], [r, 0], [r - 0.03, 0.012]], n);
    if (lod === 0) mb.lathe('metal_bare', [[0.018, -0.05], [0.018, 0.05]], 5);
  });
  if (lod > 0) return;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI;
    const [c, s] = [Math.cos(a) * (r - 0.028), Math.sin(a) * (r - 0.028)];
    mb.cable([[0, r - s, z - c], [0, r + s, z + c]], 0.001, { color: 0x9da2a4 });
  }
}

const MODELS = {
  street_packed(mb, lod) {
    // Somebody's goods for the night: a lump under a tied tarpaulin, painted by the instance.
    const h = 0.98;
    const [hx, hz] = [0.98, 0.58];
    if (lod === 2) return void frustum(mb, 'fabric', 0, 0, 0, [hx, hz], [hx - 0.2, hz - 0.18], h, {});
    const lump = (u, v) => {
      const [a, b] = [u * 2 - 1, v * 2 - 1];
      const edge = Math.max(Math.abs(a), Math.abs(b));
      const drop = Math.max(0, (edge - 0.62) / 0.38);
      const up = h * (1 - drop ** 1.7) * (0.93 + 0.07 * Math.sin(5 * a + 1) * Math.cos(4 * b));
      return [hx * a * (0.86 + 0.14 * drop) + 0.02 * Math.sin(9 * b), Math.max(0, up), hz * b * (0.84 + 0.16 * drop) + 0.02 * Math.sin(11 * a)];
    };
    const n = lod === 0 ? 14 : 6;
    sheet(mb, lump, n, lod === 0 ? 10 : 6, 0xffffff);
    if (lod > 0) return;
    for (const x of [-0.5, 0.05, 0.55]) mb.tube('fabric', Array.from({ length: 10 }, (_, i) => {
      const [px, py, pz] = lump((x + 1) / 2, i / 9);
      return [px, py + 0.01, pz * 1.02];
    }), 0.009, 3, { color: 0xb5a274 });
    for (const [x, z] of [[-0.95, 0.5], [0.9, 0.52], [0.95, -0.5]]) mb.within(move(x, 0, z), () => mb.lathe('fabric', [[0.09, 0], [0.1, 0.05], [0.06, 0.1], [0, 0.11]], 6, { color: 0x8c6a4e }));
  },
  street_bamboo(mb, lod) {
    const rng = new Rng('bamboo');
    if (lod === 2) return void mb.box(WOOD, -2.05, 0, -0.2, 2.05, 0.2, 0.2, { faces: 'xXyzZ' });
    const rows = [[-0.15, -0.05, 0.05, 0.15], [-0.1, 0, 0.1], [-0.05, 0.05]];
    rows.forEach((row, k) => row.forEach((z) => {
      const [y, a, b] = [0.045 + k * 0.078, -2.02 + rng.range(0, 0.2), 1.95 + rng.range(-0.3, 0.1)];
      mb.tube(WOOD, [[a, y, z + rng.range(-0.02, 0.02)], [b, y, z + rng.range(-0.03, 0.03)]], [0.045, 0.034], lod === 0 ? 7 : 4, { caps: lod === 0 });
    }));
    if (lod === 0) for (const x of [-1.2, 1.1]) mb.tube(THING, [[x, 0.01, -0.21], [x, 0.16, -0.17], [x, 0.25, 0], [x, 0.16, 0.17], [x, 0.01, 0.21]], 0.012, 4, { color: 0xb59a6a });
  },
  street_bricks(mb, lod) {
    // Courses laid crosswise in turn, so that nothing slides; a few lie beside.
    if (lod > 0) return void mb.box('brick', -0.58, 0, -0.35, 0.58, 0.66, 0.35, { faces: 'xXyzZ' });
    const rng = new Rng('bricks');
    for (let k = 0; k < 4; k++) mb.box('brick', -0.58 + rng.range(-0.012, 0.012), k * 0.16, -0.35 + rng.range(-0.012, 0.012), 0.58 + rng.range(-0.012, 0.012), k * 0.16 + 0.155, 0.35 + rng.range(-0.012, 0.012), { faces: 'xXyzZ' });
    for (let i = 0; i < 5; i++) mb.within(turned(-0.4 + i * 0.2, 0.635, rng.range(-0.2, 0.2), rng.range(-0.5, 0.5)), () => mb.box('laterite', -0.12, 0, -0.055, 0.12, 0.075, 0.055, { faces: 'xXyzZ' }));
  },
  street_sand(mb, lod) {
    const profile = lod === 2 ? [[1, 0], [0, 0.46]] : [[1.02, 0], [0.86, 0.09], [0.55, 0.28], [0.2, 0.44], [0, 0.47]];
    mb.within(stretch(0, 0, 0, 1.04, 1, 0.9), () => mb.lathe('sand_dry', profile, [14, 8, 5][lod], { smooth: true }));
    if (lod === 2) return;
    // A shovel left in it.
    mb.tube(WOOD, [[0.28, 0.3, 0.12], [0.62, 0.98, 0.3]], 0.016, lod === 0 ? 6 : 3, { caps: lod === 0 });
    if (lod === 1) return;
    const blade = [[0.2, 0.18, 0.18], [0.26, 0.18, -0.01], [0.34, 0.4, 0.04], [0.27, 0.4, 0.22]];
    mb.quad('metal_bare', ...blade);
    mb.quad('metal_bare', ...blade.map(([x, y, z]) => [x + 0.006, y, z + 0.003]).reverse());
  },
  street_bicycle(mb, lod) {
    const [r, front, rear] = [0.345, 0.56, -0.53];
    const paint = { color: 0x2f3336 };
    if (lod === 2) {
      for (const z of [front, rear]) mb.within([0, 1, 0, 0, 1, 0, 0, r, 0, 0, -1, z], () => mb.lathe('rubber', [[0, -0.012], [r, -0.012], [r, 0.012], [0, 0.012]], 6));
      mb.box('car_paint', -0.02, 0.42, -0.4, 0.02, 0.86, 0.42, { ...paint, faces: 'xXy' });
      return;
    }
    wheel(mb, front, r, lod);
    wheel(mb, rear, r, lod);
    const n = lod === 0 ? 4 : 3;
    const tube = (points, radius, color = paint.color, material = 'car_paint') => mb.tube(material, points, radius, n, { color });
    const [seat, crank, head, stem] = [[0, 0.83, -0.2], [0, 0.29, -0.06], [0, 0.86, 0.37], [0, 0.62, 0.41]];
    tube([crank, seat], 0.015);
    tube([crank, stem], 0.016);
    tube([[0, 0.79, -0.19], head], 0.014);
    tube([[0, 0.94, 0.355], stem, [0.045, 0.52, 0.44], [0.045, r, front]], 0.014);
    if (lod === 0) tube([stem, [-0.045, 0.52, 0.44], [-0.045, r, front]], 0.012);
    for (const s of [-1, 1]) {
      tube([[s * 0.012, 0.29, -0.06], [s * 0.055, r, rear]], 0.01);
      tube([[s * 0.012, 0.78, -0.19], [s * 0.055, r, rear]], 0.009);
    }
    const bar = [[-0.27, 0.98, 0.21], [-0.2, 0.99, 0.33], [0, 0.95, 0.37], [0.2, 0.99, 0.33], [0.27, 0.98, 0.21]];
    tube(lod === 0 ? bar : [bar[0], bar[2], bar[4]], 0.011, STEEL, 'metal_bare');
    mb.box('rubber', -0.075, 0.87, -0.34, 0.075, 0.915, -0.09, { faces: lod === 0 ? 'xXyYzZ' : 'xXyzZ' });
    // Carrier, chain case, mudguards, stand.
    mb.box(METAL, -0.075, 0.71, -0.86, 0.075, 0.725, -0.3, { color: 0x4c5154, faces: lod === 0 ? 'xXyYzZ' : 'xXyZ' });
    mb.box('car_paint', 0.035, 0.24, -0.6, 0.05, 0.4, 0.05, { ...paint, faces: lod === 0 ? 'xXyYzZ' : 'xXy' });
    if (lod > 0) return;
    for (const [z, a0, a1] of [[front, 40, 170], [rear, 15, 185]]) {
      const arc = Array.from({ length: 5 }, (_, i) => ((a0 + ((a1 - a0) * i) / 4) * Math.PI) / 180);
      for (let i = 0; i < 4; i++) {
        const [p, q] = [arc[i], arc[i + 1]].map((a) => [r + Math.sin(a) * (r + 0.022), z + Math.cos(a) * (r + 0.022)]);
        const corners = [[-0.026, ...p], [0.026, ...p], [0.026, ...q], [-0.026, ...q]];
        mb.quad('car_paint', ...corners, paint);
        mb.quad('car_paint', ...corners.map(([x, y, w]) => [x, y - 0.004 * Math.sign(y - r + 0.1), w]).reverse(), { ...paint, ao: 0.7 });
      }
    }
    for (const s of [-1, 1]) {
      tube([[s * 0.055, r, rear], [s * 0.13, 0.01, rear - 0.12]], 0.008, STEEL, 'metal_bare');
      tube([[s * 0.03, 0.29, -0.06], [s * 0.06, 0.29 + s * 0.15, -0.06 + s * 0.06], [s * 0.15, 0.29 + s * 0.15, -0.06 + s * 0.06]], 0.009, STEEL, 'metal_bare');
      tube([[s * 0.06, 0.7, -0.8], [s * 0.055, r, rear]], 0.007, STEEL, 'metal_bare');
    }
  },
  street_chair(mb, lod) {
    // Moulded chair, painted by the instance.
    const [w, d, seat, top] = [0.22, 0.21, 0.42, 0.8];
    if (lod === 2) {
      mb.box(THING, -w, seat - 0.05, -d, w, seat, d, { faces: 'xXyzZ' });
      mb.box(THING, -w + 0.02, 0, -d + 0.02, w - 0.02, seat - 0.05, d - 0.02, { faces: 'xXzZ', ao: 0.55 });
      mb.quad(THING, [-w, seat, -d], [w, seat, -d], [w, top, -d - 0.05], [-w, top, -d - 0.05]);
      mb.quad(THING, [w, seat, -d], [-w, seat, -d], [-w, top, -d - 0.05], [w, top, -d - 0.05]);
      return;
    }
    mb.box(THING, -w, seat - 0.03, -d, w, seat, d);
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) {
        const [x, z, o] = [s * (w - 0.02), t * (d - 0.02), 0.03];
        mb.tube(THING, [[x + s * o, 0, z + t * o], [x, seat - 0.02, z]], [0.02, 0.026], lod === 0 ? 5 : 3);
      }
      // Arm rests.
      mb.tube(THING, [[s * (w + 0.02), seat - 0.02, d - 0.03], [s * (w + 0.035), seat + 0.21, d - 0.05], [s * (w + 0.03), seat + 0.23, -0.02], [s * w, seat + 0.24, -d - 0.03]], 0.018, lod === 0 ? 5 : 3);
    }
    const back = (x0, x1, y0, y1) => {
      const at = (x, y, off) => [x, y, -d - 0.005 - ((y - seat) / (top - seat)) * 0.047 - off];
      mb.quad(THING, at(x0, y0, 0), at(x1, y0, 0), at(x1, y1, 0), at(x0, y1, 0));
      mb.quad(THING, at(x1, y0, 0.012), at(x0, y0, 0.012), at(x0, y1, 0.012), at(x1, y1, 0.012), { ao: 0.9 });
    };
    if (lod > 0) return void back(-w, w, seat, top);
    for (const x of [-0.18, -0.09, 0, 0.09, 0.18]) back(x - 0.027, x + 0.027, seat, top - 0.08);
    back(-w, w, top - 0.1, top);
  },
  street_bench(mb, lod) {
    // Cement bench with a back.
    const f = { faces: lod === 2 ? 'xXyzZ' : 'xXyYzZ' };
    mb.box('concrete', -0.8, 0.38, -0.2, 0.8, 0.45, 0.24, f);
    mb.within([1, 0, 0, 0, 0, 0.985, 0.17, 0.45, 0, -0.17, 0.985, -0.2], () => mb.box('concrete', -0.8, 0, -0.05, 0.8, 0.38, 0.01, f));
    for (const s of [-1, 1]) mb.box('concrete', s * 0.62 - 0.05, 0, -0.22, s * 0.62 + 0.05, 0.38, 0.18, { faces: 'xXzZ' });
  },
  street_bins(mb, lod) {
    // Two bins that swing in a frame: green for wet, blue for dry waste.
    const post = { color: 0x8d9396 };
    for (const [x, color] of [[-0.25, 0x2f8a4a], [0.25, 0x2a67b0]]) {
      if (lod === 2) mb.box(THING, x - 0.18, 0.32, -0.17, x + 0.18, 0.92, 0.17, { color, faces: 'xXyzZ' });
      else {
        mb.within(move(x, 0.3, 0), () => mb.lathe(THING, lod === 0 ? [[0, 0.01], [0.15, 0], [0.19, 0.58], [0.205, 0.59], [0.2, 0.62], [0.17, 0.62], [0.15, 0.3], [0, 0.3]] : [[0.15, 0], [0.19, 0.6], [0, 0.55]], lod === 0 ? 14 : 7, { color }));
      }
    }
    if (lod === 2) return;
    const n = lod === 0 ? 7 : 4;
    for (const s of [-1, 0, 1]) mb.tube(METAL, [[s * 0.48, 0, 0], [s * 0.48, 1.08, 0]], 0.021, n, post);
    mb.tube(METAL, [[-0.5, 1.09, 0], [0.5, 1.09, 0]], 0.021, n, { ...post, caps: lod === 0 });
  },
  street_tap(mb, lod) {
    // Standpost: a pillar of plastered brick with a tap, and a slab with a drain below.
    mb.box('concrete', -0.31, 0, -0.32, 0.31, 0.07, 0.35, { faces: 'xXyzZ' });
    mb.box('plaster_stained', -0.15, 0.07, -0.3, 0.15, 0.98, -0.06, { color: 0xb9cfd4, faces: 'xXzZ' });
    mb.box('concrete', -0.18, 0.98, -0.33, 0.18, 1.04, -0.03, { faces: 'xXyYzZ' });
    if (lod === 2) return;
    const n = lod === 0 ? 7 : 4;
    mb.tube('metal_bare', [[0, 0.72, -0.06], [0, 0.72, 0.05], [0, 0.69, 0.085], [0, 0.64, 0.09]], 0.014, n);
    if (lod > 0) return;
    mb.cylinder('metal_bare', 0, 0.03, 0.73, 0.78, 0.008, 0.008, 6);
    mb.box('metal_bare', -0.035, 0.78, 0.022, 0.035, 0.79, 0.038);
    vessel(mb, 0.14, 0.18, [[0.1, 0.07], [0.14, 0.38], [0.13, 0.38], [0.09, 0.12], [0, 0.12]], 0x3b78c0, lod);
  },
  street_hand_pump(mb, lod) {
    // The usual deep-well pump on its cement platform.
    const blue = { color: 0x3c7f9a };
    mb.within(move(0, 0, 0), () => mb.lathe('concrete', [[0.6, 0], [0.58, 0.09], [0.52, 0.09], [0.5, 0.05], [0, 0.05]], [14, 8, 6][lod]));
    const n = [10, 6, 4][lod];
    mb.cylinder(METAL, 0, -0.1, 0.05, 0.92, 0.075, 0.075, n, { ...blue, caps: 'none' });
    mb.box(METAL, -0.11, 0.92, -0.24, 0.11, 1.2, 0.05, { ...blue, faces: lod === 2 ? 'xXyzZ' : undefined });
    if (lod === 2) return;
    mb.tube(METAL, [[0, 0.76, -0.03], [0, 0.76, 0.16], [0, 0.7, 0.24]], 0.032, lod === 0 ? 8 : 4, blue);
    mb.tube(METAL, [[0, 1.12, -0.2], [0, 1.2, -0.45], [0, 0.98, -0.8 + 0.22]], 0.018, lod === 0 ? 6 : 4, { ...blue, caps: lod === 0 });
    if (lod > 0) return;
    for (const s of [-1, 1]) for (const t of [-1, 1]) mb.tube(METAL, [[s * 0.06, 0.5, -0.1 + t * 0.06], [s * 0.19, 0.06, -0.1 + t * 0.19]], 0.013, 5, blue);
    mb.box(METAL, -0.13, 0.9, -0.26, 0.13, 0.93, 0.07, blue);
    vessel(mb, 0.02, 0.27, [[0.11, 0.05], [0.15, 0.38], [0.14, 0.38], [0.1, 0.1], [0, 0.1]], 0xb9bdbf, lod, 'metal_bare');
  },
  street_milestone(mb, lod) {
    // Road stone with a round top, white with a yellow head; what is written on real ones is not shown.
    const arc = lod === 0 ? 8 : 4;
    const ring = [[0.2, 0], [0.2, 0.5], ...Array.from({ length: arc - 1 }, (_, i) => [Math.cos(((i + 1) / arc) * Math.PI) * 0.2, 0.5 + Math.sin(((i + 1) / arc) * Math.PI) * 0.2]), [-0.2, 0.5], [-0.2, 0]];
    const [white, yellow] = [{ color: 0xe9e6dc }, { color: 0xd9a92c }];
    for (const s of [1, -1]) {
      const side = (points, paint) => mb.face('plaster', (s > 0 ? points : points.map(([x, y]) => [-x, y]).slice()).map(([x, y]) => [x, y, s * 0.1]), paint);
      side([[-0.2, 0], [0.2, 0], [0.2, 0.42], [-0.2, 0.42]], white);
      side([[-0.2, 0.42], [0.2, 0.42], ...ring.slice(1, -1)], yellow);
    }
    for (let i = 0; i + 1 < ring.length; i++) {
      const [[ax, ay], [bx, by]] = [ring[i], ring[i + 1]];
      mb.quad('plaster', [ax, ay, 0.1], [ax, ay, -0.1], [bx, by, -0.1], [bx, by, 0.1], ay + by > 1.01 ? yellow : white);
    }
  },
  street_tulsi(mb, lod) {
    // Pedestal for a tulsi plant, as it stands in front of houses; plain, whitewashed.
    const lime = { color: 0xe8ded0 };
    mb.box('plaster', -0.4, 0, -0.4, 0.4, 0.14, 0.4, { ...lime, faces: 'xXyzZ' });
    mb.box('plaster', -0.3, 0.14, -0.3, 0.3, 0.26, 0.3, { ...lime, faces: 'xXyzZ' });
    mb.box('plaster', -0.21, 0.26, -0.21, 0.21, 0.8, 0.21, { ...lime, faces: 'xXzZ' });
    mb.box('plaster', -0.27, 0.8, -0.27, 0.27, 0.92, 0.27, { color: 0xb4532f, faces: lod === 2 ? 'xXyzZ' : 'xXyYzZ' });
    if (lod < 2) mb.quad('earth', [-0.2, 0.925, 0.2], [0.2, 0.925, 0.2], [0.2, 0.925, -0.2], [-0.2, 0.925, -0.2]);
    const rng = new Rng('tulsi');
    const n = [34, 10, 4][lod];
    for (let i = 0; i < n; i++) {
      const [a, y, d] = [rng.range(0, 6.28), 0.95 + rng.float() * 0.34, rng.range(0.03, 0.15)];
      const size = [0.05, 0.09, 0.16][lod];
      const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
      const leaf = [[-size, 0, 0], [size, 0, 0], [size * 0.7, size * 1.3, size * 0.8], [-size * 0.7, size * 1.3, size * 0.8]];
      const color = rng.pick([0x4d7a35, 0x5d8a40, 0x3f6a2f]);
      mb.within(turned(x, y, z, rng.range(0, 6.28)), () => {
        mb.quad(THING, ...leaf, { color });
        mb.quad(THING, ...leaf.map(([a, b, c]) => [a, b, c - 0.003]).reverse(), { color, ao: 0.8 });
      });
    }
  },
};

export const CLUTTER_MODELS = Object.freeze(MODELS);
