// Four-wheeled push cart with a plank deck on spoked wheels. Look 0 sells fruit: green coconuts, oranges, apples, bananas, and
// behind them the seller's scale, basket and bags. Look 1 sells fried snacks from a glass case beside a stove with its pan.

import { multiply, rotationY, translation } from '../../shared/mesh_builder.js';
import { RigBuilder, basis, both, pipe, roundedBox, turnedX, wheel } from '../form.js';
import { SPECS } from '../specs.js';
import { bag, bananas, basket, block, cloth, crate, mound, pastries, pile, rope, stack } from './cargo.js';
import { INK, flower, garland, hanging, patches, shade, sideBoard, strap, worn } from './kit.js';

const { axleFront: FRONT, axleRear: REAR, wheelFront: R, seats } = SPECS.hand_cart;
const [{ hands }] = seats;
const TRACK = 0.476;
const DECK = 0.7; // top of the planks
const EDGE = 0.512; // middle of the side boards
const [BACK, NOSE] = [-0.56, 1.42];
const BAR = [hands[0][1], hands[0][2]]; // height and place of the push bar
const TIMBER = 0xa88a62;
const PAINT = worn({ high: 1.2, low: 0.55, most: 0.35 });
export const LOOKS = 2;
/** By how much the load of each look stands above the declared height. */
export const OVERLOAD = [0, 0.18];

function frame(mb, lod) {
  const near = lod === 0;
  both(mb, () => {
    // Long beam, struts down to the axles.
    mb.box('wood', 0.332, 0.6, BACK + 0.03, 0.388, 0.656, NOSE - 0.03, { color: shade(TIMBER, 0.75), ao: 0.75 });
    for (const z of [FRONT, REAR]) {
      for (const s of near ? [-1, 1] : [1]) strap(mb, 'metal_painted', [0.36, 0.602, z + s * (near ? 0.17 : 0)], [0.36, R + 0.012, z + s * (near ? 0.012 : 0)], near ? 0.036 : 0.05, near ? 0.007 : 0.05, { color: 0x3c3a37, up: [1, 0, 0], faces: near ? undefined : 'xXyY' });
      if (near) mb.box('metal_painted', 0.336, R - 0.026, z - 0.028, 0.384, R + 0.026, z + 0.028, { color: 0x2c2b29 });
    }
  });
  for (const z of [FRONT, REAR]) mb.box('metal_painted', -0.43, R - 0.0145, z - 0.0145, 0.43, R + 0.0145, z + 0.0145, { color: 0x4a4540, faces: near ? undefined : 'yYzZ' });
  for (const z of near ? [BACK + 0.05, 0.12, 0.8, NOSE - 0.05] : []) mb.box('wood', -0.49, 0.657, z - 0.03, 0.49, 0.678, z + 0.03, { color: shade(TIMBER, 0.7), ao: 0.7 });

  // Planks, no two alike.
  if (near) {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const [a, b] = [-0.496 + (i * 0.992) / n, -0.496 + ((i + 1) * 0.992) / n];
      const d = ((i * 37) % 7) / 7;
      mb.box('wood', a + 0.003, DECK - 0.022, BACK + 0.004 + d * 0.01, b - 0.003, DECK - d * 0.003, NOSE - 0.004 - d * 0.008, { color: shade(TIMBER, 0.86 + 0.24 * d) });
    }
  } else mb.box('wood', -0.496, 0.66, BACK, 0.496, DECK, NOSE, { color: TIMBER });

  // Painted boards all round, their ends let into one another.
  const top = DECK + 0.078;
  const plain = { tint: undefined, color: 0xf2f2f2 };
  both(mb, () => {
    if (near) sideBoard(mb, [BACK, NOSE], [[0.65, EDGE + 0.012], [0.7, EDGE + 0.012], [top, EDGE + 0.012]], 0.024, { tint: PAINT, edgeMaterial: 'wood', edge: (_u, _v, p) => shade(TIMBER, 0.75 + 0.5 * patches(p)) });
    else mb.box('car_paint', EDGE - 0.012, 0.65, BACK, EDGE + 0.012, top, NOSE, plain);
  });
  for (const z of [BACK, NOSE]) mb.box('car_paint', -EDGE + 0.012, 0.65, z - 0.012, EDGE - 0.012, top - 0.004, z + 0.012, { ...plain, color: 0xe2e2e2 });
  if (near) {
    // Corner irons, nails, painted flowers.
    both(mb, () => {
      for (const z of [BACK - 0.0145, NOSE + 0.0125]) mb.box('metal_painted', EDGE - 0.05, 0.662, z, EDGE + 0.0145, top - 0.012, z + 0.002, { color: 0x5b4a3c });
      for (const z of [-0.2, 0.43, 1.06]) flower(mb, basis([EDGE + 0.0145, 0.714, z], [1, 0, 0]), 0.034, 6, 0xf0e6c8, INK.red);
      for (const z of [0.115, 0.745]) mb.box('plastic', EDGE + 0.012, 0.706, z - 0.17, EDGE + 0.0142, 0.722, z + 0.17, { color: 0xf0e6c8, faces: 'x' });
    });
  }

  // Push bar: bent tube with rags wound round the grips.
  const half = [[0.366, 0.628, -0.3], [0.366, 0.628, BACK - 0.02], [0.356, BAR[0] - 0.045, BAR[1]], [0.322, BAR[0], BAR[1]]];
  pipe(mb, 'metal_painted', [...half, ...half.map(([x, y, z]) => [-x, y, z]).reverse()], 0.0145, { segs: near ? 8 : 4, color: 0x54585a });
  if (near) for (const [x] of hands) mb.tube('fabric', [x - 0.055, x - 0.05, x + 0.05, x + 0.055].map((u) => [u, ...BAR]), [0.0155, 0.0185, 0.0185, 0.0155], 8, { color: x > 0 ? 0x8c3b32 : 0x7a6a58 });
}

