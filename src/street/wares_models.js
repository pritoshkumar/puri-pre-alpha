// Single pieces from which the goods before shops and on stalls are put together anew each time (wares.js): crates, sacks,
// vessels, tables, and heaps, stacks and rows of goods half a metre wide that lie on tables, carts and cloths. So no two stalls
// have to look alike, and a piece costs few triangles. All MODELLED and generic, without lettering or images of deities.
//
// Origin on the ground, or on what they lie on, under the middle; front +z. Each is one draw call: all of cloth or without any.
// PAINTED says which of its materials takes the colour of the copy; where there is none, the whole piece does.

import { Rng } from '../shared/rng.js';
import { GOODS, METAL, THING, ball, bananas, basket, frustum, mound, move, turned } from './goods.js';

const WOOD = 'wood';
const DARK = 0x2a2622;

/** Half the width, half the depth, height. */
export const WARES = Object.freeze({
  street_crate: [0.22, 0.165, 0.27],
  street_slat_box: [0.27, 0.19, 0.34],
  street_carton: [0.21, 0.2, 0.3],
  street_sack: [0.37, 0.23, 0.24],
  street_sack_open: [0.23, 0.21, 0.5],
  street_drum: [0.3, 0.3, 0.88],
  street_bucket: [0.15, 0.15, 0.29],
  street_canister: [0.14, 0.1, 0.37],
  street_pot: [0.18, 0.18, 0.31],
  street_tin: [0.12, 0.12, 0.36],
  street_stool: [0.17, 0.17, 0.44],
  street_cooler: [0.5, 0.31, 0.88],
  street_brooms: [0.21, 0.21, 1.06],
  street_rope: [0.23, 0.23, 0.18],
  street_table: [0.62, 0.33, 0.74],
  street_table_cloth: [0.63, 0.35, 0.75],
  street_cart: [0.98, 0.56, 0.84], // its deck; see CART in cart_models.js
  street_heap: [0.24, 0.21, 0.22],
  street_tray: [0.22, 0.22, 0.24],
  street_hands: [0.27, 0.19, 0.16],
  street_folded: [0.23, 0.19, 0.26],
  street_packets: [0.24, 0.16, 0.24],
  street_rods: [0.24, 0.17, 0.27],
  street_toys: [0.24, 0.18, 0.2],
  street_shells: [0.24, 0.2, 0.13],
  street_crafts: [0.24, 0.17, 0.21],
  street_jars: [0.24, 0.16, 0.24],
  street_sweets: [0.24, 0.21, 0.19],
  street_blooms: [0.25, 0.2, 0.19],
  street_nuts: [0.27, 0.22, 0.34],
  street_case: [0.6, 0.4, 0.57],
});

/** A box of flat colour for the farthest level: what a thing is reduced to. */
const block = (mb, material, [x, z, h], color, k = 0.94) => mb.box(material, -x * k, 0, -z * k, x * k, h * 0.97, z * k, { color, faces: 'xXyzZ' });
const size = (name, h = WARES[name][2]) => [WARES[name][0], WARES[name][1], h];