function wheels(rig, lod) {
  const spec = { r: R, w: 0.04, rim: 0.263, kind: 'spoked', spokes: 18, hub: 0.032, hubWidth: 0.072, rimColor: 0x8a857c, round: 22, far: 6 };
  for (const [name, z] of [['front', FRONT], ['rear', REAR]]) {
    const mb = lod === 0 ? rig.node(name, { pivot: [0, R, z], drive: name }) : rig.body;
    both(mb, () => {
      mb.within(translation(TRACK, R, z), () => wheel(mb, spec, lod));
      if (lod === 0) turnedX(mb, 'metal_painted', [0, R, z], [[0.012, 0.51], [0.012, 0.53], [0, 0.53]], 6, { color: 0x5b4a3c });
    });
  }
}

/** Compartments of the deck from the front: coconuts, oranges beside apples, bananas, the seller's own corner. */
const ROOM = { nuts: [0.955, 1.405], fruit: [0.505, 0.925], bananas: [0.045, 0.475], own: [-0.545, 0.015] };

function goods(mb) {
  const wall = (z) => mb.box('wood', -0.498, DECK, z - 0.0075, 0.498, DECK + 0.06, z + 0.0075, { color: shade(TIMBER, 0.95), faces: 'xXyzZ' });
  for (const z of [0.94, 0.49, 0.03]) wall(z);
  mb.box('wood', -0.0075, DECK, 0.4975, 0.0075, DECK + 0.075, 0.9325, { color: TIMBER, faces: 'xXy' });
  const y = DECK + 0.003;
  pile(mb, [-0.49, 0.49], y, ROOM.nuts, { r: 0.0745, tall: 1.13, colors: [0x6f9a3c, 0x7da645, 0x8fae4c, 0xa8a64c], seed: 5, coconut: true, layers: 2 });
  pile(mb, [0.02, 0.49], y, ROOM.fruit, { r: 0.0415, colors: [0xe98a1e, 0xf09a28, 0xe07c18], seed: 11, layers: 4 });
  pile(mb, [-0.49, -0.02], y, ROOM.fruit, { r: 0.0415, tall: 0.92, colors: [0xb3252a, 0xc23a30, 0xa81f2c, 0xc7573a], seed: 23, layers: 4, stalk: true });

  // Bananas on a green leaf, hands leaning over one another.
  leaf(mb, [-0.46, 0.46], y + 0.002, ROOM.bananas);
  let k = 0;
  for (const [z, h] of [[0.09, 0.004], [0.26, 0.032]]) for (const x of [-0.36, -0.18, 0, 0.18, 0.36]) bananas(mb, [x + 0.03 * Math.sin(5 * k), y + h, z + 0.012 * Math.cos(3 * k)], 0.25 * Math.sin(2.3 * k), 31 + k++, { count: 5 });
}

function leaf(mb, [x0, x1], y, [z0, z1]) {
  mb.quad('plastic', [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], { color: 0x5d8c3a, ao: 0.7 });
}

/** Scale, basket of guavas, paper for wrapping, water, a cloth, bags for the customers. */
function belongings(mb) {
  const y = DECK + 0.003;
  const gunny = [-0.5, -0.38, -0.2, -0.05, 0.005].map((z, i) => [-0.47, -0.2, 0.1, 0.3, 0.46].map((x, j) => [x + 0.01 * Math.sin(i * 3), y + 0.0045 + 0.003 * Math.abs(Math.sin(2 * i + 3 * j)), z]));
  cloth(mb, gunny.map((r) => r.slice().reverse()), 0xa98f63);
  mb.within(multiply(translation(0.21, y + 0.0105, -0.25), rotationY(-0.12)), () => {
    roundedBox(mb, 'plastic', -0.13, 0, -0.11, 0.13, 0.062, 0.12, 0.012, { color: 0xd8d5c8 });
    mb.box('glass', -0.08, 0.02, -0.1125, 0.08, 0.05, -0.11, { faces: 'Z' });
    for (let i = 0; i < 4; i++) mb.box('plastic', 0.088 + (i % 2) * 0.018, 0.022 + (i >> 1) * 0.014, -0.1125, 0.1 + (i % 2) * 0.018, 0.032 + (i >> 1) * 0.014, -0.11, { color: [INK.red, INK.grey, INK.grey, INK.green][i], faces: 'Z' });
    mb.box('metal_painted', -0.03, 0.062, -0.03, 0.03, 0.078, 0.03, { color: INK.grey, faces: 'xXzZ' });
    mb.lathe('metal_painted', [[0, 0.078], [0.125, 0.08], [0.15, 0.1], [0.143, 0.101], [0.12, 0.085], [0, 0.083]], 11, { color: 0xc3c7c8 });
  });
  basket(mb, [-0.27, y + 0.006, -0.24], 0.17, 0.09, { segs: 11 });
  mound(mb, [-0.27, y + 0.07, -0.24], 0.158, 0.158, 0.095, 0xb9c463, { grain: 1.25 });
  stack(mb, [0.0, y + 0.008, -0.44], [0.2, 0.009, 0.15], 0.2, [0xd9d4c4, 0xe2ddcd, 0xd4cfbf, 0xe0dac8, 0xd8d2c0]);
  mb.within(translation(0.4, y + 0.008, -0.45), () => mb.lathe('plastic', [[0, 0], [0.036, 0.002], [0.037, 0.02], [0.037, 0.17], [0.014, 0.21], [0.014, 0.226], [0, 0.226]], 9, { smooth: true, color: 0x9fc4d2 }));
  // Bags on the push bar, a string of flowers in front, a rope along the side.
  bag(mb, [0.02, BAR[0] - 0.012, BAR[1] + 0.018], [0.2, 0.2, 0.09], 0xc8b88a);
  bag(mb, [-0.14, BAR[0] - 0.012, BAR[1] + 0.02], [0.13, 0.15, 0.06], 0x5f8fb0, { material: 'plastic' });
  garland(mb, hanging([0.47, 0.77, NOSE + 0.024], [-0.47, 0.77, NOSE + 0.024], 0.05, 34), 0.013, [INK.marigold, INK.marigold, INK.yellow], { material: 'plastic' });
  rope(mb, [[EDGE + 0.018, 0.75, BACK + 0.05], [EDGE + 0.02, 0.69, BACK + 0.2], [EDGE + 0.02, 0.7, BACK + 0.32], [EDGE + 0.018, 0.76, BACK + 0.42]], 0.0055);
}