const MODELS = {
  /** Plastic crate for bottles, open on top. */
  street_crate(mb, lod) {
    const [w, d, h] = [0.21, 0.155, 0.27];
    mb.box(THING, -w, 0, -d, w, h, d, { faces: 'xXzZ' });
    if (lod > 0) return void mb.quad(THING, [-w, h, d], [w, h, d], [w, h, -d], [-w, h, -d], { ao: 0.6 });
    mb.quad(THING, [-w, h - 0.07, d], [w, h - 0.07, d], [w, h - 0.07, -d], [-w, h - 0.07, -d], { color: DARK });
    for (const s of [-1, 1]) {
      mb.box(THING, -w, h - 0.07, s * d - (s > 0 ? 0.016 : 0), w, h, s * d + (s > 0 ? 0 : 0.016), { faces: s > 0 ? 'yZ' : 'yz' });
      mb.box(THING, s * w - (s > 0 ? 0.016 : 0), h - 0.07, -d, s * w + (s > 0 ? 0 : 0.016), h, d, { faces: s > 0 ? 'yX' : 'yx' });
      mb.quad(THING, ...[[-0.15, 0.12], [0.15, 0.12], [0.15, 0.19], [-0.15, 0.19]].map(([a, b]) => (s > 0 ? [a, b, d + 0.002] : [-a, b, -d - 0.002])), { ao: 0.45 });
    }
    for (const a of [-0.07, 0.07]) mb.box(THING, a - 0.006, h - 0.07, -d + 0.016, a + 0.006, h - 0.02, d - 0.016, { faces: 'xXy' });
    mb.box(THING, -w + 0.016, h - 0.07, -0.006, w - 0.016, h - 0.02, 0.006, { faces: 'yzZ' });
  },
  /** Slatted box, heaped with fruit or vegetables; these take the colour. */
  street_slat_box(mb, lod) {
    const [w, d, h] = [0.26, 0.18, 0.26];
    if (lod === 2) {
      mb.box(WOOD, -w, 0, -d, w, h, d, { faces: 'xXzZ' });
      mb.quad(GOODS, [-w, h, d], [w, h, d], [w, h, -d], [-w, h, -d]);
      return;
    }
    mb.box(WOOD, -w, 0, -d, w, h - 0.01, d, { faces: 'xXzZ', ao: lod === 0 ? 0.5 : 1 });
    frustum(mb, GOODS, 0, h - 0.012, 0, [w, d], [w * 0.45, d * 0.4], 0.075);
    if (lod > 0) return;
    for (const t of [0.01, 0.1, 0.19]) {
      for (const s of [-1, 1]) {
        mb.box(WOOD, -w - 0.01, t, s * d - 0.009, w + 0.01, t + 0.07, s * d + 0.009, { faces: s > 0 ? 'yz' : 'yZ' });
        mb.box(WOOD, s * w - 0.009, t, -d, s * w + 0.009, t + 0.07, d, { faces: s > 0 ? 'yx' : 'yX' });
      }
    }
    for (const [x, z, y] of [[-0.12, 0.09, 0.27], [0.02, 0.1, 0.27], [0.14, 0.08, 0.27], [-0.06, 0.01, 0.31], [0.08, -0.01, 0.31], [-0.15, -0.05, 0.27]]) ball(mb, x, y, z, 0.037, 0xffffff, { rough: true });
  },
  /** Cardboard box, its lid half open. */
  street_carton(mb, lod) {
    const [w, d, h] = [0.2, 0.15, 0.27];
    mb.box(THING, -w, 0, -d, w, h, d, { faces: 'xXyzZ' });
    if (lod > 0) return;
    mb.quad(THING, [-w, h + 0.001, 0.012], [w, h + 0.001, 0.012], [w, h + 0.001, -0.012], [-w, h + 0.001, -0.012], { color: 0xd8cdb2 });
    for (const [a, b, up] of [[d, d + 0.02, 0.02], [-d, -d + 0.03, 0.03]]) {
      const flap = [[-w, h, a], [w, h, a], [w, h + up, b + 0.02], [-w, h + up, b + 0.02]];
      mb.quad(THING, ...flap);
      mb.quad(THING, ...[...flap].reverse(), { ao: 0.7 });
    }
    mb.quad(THING, [-w + 0.03, h * 0.35, d + 0.002], [w - 0.06, h * 0.35, d + 0.002], [w - 0.06, h * 0.7, d + 0.002], [-w + 0.03, h * 0.7, d + 0.002], { ao: 0.82 });
  },
  /** Sack lying on its side, tied at +x. */
  street_sack(mb, lod) {
    if (lod === 2) return void frustum(mb, 'fabric', 0, 0, 0, [0.34, 0.22], [0.24, 0.13], 0.22);
    mb.within([0, 1, 0, -0.36, 0.52, 0, 0, 0.11, 0, 0, 1, 0], () => {
      mb.lathe('fabric', lod === 0 ? [[0, 0], [0.15, 0.03], [0.225, 0.16], [0.225, 0.5], [0.12, 0.63], [0.06, 0.66], [0.1, 0.71], [0, 0.69]] : [[0, 0], [0.22, 0.12], [0.22, 0.52], [0, 0.7]], lod === 0 ? 9 : 5, { smooth: true });
    });
  },
  /** Open sack of woven plastic with its rim rolled down; what is in it takes the colour. */
  street_sack_open(mb, lod) {
    const [bag, rim] = [0xd9d4c4, 0xc9c3b0];
    if (lod === 2) {
      frustum(mb, THING, 0, 0, 0, [0.17, 0.15], [0.2, 0.18], 0.4, { color: bag });
      return void mb.box(GOODS, -0.15, 0.4, -0.14, 0.15, 0.45, 0.14, { faces: 'yz' });
    }
    const n = lod === 0 ? 9 : 5;
    mb.within([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.92, 0], () => {
      mb.lathe(THING, lod === 0 ? [[0.17, 0], [0.215, 0.1], [0.2, 0.36]] : [[0.18, 0], [0.205, 0.38]], n, { color: bag, smooth: true });
      if (lod === 0) mb.lathe(THING, [[0.2, 0.34], [0.23, 0.36], [0.22, 0.42], [0.18, 0.42]], n, { color: rim });
      mb.lathe(GOODS, lod === 0 ? [[0.19, 0.41], [0.11, 0.48], [0, 0.505]] : [[0.205, 0.38], [0, 0.49]], n, { smooth: true });
    });
  },
  street_drum(mb, lod) {
    const profile = lod === 0 ? [[0.27, 0], [0.285, 0.03], [0.285, 0.29], [0.297, 0.31], [0.285, 0.33], [0.285, 0.58], [0.297, 0.6], [0.285, 0.62], [0.27, 0.87], [0, 0.87]] : [[0.285, 0], [0.28, 0.87], [0, 0.87]];
    mb.lathe(THING, profile, [11, 6, 4][lod]);
    if (lod === 0) mb.cylinder(THING, 0.14, 0.08, 0.87, 0.89, 0.04, 0.035, 6, { color: DARK });
  },
  street_bucket(mb, lod) {
    if (lod === 2) return void block(mb, THING, size('street_bucket'), 0xffffff, 0.85);
    mb.lathe(THING, lod === 0 ? [[0.1, 0], [0.135, 0.265], [0.148, 0.27], [0.145, 0.285], [0.125, 0.285], [0.095, 0.03], [0, 0.03]] : [[0.1, 0], [0.142, 0.285], [0, 0.12]], lod === 0 ? 10 : 6);
    if (lod === 0) mb.cable([[-0.135, 0.27, 0], [-0.1, 0.2, 0.09], [0, 0.175, 0.125], [0.1, 0.2, 0.09], [0.135, 0.27, 0]], 0.003, { color: 0x9a9d9f });
  },
  /** Canister for oil or water with a handle. */
  street_canister(mb, lod) {
    const [w, d, h] = [0.135, 0.09, 0.3];
    if (lod > 0) return void mb.box(THING, -w, 0, -d, w, h + 0.03, d, { faces: 'xXyzZ' });
    mb.box(THING, -w, 0, -d, w, h - 0.03, d, { faces: 'xXzZ' });
    frustum(mb, THING, 0, h - 0.03, 0, [w, d], [w - 0.03, d - 0.02], 0.03);
    mb.cylinder(THING, 0.08, 0, h, h + 0.05, 0.03, 0.028, 7, { ao: 0.8 });
    mb.box(THING, -0.09, h + 0.035, -0.014, 0.03, h + 0.06, 0.014);
    for (const x of [-0.09, 0.01]) mb.box(THING, x, h, -0.014, x + 0.02, h + 0.035, 0.014, { faces: 'xXzZ' });
  },
  /** Round water pot of plastic, clay, steel or brass, as the colour says. */
  street_pot(mb, lod) {
    if (lod === 2) return void frustum(mb, THING, 0, 0, 0, [0.15, 0.15], [0.09, 0.09], 0.29);
    mb.lathe(THING, lod === 0 ? [[0.09, 0], [0.155, 0.07], [0.175, 0.145], [0.15, 0.215], [0.085, 0.255], [0.08, 0.275], [0.115, 0.3], [0.1, 0.302], [0.065, 0.265], [0, 0.26]] : [[0.1, 0], [0.172, 0.13], [0.08, 0.26], [0.11, 0.3], [0, 0.27]], lod === 0 ? 10 : 6, { smooth: true });
  },
  /** Square tin of fifteen litres, as cooking oil comes in. */
  street_tin(mb, lod) {
    mb.box(METAL, -0.115, 0, -0.115, 0.115, 0.35, 0.115, { faces: 'xXyzZ' });
    if (lod > 0) return;
    mb.quad(METAL, ...[[-0.1, 0.07], [0.1, 0.07], [0.1, 0.27], [-0.1, 0.27]].map(([a, b]) => [a, b, 0.117]), { ao: 0.72 });
    mb.cylinder(METAL, 0.06, 0.06, 0.35, 0.365, 0.03, 0.03, 6, { ao: 0.8 });
  },
  street_stool(mb, lod) {
    const [w, h] = [0.15, 0.44];
    if (lod === 2) return void mb.box(THING, -w, 0, -w, w, h, w, { faces: 'xXyzZ', ao: 0.85 });
    mb.box(THING, -w, h - 0.05, -w, w, h, w, { faces: 'xXyzZ' });
    for (const s of [-1, 1]) for (const t of [-1, 1]) {
      const [x, z, o] = [s * (w - 0.02), t * (w - 0.02), 0.02];
      mb.tube(THING, [[x + s * o, 0, z + t * o], [x, h - 0.04, z]], [0.018, 0.026], lod === 0 ? 4 : 3);
    }
    if (lod === 0) mb.cylinder(THING, 0, 0, h, h + 0.001, 0.045, 0.045, 8, { color: DARK });
  },
  /** Chest with ice and drinks, its sliding lid of dark glass. */
  street_cooler(mb, lod) {
    const [w, d, h] = [0.48, 0.29, 0.84];
    if (lod === 2) return void mb.box(METAL, -w, 0, -d, w, h, d, { faces: 'xXyzZ' });
    mb.box(METAL, -w, 0.05, -d, w, h, d, { faces: 'xXzZ' });
    mb.box(METAL, -w + 0.02, 0, -d + 0.02, w - 0.02, 0.05, d - 0.02, { color: DARK, faces: 'xXzZ' });
    mb.box(METAL, -w - 0.01, h, -d - 0.01, w + 0.01, h + 0.035, d + 0.01, { color: 0xc9ccca, faces: 'xXyzZ' });
    mb.quad(METAL, [-w + 0.05, h + 0.037, d - 0.05], [w - 0.05, h + 0.037, d - 0.05], [w - 0.05, h + 0.037, -d + 0.05], [-w + 0.05, h + 0.037, -d + 0.05], { color: 0x39464a });
    if (lod > 0) return;
    mb.box(METAL, -0.02, h + 0.037, -d + 0.05, 0.02, h + 0.05, d - 0.05, { color: 0xb9bcba, faces: 'xXy' });
    for (let i = 0; i < 4; i++) mb.quad(METAL, [w * 0.35, 0.12 + i * 0.045, d + 0.002], [w * 0.85, 0.12 + i * 0.045, d + 0.002], [w * 0.85, 0.14 + i * 0.045, d + 0.002], [w * 0.35, 0.14 + i * 0.045, d + 0.002], { ao: 0.4 });
    mb.quad(METAL, [-w, h * 0.62, d + 0.002], [w, h * 0.62, d + 0.002], [w, h * 0.7, d + 0.002], [-w, h * 0.7, d + 0.002], { ao: 0.75 });
  },
  /** Brooms of grass standing on their handles, tied together. */
  street_brooms(mb, lod) {
    const straw = [0xb79a5a, 0xc7ac6c, 0xa98c50];
    if (lod === 2) return void frustum(mb, THING, 0, 0, 0, [0.07, 0.07], [0.17, 0.17], 1, { color: straw[0] });
    const n = lod === 0 ? 8 : 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [r, top] = [i % 2 ? 0.1 : 0.14, 0.94 + (i % 3) * 0.05];
      mb.tube(THING, [[c * 0.05, 0, s * 0.05], [c * 0.055, 0.45, s * 0.055], [c * r, top, s * r]], lod === 0 ? [0.014, 0.022, 0.055] : [0.03, 0.035, 0.09], lod === 0 ? 5 : 3, { color: straw[i % 3], caps: true });
    }
    if (lod === 0) mb.cylinder(THING, 0, 0, 0.4, 0.45, 0.082, 0.082, 7, { color: 0xb4382f, caps: 'none' });
  },
  /** Coil of rope. */
  street_rope(mb, lod) {
    if (lod === 2) return void mb.lathe(THING, [[0.2, 0], [0.17, 0.14], [0, 0.1]], 5);
    const n = lod === 0 ? 11 : 6;
    mb.lathe(THING, lod === 0 ? [[0.2, 0], [0.225, 0.045], [0.205, 0.08], [0.22, 0.115], [0.18, 0.155], [0.13, 0.14], [0.11, 0.06], [0.1, 0.01], [0, 0.01]] : [[0.21, 0], [0.215, 0.11], [0.15, 0.15], [0.1, 0]], n, { smooth: true });
    if (lod === 0) mb.within(move(0.02, 0.15, 0.01), () => mb.lathe(THING, [[0.15, 0], [0.17, 0.02], [0.14, 0.03]], n, { ao: 0.85 }));
  },
  /** Planks on trestles. */
  street_table(mb, lod) {
    const [w, d, h] = [0.6, 0.31, 0.74];
    if (lod > 0) mb.box(WOOD, -w, h - 0.04, -d, w, h, d, { faces: 'xXyzZ' });
    else for (const [z0, z1, x] of [[-d, -0.11, 0.012], [-0.104, 0.1, -0.015], [0.106, d, 0.006]]) mb.box(WOOD, -w + x, h - 0.03, z0, w + x, h, z1);
    for (const s of [-1, 1]) {
      const x = s * (w - 0.12);
      if (lod > 0) {
        mb.box(WOOD, x - 0.025, 0, -d + 0.05, x + 0.025, h - 0.04, d - 0.05, { faces: lod === 1 ? 'xXzZ' : 'xX' });
        continue;
      }
      for (const t of [-1, 1]) mb.tube(WOOD, [[x, 0, t * (d - 0.04)], [x, h - 0.03, t * 0.1]], 0.022, 4);
      mb.box(WOOD, x - 0.018, 0.2, -d + 0.09, x + 0.018, 0.235, d - 0.09, { faces: 'xXyY' });
    }
  },
  /** The same with a cloth that hangs down in front and on both sides. */
  street_table_cloth(mb, lod) {
    const [w, d, h, low] = [0.61, 0.32, 0.745, 0.07];
    if (lod === 2) return void mb.box('fabric', -w, low, -d, w, h, d, { faces: 'xXyz' });
    const n = lod === 0 ? 11 : 3;
    mb.quad('fabric', [-w, h, d], [w, h, d], [w, h, -d], [-w, h, -d]);
    const fold = (i) => (lod === 0 && i > 0 && i < n ? 0.02 * (i % 2 ? 1 : -0.4) : 0);
    for (let i = 0; i < n; i++) {
      const [a, b] = [-w + (2 * w * i) / n, -w + (2 * w * (i + 1)) / n];
      mb.quad('fabric', [a, low, d + 0.015 + fold(i)], [b, low, d + 0.015 + fold(i + 1)], [b, h, d], [a, h, d], { aos: [0.8, 0.8, 1, 1], color: i % 2 ? 0xeeeeee : 0xffffff });
    }
    for (const s of [-1, 1]) {
      const [bottom, upper] = [[s * w, low, d + 0.015], [s * w, h, d]];
      mb.quad('fabric', ...(s > 0 ? [bottom, [w, low, -d], [w, h, -d], upper] : [[-w, low, -d], bottom, upper, [-w, h, -d]]), { aos: [0.8, 0.8, 1, 1] });
    }
    if (lod === 0) for (const s of [-1, 1]) mb.box('fabric', s * (w - 0.08) - 0.02, 0, -d + 0.03, s * (w - 0.08) + 0.02, h - 0.01, -d + 0.07, { color: 0x7a5a3c, faces: 'xXzZ' });
  },

  // --- What lies on tables, carts and cloths, or in front of them on the ground ---

  /** Loose heap of something round. */
  street_heap(mb, lod) {
    if (lod === 2) return void frustum(mb, GOODS, 0, 0, 0, [0.22, 0.19], [0.09, 0.07], 0.17);
    mound(mb, 0, 0, 0, 0.23, 0.2, 0.17, 0xffffff, lod, 1.35);
    if (lod > 0) return;
    for (const [x, y, z] of [[0.05, 0.155, 0.02], [-0.06, 0.145, 0.05], [0.12, 0.09, 0.09], [-0.14, 0.08, 0.07], [0.01, 0.1, 0.13], [0.2, 0.035, 0.04]]) ball(mb, x, y, z, 0.037, y > 0.12 ? 0xffffff : 0xe8e8e8, { rough: true });
  },
  /** The same in a basket. */
  street_tray(mb, lod) {
    if (lod === 2) {
      frustum(mb, WOOD, 0, 0, 0, [0.15, 0.15], [0.2, 0.2], 0.1);
      return void mb.box(GOODS, -0.15, 0.1, -0.15, 0.15, 0.17, 0.15, { faces: 'xXyz' });
    }
    basket(mb, 0, 0, 0, 0.215, 0.11, 0xe6d3ae, lod);
    mound(mb, 0, 0.08, 0, lod === 0 ? 0.2 : 0.21, lod === 0 ? 0.2 : 0.21, 0.14, 0xffffff, lod, 1.5);
  },
  street_hands(mb, lod) {
    if (lod === 2) return void frustum(mb, THING, 0, 0, 0, [0.22, 0.14], [0.14, 0.07], 0.13, { color: 0xd3ad3a });
    const rng = new Rng('hands');
    for (const [x, z, a] of [[-0.06, 0.05, 0.3], [0.07, 0.03, -0.25], [0, -0.08, 0.1]].slice(0, lod === 0 ? 3 : 2)) bananas(mb, x, 0, z, a, rng, lod);
  },
  /** Two stacks of folded cloth. */
  street_folded(mb, lod) {
    const colors = [0xffffff, 0xd9c7a0, 0xe0b0a8, 0xb9cbe0, 0xffffff, 0xc9dcb8, 0xe6c0d0];
    if (lod === 2) return void mb.box('fabric', -0.22, 0, -0.16, 0.22, 0.19, 0.16, { faces: 'xXyz' });
    for (const [k, [x, n]] of [[-0.115, 7], [0.115, 5]].entries()) {
      if (lod === 1) mb.box('fabric', x - 0.108, 0, -0.17, x + 0.108, n * 0.036, 0.17, { color: colors[k + 1], faces: 'xXyz' });
      else for (let i = 0; i < n; i++) {
        const [a, b] = [(((i * 7 + k * 3) % 5) - 2) * 0.004, (((i * 3 + k) % 5) - 2) * 0.005];
        mb.box('fabric', x + a - 0.103, i * 0.036, b - 0.17, x + a + 0.103, i * 0.036 + 0.033, b + 0.17, { color: colors[(i * 3 + k * 2) % 7], faces: 'xXyz' });
      }
    }
  },
  /** Rows of small packets and boxes, those behind stand higher. */
  street_packets(mb, lod) {
    const colors = [0xc9392e, 0xe0a92e, 0x2f7f4b, 0x2e6fb0, 0xd86a2c, 0xe6dcc6, 0x8c3f6a, 0xd3a27a];
    if (lod === 2) return void mb.box(THING, -0.22, 0, -0.14, 0.22, 0.17, 0.12, { color: 0xb5643c, faces: 'xXyz' });
    const [rows, n] = lod === 0 ? [3, 4] : [2, 2];
    for (let k = 0; k < rows; k++) for (let i = 0; i < n; i++) {
      const [w, x, z] = [0.23 / n - 0.004, -0.23 + ((i + 0.5) * 0.46) / n, 0.14 - (k * 0.3) / rows];
      mb.box(THING, x - w, 0, z - 0.27 / rows, x + w, 0.07 + (k * 0.15) / (rows - 1) - ((i * 3 + k) % 3) * 0.012, z, { color: colors[(i * 3 + k * 5) % 8], faces: 'xXyz' });
    }
  },
  /** Bangles on rods, one behind and above the other. */
  street_rods(mb, lod) {
    const colors = [0xc22e3e, 0xe3b23c, 0x2f8f5b, 0x2e6fb0, 0xd66a9a, 0xe8e2d2, 0x7b3f98];
    if (lod === 2) return void frustum(mb, THING, 0, 0, 0, [0.22, 0.15], [0.22, 0.05], 0.22, { color: 0xc06a62 });
    const [rows, n] = lod === 0 ? [4, 4] : [2, 2];
    for (let k = 0; k < rows; k++) for (let i = 0; i < n; i++) {
      const [w, r] = [0.46 / n, 0.032];
      const profile = [[r, 0], [r, w - 0.005]];
      if (i === 0) profile.unshift([0, 0]);
      if (i === n - 1) profile.push([0, w]);
      mb.within([0, 1, 0, -0.23 + i * w, -1, 0, 0, 0.045 + (k * 0.2) / (rows - 1), 0, 0, 1, 0.11 - (k * 0.21) / (rows - 1)], () => mb.lathe(THING, profile, lod === 0 ? 6 : 4, { color: colors[(i * 2 + k * 3) % 7] }));
    }
    if (lod === 0) for (const s of [-1, 1]) {
      const side = [[s * 0.235, 0, 0.15], [s * 0.235, 0, -0.14], [s * 0.235, 0.26, -0.13], [s * 0.235, 0.09, 0.14]];
      mb.quad(WOOD, ...(s > 0 ? side : side.reverse()));
    }
  },
  street_toys(mb, lod) {
    const colors = [0xc93434, 0x2f74b5, 0xe2b32f, 0x3f9a58, 0xd86f9b, 0xe57a2c];
    if (lod === 2) return void frustum(mb, THING, 0, 0, 0, [0.22, 0.16], [0.18, 0.08], 0.14, { color: 0xc8713f });
    const balls = [[-0.15, 0.1, 0], [0.04, 0.11, 2], [0.18, 0.07, 1], [-0.05, -0.01, 5]];
    for (const [x, z, c] of balls.slice(0, lod === 0 ? 4 : 2)) ball(mb, x, 0.07, z, 0.07, colors[c], { n: lod === 0 ? 7 : 4, rough: lod > 0 });
    for (const [x, h, c] of [[-0.17, 0.17, 3], [0.02, 0.2, 4], [0.17, 0.14, 0]]) mb.box(THING, x - 0.07, 0, -0.17, x + 0.07, h, -0.08, { color: colors[c], faces: 'xXyz' });
  },
  street_shells(mb, lod) {
    const shades = [0xeadfcf, 0xe0c4ad, 0xd7a78f, 0xf0e8da, 0xc99a78];
    if (lod === 2) return void frustum(mb, GOODS, 0, 0, 0, [0.22, 0.18], [0.2, 0.14], 0.07, { color: shades[1] });
    if (lod === 1) {
      frustum(mb, GOODS, 0, 0, 0, [0.22, 0.18], [0.2, 0.15], 0.05, { color: shades[1] });
      for (const [x, z, c] of [[-0.1, 0.05, 0], [0.1, -0.04, 2]]) frustum(mb, THING, x, 0.04, z, [0.09, 0.05], [0.03, 0.01], 0.06, { color: shades[c] });
      return;
    }
    for (const [x, z, s, a, c] of [[-0.15, 0.1, 0.16, 1.1, 0], [0.02, 0.11, 0.14, 1.9, 3], [0.17, 0.09, 0.17, 1.4, 2], [-0.1, -0.08, 0.22, 1.2, 1], [0.12, -0.09, 0.2, 2, 4]]) {
      mb.within(turned(x, s * 0.3, z, a), () => mb.within([0, 1, 0, -s * 0.5, -1, 0, 0, 0, 0, 0, 1, 0], () => mb.lathe(THING, [[0, 0], [0.31 * s, 0.36 * s], [0.14 * s, 0.8 * s], [0, s]], 6, { color: shades[c], smooth: true })));
    }
  },
  /** Small painted pots, boxes and lamps of clay and wood. */
  street_crafts(mb, lod) {
    const colors = [0xb5673a, 0x8c3f2a, 0x33596b, 0xc99a3a, 0x7a3550];
    if (lod === 2) return void frustum(mb, THING, 0, 0, 0, [0.22, 0.15], [0.19, 0.1], 0.13, { color: colors[0] });
    const pots = [[-0.17, 0.09, 0.85, 0], [-0.02, 0.1, 1.05, 3], [0.15, 0.08, 0.9, 2], [0.07, -0.07, 1.25, 1], [-0.12, -0.08, 1.15, 4]];
    for (const [x, z, k, c] of pots.slice(0, lod === 0 ? 5 : 3)) {
      if (lod === 1) mb.box(THING, x - 0.055 * k, 0, z - 0.05 * k, x + 0.055 * k, 0.15 * k, z + 0.05 * k, { color: colors[c], faces: 'xXyz' });
      else mb.within([k, 0, 0, x, 0, k, 0, 0, 0, 0, k, z], () => mb.lathe(THING, [[0.045, 0], [0.07, 0.05], [0.035, 0.11], [0.05, 0.15], [0, 0.145]], 6, { color: colors[c], smooth: true }));
    }
    mb.box(THING, 0.16, 0, -0.16, 0.24, 0.12, -0.04, { color: 0x6b2f45, faces: 'xXyz' });
  },
  street_jars(mb, lod) {
    const [fill, lid] = [[0xc9964a, 0xb9813a, 0xd9b46a, 0xa8562f, 0xe0d3b0], [0xb23a2e, 0x2f62a8, 0x3f7a4d]];
    if (lod === 2) return void mb.box(THING, -0.22, 0, -0.1, 0.22, 0.21, 0.09, { color: fill[1], faces: 'xXyz' });
    for (let i = 0; i < (lod === 0 ? 5 : 3); i++) {
      const [x, z, r, h] = lod === 0 ? [-0.18 + i * 0.09, i % 2 ? -0.07 : 0.06, 0.062, 0.2 + (i % 3) * 0.015] : [-0.15 + i * 0.15, 0, 0.07, 0.22];
      mb.within(move(x, 0, z), () => {
        mb.lathe(THING, [[r, 0], [r, h * 0.8]], lod === 0 ? 7 : 5, { color: fill[i] });
        mb.lathe(THING, lod === 0 ? [[r, h * 0.8], [r * 0.8, h * 0.86], [r * 0.8, h], [0, h]] : [[r, h * 0.8], [0, h]], lod === 0 ? 7 : 5, { color: lid[i % 3] });
      });
    }
  },
  /** Layered pastry (khaja) stacked on a tray. */
  street_sweets(mb, lod) {
    const [tray, dough] = [{ color: 0xaeb2b4 }, [0xc98a3e, 0xb87632, 0xd69c50, 0xd8a457]];
    mb.box(METAL, -0.235, 0, -0.2, 0.235, 0.028, 0.2, { ...tray, faces: 'xXyzZ' });
    if (lod > 0) return void frustum(mb, GOODS, 0, 0.028, 0, [0.2, 0.17], [0.11, 0.07], 0.13, { color: dough[0] });
    for (let k = 0; k < 3; k++) for (let i = 0; i < 4 - k; i++) for (let j = 0; j < 3 - (k >> 1); j++) {
      if (i > 0 && i < 3 - k && j > 0 && k < 2) continue;
      const [a, b, y] = [(i - (3 - k) / 2) * 0.108, 0.02 + (j - (2 - (k >> 1)) / 2) * 0.115, 0.028 + k * 0.045];
      mb.box(THING, a - 0.05, y, b - 0.045, a + 0.05, y + 0.041, b + 0.045, { color: dough[(i * 3 + j + k * 2) % 4], faces: 'xXyz' });
    }
  },
  /** Garlands lying in rings and loose flowers in a basket. */
  street_blooms(mb, lod) {
    const [orange, yellow, white, red, leaf] = [0xe08a1c, 0xe9b32c, 0xf0e7d6, 0xb8323a, 0x5c7a35];
    if (lod === 2) return void frustum(mb, GOODS, 0, 0, 0, [0.23, 0.18], [0.16, 0.1], 0.12, { color: orange });
    const n = lod === 0 ? 9 : 5;
    for (const [x, z, r, color] of [[-0.12, 0.09, 0.105, orange], [0.12, 0.1, 0.1, white]]) {
      mb.within(move(x, 0, z), () => {
        mb.lathe(GOODS, lod === 0 ? [[r, 0], [r + 0.012, 0.03], [r, 0.07], [r - 0.045, 0.08], [r - 0.07, 0.02]] : [[r, 0], [r - 0.02, 0.075], [0, 0.03]], n, { color, smooth: true });
        if (lod === 0) mb.within(move(0.01, 0.055, 0), () => mb.lathe(GOODS, [[r - 0.01, 0], [r - 0.005, 0.035], [r - 0.05, 0.045]], n, { color: color === white ? red : yellow, smooth: true }));
      });
    }
    basket(mb, 0.01, 0, -0.1, 0.1, 0.08, 0xe6d3ae, lod);
    mound(mb, 0.01, 0.06, -0.1, 0.09, 0.09, 0.09, yellow, lod, 1.8);
    if (lod === 0) mound(mb, -0.17, 0, -0.1, 0.06, 0.06, 0.05, leaf, 1, 3);
  },
  /** A few green coconuts; several of these make a heap. */
  street_nuts(mb, lod) {
    const green = [0xffffff, 0xe0e8cc, 0xf2f0d4, 0xd4e0bc, 0xffffff];
    if (lod === 2) return void frustum(mb, GOODS, 0, 0, 0, [0.23, 0.19], [0.1, 0.08], 0.26);
    const nuts = [[-0.12, 0.1, 0.08], [0.11, 0.1, 0.11], [0.01, 0.1, -0.11], [0.02, 0.22, 0.03], [-0.17, 0.09, -0.12]];
    nuts.slice(0, lod === 0 ? 5 : 4).forEach(([x, y, z], i) => ball(mb, x, y, z, 0.098, green[i], { n: lod === 0 ? 7 : 5, tall: 1.08, rough: lod > 0 }));
  },
  /** Glass case with puffed rice and mixtures, open towards the seller. */
  street_case(mb, lod) {
    const [w, d, h] = [0.58, 0.38, 0.55];
    const red = { color: 0xb4452f };
    mb.box(METAL, -w, 0, -d, w, 0.06, d, { ...red, faces: 'xXyzZ' });
    mb.box(METAL, -w - 0.02, h - 0.04, -d - 0.02, w + 0.02, h, d + 0.02, { ...red, faces: lod === 0 ? undefined : 'xXyzZ' });
    if (lod === 2) return void mb.box(GOODS, -w + 0.03, 0.06, -d + 0.03, w - 0.03, h - 0.04, d - 0.03, { color: 0xd8b878, faces: 'xXzZ' });
    for (const x of [-w + 0.015, w - 0.015]) for (const z of [-d + 0.015, d - 0.015]) mb.box(METAL, x - 0.015, 0.06, z - 0.015, x + 0.015, h - 0.04, z + 0.015, { ...red, faces: 'xXzZ' });
    for (const [x, z, c] of [[-0.37, 0.17, 0xeae2cb], [0, 0.17, 0xcf9a3c], [0.37, 0.17, 0xb9772e], [-0.37, -0.18, 0xd6b04e], [0, -0.18, 0x8c5a2c], [0.37, -0.18, 0xc8b27a]]) {
      if (lod === 0) mound(mb, x, 0.06, z, 0.17, 0.16, 0.2, c, z > 0 ? 0 : 1, 5);
      else if (z > 0) frustum(mb, GOODS, x, 0.06, 0, [0.17, 0.32], [0.08, 0.2], 0.2, { color: c });
    }
  },
};

export const WARE_MODELS = Object.freeze(MODELS);
/** The material that takes the colour of the copy; pieces that are not named here take it as a whole. */
export const WARE_PAINT = Object.freeze({
  street_slat_box: GOODS, street_sack_open: GOODS, street_tray: GOODS, street_cooler: METAL, street_table: WOOD,
});