/** Glass case between two heights: posts, shelf, lid; the snacks show their picture of heaped things in warm browns. */
const CASE = { x: 0.45, z0: 0.7, z1: 1.36, y: DECK + 0.004, top: 1.105, shelf: 0.915 };
const SNACKS = [[0xb98a52, 1.9], [0xcf9f55, 2.6], [0xb07a48, 1.5]]; // tone and fineness at a distance

function snackCase(mb, lod) {
  const near = lod === 0;
  const { x, z0, z1, y, top, shelf } = CASE;
  const alloy = { color: 0xb7bbbc };
  const w = near ? 0.011 : 0.016;
  mb.box('metal_painted', -x, y, z0, x, y + 0.03, z1, { ...alloy, faces: 'xXyzZ' });
  mb.box('metal_painted', -x - 0.012, top - 0.022, z0 - 0.012, x + 0.012, top, z1 + 0.012, { color: 0xc3c7c8 });
  mb.box('metal_painted', -x + 0.012, shelf - 0.008, z0 + 0.012, x - 0.012, shelf, z1 - 0.012, { ...alloy, ao: 0.8 });
  for (const s of [-1, 1]) for (const z of near ? [z0, (z0 + z1) / 2 - w / 2, z1 - w] : [z0, z1 - w]) mb.box('metal_painted', s > 0 ? x - w : -x, y + 0.03, z, s > 0 ? x : -x + w, top - 0.022, z + w, { ...alloy, faces: 'xXzZ' });
  // Trays of golden things on both floors: pastries, sweet balls, fritters.
  if (!near) {
    for (const [k, h] of [y + 0.031, shelf + 0.001].entries()) [-0.22, 0.22].forEach((cx, i) => {
      const [color, grain] = SNACKS[(i + 2 * k) % 3];
      mound(mb, [cx, h, (z0 + z1) / 2], 0.19, (z1 - z0) / 2 - 0.05, 0.11, color, { grain, segs: 6 });
    });
    for (const [px, r, h, color] of [[-0.28, 0.1, 0.054, 0xc3c7c8], [-0.03, 0.085, 0.046, 0x849348]]) mb.within(translation(px, top, 1.03), () => mb.lathe('metal_painted', [[r * 0.75, 0.001], [r, 0.02], [r, h], [0, h]], 6, { color }));
    mb.box('plastic', 0.13, top, 0.95, 0.4, top + 0.036, 1.14, { color: 0xb0443a, faces: 'xXyzZ' });
    mb.tube('plastic', hanging([x, top - 0.006, z1 + 0.02], [-x, top - 0.006, z1 + 0.02], 0.05, 6), 0.013, 3, { color: 0xe08a24 });
    return;
  }
  for (const [k, h] of [y + 0.031, shelf + 0.001].entries()) [-0.29, 0, 0.29].forEach((cx, i) => {
    mb.box('metal_painted', cx - 0.132, h, z0 + 0.03, cx + 0.132, h + 0.014, z1 - 0.03, { color: 0xa4a8a9, faces: 'xXyzZ', ao: 0.8 });
    [z0 + 0.185, z1 - 0.185].forEach((cz, j) => {
      const [xs, zs, top] = [[cx - 0.125, cx + 0.125], [cz - 0.138, cz + 0.138], h + 0.0145];
      const kind = (i + 2 * j + k) % 3;
      const seed = 3 + i + 5 * j + 11 * k;
      if (kind === 0) pastries(mb, xs, top, zs, { colors: [0xc08a4c, 0xb67d40, 0xcb9958], seed });
      else if (kind === 1) pile(mb, xs, top, zs, { r: 0.0265, colors: [0xdba23c, 0xd39434, 0xe2ae4c], seed, segs: 6, layers: 3 });
      else mound(mb, [cx, top, cz], 0.115, 0.125, 0.1, 0xb47c48, { grain: 3.2, segs: 10 });
    });
  });
  // Panes in front and at the sides; the seller's side is open.
  const [a, b, lo, hi] = [x - 0.004, z1 - 0.004, y + 0.03, top - 0.022];
  mb.quad('glass_clear', [-a, lo, b], [a, lo, b], [a, hi, b], [-a, hi, b]);
  mb.quad('glass_clear', [a, lo, b], [a, lo, z0], [a, hi, z0], [a, hi, b]);
  mb.quad('glass_clear', [-a, lo, z0], [-a, lo, b], [-a, hi, b], [-a, hi, z0]);
  // On the lid: plates, bowls of leaves, a folded cloth.
  for (const [px, r, n, c] of [[-0.28, 0.1, 6, 0xc9cdce], [-0.03, 0.085, 5, 0x8a9a4c]]) for (let i = 0; i < n; i++) mb.within(translation(px + 0.004 * Math.sin(3 * i), top + i * 0.0085, 1.03), () => mb.lathe('metal_painted', [[r * 0.6, 0.001], [r, 0.012], [r * 0.96, 0.0125], [r * 0.6, 0.004], [0, 0.004]], 11, { color: shade(c, 0.94 + 0.05 * (i % 3)) }));
  stack(mb, [0.26, top + 0.001, 1.05], [0.24, 0.012, 0.17], 0.3, [0xb0423a, 0xc24e40, 0xa83c36]);
  garland(mb, hanging([x, top - 0.006, z1 + 0.02], [-x, top - 0.006, z1 + 0.02], 0.05, 26), 0.0135, [INK.marigold, INK.yellow, INK.marigold], { material: 'plastic' });
  for (const px of [-0.3, 0.3]) flower(mb, basis([px, top - 0.011, z1 + 0.0135], [0, 0, 1]), 0.0095, 6, INK.red, INK.yellow);
}

/** Stove with the wide iron pan, oil and what is being fried; pot, jars, water can, bags. */
function kitchen(mb, lod) {
  const near = lod === 0;
  const y = DECK + 0.004;
  const n = near ? 16 : 8;
  const [px, pz] = [-0.19, 0.38];
  mb.box('metal_painted', px - 0.17, y, pz - 0.17, px + 0.17, y + 0.1, pz + 0.17, { color: 0x4c4f52, faces: 'xXyzZ' });
  mb.within(translation(px, y + 0.075, pz), () => {
    mb.lathe('metal_painted', [[0, 0], [0.09, 0.008], [0.165, 0.048], [0.215, 0.11]], n, { smooth: true, color: 0x2c2a29 });
    mb.lathe('metal_painted', [[0.215, 0.11], [0.208, 0.111], [0.17, 0.066]], n, { color: 0x3d3a38 });
    mb.lathe('plastic', [[0.175, 0.07], [0, 0.07]], n, { color: 0x7a4a14 });
    if (!near) return;
    for (let i = 0; i < 9; i++) {
      const [a, q] = [i * 2.4, 0.05 + 0.085 * ((i * 5) % 9) / 9];
      mb.within(translation(q * Math.cos(a), 0.072, q * Math.sin(a)), () => mb.lathe('plastic', [[0.026, 0], [0.024, 0.011], [0, 0.018]], 7, { smooth: true, color: shade(0xc8822e, 0.85 + 0.06 * (i % 4)) }));
    }
    both(mb, () => pipe(mb, 'metal_painted', [[0.205, 0.095, 0.05], [0.25, 0.115, 0.03], [0.25, 0.115, -0.03], [0.205, 0.095, -0.05]], 0.0065, { segs: 5, color: 0x3d3a38 }));
    // Skimmer leaning on the rim.
    mb.tube('metal_bare', [[0.08, 0.085, -0.06], [0.2, 0.13, -0.13], [0.3, 0.19, -0.19]], 0.0045, 5, { color: 0xc9cdce, caps: true });
  });
  // Pot with its lid.
  mb.within(translation(0.29, y, 0.42), () => {
    mb.lathe('metal_bare', [[0.12, 0], [0.142, 0.03], [0.145, 0.13], [0.128, 0.165], [0.15, 0.18]], near ? 14 : 8, { smooth: true, color: 0xb9bcbc });
    mb.lathe('metal_bare', [[0.15, 0.18], [0.1, 0.196], [0.02, 0.204], [0.018, 0.222], [0, 0.224]], near ? 14 : 8, { smooth: true, color: 0xcfd2d2 });
  });
  // Jars with coloured lids, water can, box of onions.
  for (const [i, [x, z, c, l]] of [[-0.4, 0.03, 0xd8a24a, INK.red], [-0.27, 0.05, 0xc7b48a, INK.green], [-0.14, 0.02, 0x9c5a30, INK.yellow]].entries()) mb.within(translation(x, y, z), () => {
    mb.lathe('plastic', [[0.05, 0.002], [0.056, 0.012], [0.056, 0.13], [0.044, 0.15]], near ? 10 : 6, { smooth: true, color: shade(c, 0.95 + 0.04 * i) });
    mb.lathe('plastic', [[0.047, 0.15], [0.047, 0.178], [0, 0.18]], near ? 10 : 6, { color: l });
  });
  if (near) roundedBox(mb, 'plastic', 0.2, y, -0.05, 0.44, y + 0.24, 0.13, 0.03, { color: 0x3b74a8 });
  else mb.box('plastic', 0.2, y, -0.05, 0.44, y + 0.23, 0.13, { color: 0x3b74a8, faces: 'xXyzZ' });
  crate(mb, [-0.22, y, -0.33], [0.42, 0.13, 0.3], { color: 0x9a3b30, lod, fill: { color: 0x9a5a6a, grain: 1.2 } });
  if (!near) {
    mound(mb, [-0.22, y + 0.12, -0.33], 0.18, 0.12, 0.07, 0x9a5a6a, { grain: 1.2, segs: 6 });
    return void mb.box('plastic', -0.08, BAR[0] - 0.27, BAR[1], 0.12, BAR[0] - 0.09, BAR[1] + 0.06, { color: 0xc8b88a });
  }
  pipe(mb, 'plastic', [[0.27, y + 0.236, 0.04], [0.28, y + 0.268, 0.04], [0.36, y + 0.268, 0.04], [0.37, y + 0.236, 0.04]], 0.009, { segs: 5, color: 0x2f6494 });
  mb.within(translation(0.41, y + 0.236, 0.04), () => mb.lathe('plastic', [[0.02, 0], [0.02, 0.018], [0, 0.019]], 8, { color: 0xe2e4e2 }));
  stack(mb, [0.25, y + 0.001, -0.36], [0.28, 0.011, 0.22], -0.15, [0xd9d4c4, 0xe2ddcd, 0xd4cfbf, 0xe0dac8]);
  bag(mb, [0.02, BAR[0] - 0.012, BAR[1] + 0.018], [0.2, 0.2, 0.09], 0xc8b88a);
}

/** Case and stove from far away. */
function farCase(mb) {
  const { x, z0, z1, y, top } = CASE;
  mb.box('metal_painted', -x, top - 0.022, z0, x, top, z1, { color: 0xc3c7c8 });
  mb.box('metal_painted', -0.37, top, 0.94, 0.05, top + 0.05, 1.12, { color: 0xa9b09a, faces: 'xXyzZ' });
  mb.box('goods', -x + 0.02, y, z0 + 0.03, x - 0.02, y + 0.13, z1 - 0.03, { color: 0xbf9154, faces: 'xXyzZ' });
  mb.box('goods', -x + 0.02, CASE.shelf - 0.01, z0 + 0.03, x - 0.02, CASE.shelf + 0.1, z1 - 0.03, { color: 0xbf9154, faces: 'xXyzZ' });
  mb.box('metal_painted', -0.39, y, 0.2, 0.02, y + 0.18, 0.56, { color: 0x3a3937, faces: 'xXyzZ' });
  mb.box('metal_painted', 0.15, y, 0.28, 0.43, y + 0.2, 0.56, { color: 0xa9adad, faces: 'xXyzZ' });
  mb.box('plastic', 0.2, y, -0.05, 0.44, y + 0.23, 0.13, { color: 0x3b74a8, faces: 'xXyzZ' });
  mb.box('plastic', -0.45, y, -0.03, -0.09, y + 0.16, 0.09, { color: 0xb98a48, faces: 'xXyzZ' });
  mb.box('plastic', -0.43, y, -0.48, -0.01, y + 0.15, -0.18, { color: 0x9a3b30, faces: 'xXyzZ' });
}

/** The load at a distance, in the picture of heaped fruit. */
function blocks(mb, lod) {
  const y = DECK - 0.002;
  block(mb, [-0.48, 0.48], y, ROOM.nuts, 0.255, 0.075, 0x82a647, 2);
  if (lod === 2) {
    block(mb, [-0.48, 0.48], y, ROOM.fruit, 0.22, 0.12, 0xd06a24);
    block(mb, [-0.46, 0.46], y, ROOM.bananas, 0.12, 0.03, 0xe5bb2c);
    block(mb, [-0.42, 0.36], y, [-0.42, -0.06], 0.14, 0.05, 0xb4ad84);
    return;
  }
  block(mb, [0.02, 0.48], y, ROOM.fruit, 0.225, 0.14, 0xe98a1e);
  block(mb, [-0.48, -0.02], y, ROOM.fruit, 0.225, 0.14, 0xb52c2c);
  for (const [z0, z1, h] of [[0.06, 0.24, 0.07], [0.2, 0.36, 0.1], [0.3, 0.45, 0.13]]) block(mb, [-0.45, 0.45], y, [z0, z1], h, 0.02, 0xe5bb2c, 1, 'plastic');
  mb.box('plastic', 0.08, y, -0.37, 0.34, 0.8, -0.13, { color: 0xc4c6c4, faces: 'xXyzZ' });
  mb.within(translation(-0.27, y, -0.24), () => mb.lathe('wood', [[0.14, 0], [0.175, 0.1], [0.13, 0.15], [0, 0.175]], 7, { color: 0xa9a35c, smooth: true }));
  for (const [x, w, h, c] of [[0.02, 0.18, 0.2, 0xc8b88a], [-0.14, 0.12, 0.15, 0x5f8fb0]]) mb.box('plastic', x - w / 2, BAR[0] - 0.08 - h, BAR[1], x + w / 2, BAR[0] - 0.08, BAR[1] + 0.05, { color: c, faces: 'xXyYzZ' });
}

/** @param {0 | 1 | 2} lod @param {number} look 0: fruit, 1: snacks @returns {import('../form.js').Rig} */
export function build(lod, look = 0) {
  const rig = new RigBuilder('hand_cart', lod);
  const mb = rig.body;
  if (lod === 2) {
    mb.box('wood', -0.5, 0.62, BACK, 0.5, DECK, NOSE, { color: shade(TIMBER, 0.8) });
    both(mb, () => {
      mb.box('car_paint', EDGE - 0.014, 0.65, BACK - 0.01, EDGE + 0.012, DECK + 0.078, NOSE + 0.01, {});
      for (const z of [FRONT, REAR]) mb.box('metal_painted', 0.34, R - 0.02, z - 0.03, 0.38, 0.62, z + 0.03, { color: 0x4a4540, faces: 'xXzZ' });
      strap(mb, 'metal_painted', [0.366, 0.64, BACK], [0.35, BAR[0], BAR[1]], 0.03, 0.03, { color: 0x54585a, faces: 'xXyY' });
    });
    for (const z of [BACK, NOSE]) mb.box('car_paint', -EDGE, 0.65, z - 0.01, EDGE, DECK + 0.076, z + 0.01, { faces: 'yzZ' });
    mb.box('metal_painted', -0.36, BAR[0] - 0.015, BAR[1] - 0.015, 0.36, BAR[0] + 0.015, BAR[1] + 0.015, { color: 0x54585a, faces: 'yYzZ' });
    if (look === 1) farCase(mb);
    else blocks(mb, 2);
  } else {
    frame(mb, lod);
    if (look === 1) {
      snackCase(mb, lod);
      kitchen(mb, lod);
    } else if (lod === 0) {
      goods(mb);
      belongings(mb);
    } else blocks(mb, 1);
  }
  wheels(rig, lod);
  return rig.build();
}
