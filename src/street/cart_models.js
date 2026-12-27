// Push-carts of street vendors, painted by the instance. What lies on them is put together from single pieces: wares.js.
// All MODELLED and generic. Origin on the ground under the middle, customers on the side of +z.

import { Rng } from '../shared/rng.js';
import { METAL, frustum, sheet } from './goods.js';

const WOOD = 'wood';
const CLOTH = 'fabric';
export const CART = Object.freeze({ x: 0.98, z: 0.56, height: 0.84 });
/** The two-wheeled cart that is pulled, standing on its props. */
export const BARROW = Object.freeze({ x: 0.62, z: 1.15, height: 0.8, handle: 1.05 });

/** Spoked wheel at (x, z) that turns about an axis along z, seen from both sides. */
function wheel(mb, x, z, r, lod) {
  mb.within([1, 0, 0, x, 0, 0, 1, r, 0, -1, 0, z], () => {
    const n = lod === 0 ? 14 : 7;
    mb.lathe('rubber', [[r - 0.035, -0.016], [r, -0.014], [r, 0.014], [r - 0.035, 0.016]], n);
    if (lod > 0) return;
    mb.lathe('rubber', [[r - 0.035, 0.016], [r - 0.035, -0.016]], n);
    mb.lathe('metal_bare', [[0, -0.05], [0.028, -0.05], [0.028, 0.05], [0, 0.05]], 6);
    for (let i = 0; i < 6; i++) {
      const [c, s] = [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)];
      mb.within([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0], () => mb.box('metal_bare', -r + 0.03, -0.004, -0.002, r - 0.03, 0.004, 0.002, { faces: 'yY' }));
    }
  });
}

/** Hand cart on four wheels. @param {{color?: number}} [paint] of its frame, if the instance does not give it */
function cart(mb, lod, paint = {}) {
  const { x: hx, z: hz, height: h } = CART;
  if (lod === 2) {
    mb.box('wood_painted', -hx, h - 0.16, -hz, hx, h, hz, { ...paint, faces: 'xXyzZ' });
    for (const s of [-1, 1]) mb.box('rubber', s * 0.6 - 0.27, 0, -hz + 0.02, s * 0.6 + 0.27, 0.56, hz - 0.02, { faces: 'zZ' });
    return;
  }
  mb.box(WOOD, -hx, h - 0.03, -hz, hx, h, hz);
  for (const s of [-1, 1]) {
    mb.box('wood_painted', -hx - 0.02, h - 0.14, s * hz - 0.02, hx + 0.02, h + 0.05, s * hz + 0.02, paint);
    mb.box('wood_painted', s * hx - 0.02, h - 0.14, -hz + 0.02, s * hx + 0.02, h + 0.05, hz - 0.02, { ...paint, faces: 'xXyY' });
    for (const t of [-1, 1]) {
      wheel(mb, s * 0.6, t * (hz - 0.075), 0.29, lod);
      mb.box(METAL, s * 0.6 - 0.018, 0.29, t * (hz - 0.13) - 0.012, s * 0.6 + 0.018, h - 0.14, t * (hz - 0.13) + 0.012, { color: 0x55595b, faces: 'xXzZ' });
    }
    mb.box(METAL, s * 0.6 - 0.013, 0.277, -hz + 0.03, s * 0.6 + 0.013, 0.303, hz - 0.03, { color: 0x55595b, faces: 'xXyY' });
  }
  if (lod > 0) return;
  mb.tube(METAL, [[-hx + 0.02, h - 0.08, -hz + 0.1], [-hx - 0.24, h + 0.06, -hz + 0.12], [-hx - 0.24, h + 0.06, hz - 0.12], [-hx + 0.02, h - 0.08, hz - 0.1]], 0.016, 6, { color: 0x8d9296 });
  for (let i = 1; i < 6; i++) mb.box(WOOD, -hx + (2 * hx * i) / 6 - 0.004, h, -hz + 0.02, -hx + (2 * hx * i) / 6 + 0.004, h + 0.0015, hz - 0.02, { faces: 'y', ao: 0.4 });
}

/** Two-wheeled barrow for loads, tipped forward onto its handles' prop. It lies along z, handles towards +z. */
function barrow(mb, lod) {
  const { x: hx, z: hz, height: h, handle } = BARROW;
  const r = 0.38;
  if (lod === 2) {
    mb.box('wood_painted', -hx, h - 0.1, -hz, hx, h, hz, { faces: 'xXyzZ' });
    for (const s of [-1, 1]) mb.box('rubber', s * (hx + 0.05) - 0.02, 0, -r - 0.1, s * (hx + 0.05) + 0.02, 2 * r, r - 0.1, { faces: 'xX' });
    return;
  }
  const planks = lod === 0 ? 6 : 1;
  for (let i = 0; i < planks; i++) {
    const w = (2 * hx) / planks;
    mb.box(WOOD, -hx + i * w + (lod === 0 ? 0.006 : 0), h - 0.028, -hz, -hx + (i + 1) * w, h, hz);
  }
  for (const s of [-1, 1]) {
    // Beams run on as handles.
    mb.box('wood_painted', s * (hx - 0.1) - 0.03, h - 0.1, -hz, s * (hx - 0.1) + 0.03, h - 0.028, hz + (lod === 0 ? 0.02 : 0));
    mb.tube(WOOD, [[s * (hx - 0.1), h - 0.06, hz], [s * (hx - 0.14), h - 0.03, hz + 0.3], [s * (hx - 0.16), h + 0.02, hz + handle * 0.62]], [0.03, 0.026, 0.02], lod === 0 ? 6 : 4, { caps: lod === 0 });
    mb.within([0, 0, 1, s * (hx + 0.05), 0, 1, 0, 0, -1, 0, 0, -0.1], () => wheel(mb, 0, 0, r, lod));
    mb.box(WOOD, s * (hx - 0.12) - 0.025, 0, hz - 0.2, s * (hx - 0.12) + 0.025, h - 0.1, hz - 0.15, { faces: 'xXzZ' });
  }
  // The bar that one pulls at.
  mb.tube(WOOD, [[-hx + 0.13, h + 0.018, hz + handle * 0.62 - 0.03], [hx - 0.13, h + 0.018, hz + handle * 0.62 - 0.03]], 0.02, lod === 0 ? 6 : 3, { caps: lod === 0 });
  mb.box(METAL, -hx - 0.09, r - 0.016, -0.116, hx + 0.09, r + 0.016, -0.084, { color: 0x4d5052, faces: lod === 0 ? 'xXyYzZ' : 'yzZ' });
  mb.box('wood_painted', -hx + 0.05, h - 0.1, -0.14, hx - 0.05, h - 0.03, -0.06, { faces: 'YzZ' });
  for (const s of [-1, 1]) mb.box(METAL, s * (hx - 0.1) - 0.02, r + 0.01, -0.13, s * (hx - 0.1) + 0.02, h - 0.1, -0.07, { color: 0x4d5052, faces: 'xXzZ' });
}

/** Height of a cart that is covered up, and what its tarpaulin is painted like. */
export const COVERED = Object.freeze({ height: 1.32, tints: Object.freeze([0x4b72a0, 0x6d8aa6, 0x3a3f44, 0x8d9092, 0xc4bda8, 0x6f7a58, 0x7d6a50]) });

/** The cart put away with its goods on it, under a tarpaulin that is tied down. The instance tints the tarpaulin. */
function covered(mb, lod) {
  const { x: hx, z: hz, height: h } = CART;
  const high = COVERED.height - h - 0.02;
  cart(mb, lod, { color: 0x6f6658 });
  if (lod === 2) return void frustum(mb, CLOTH, 0, h - 0.18, 0, [hx + 0.05, hz + 0.05], [hx * 0.62, hz * 0.5], high + 0.12, {});
  const rng = new Rng('load', 'covered');
  const lumps = Array.from({ length: 5 }, () => [rng.range(-0.6, 0.6), rng.range(-0.25, 0.25), rng.range(0.1, 0.2)]);
  const flat = (t) => Math.min(1, Math.max(0, (1 - t) / 0.55));
  /** Over the edge of the cart it hangs down. */
  const at = (u, v) => {
    const [p, q] = [(2 * u - 1) * 1.18, (2 * v - 1) * 1.3];
    const [a, b] = [Math.min(1, Math.abs(p)), Math.min(1, Math.abs(q))];
    const [over, beside] = [Math.max(0, Math.abs(p) - 1), Math.max(0, Math.abs(q) - 1)];
    const [x, z] = [Math.sign(p) * (a * (hx + 0.03) + 0.2 * over), Math.sign(q) * (b * (hz + 0.03) + 0.15 * beside)];
    const rise = Math.sqrt(flat(a) * flat(b));
    const lump = lumps.reduce((sum, [lx, lz, r]) => sum + r * Math.max(0, 1 - Math.hypot(x - lx, z - lz) / 0.42), 0);
    return [x, h + 0.055 + (high - 0.06) * rise * Math.min(1, 0.62 + lump) - (over * 1.6 + beside * 1.05) * (0.85 + 0.15 * Math.sin(9 * u + 7 * v)), z];
  };
  sheet(mb, at, ...(lod === 0 ? [12, 9] : [6, 4]), undefined);
  if (lod > 0) return;
  for (const u of [0.3, 0.68]) mb.tube(WOOD, Array.from({ length: 9 }, (_, i) => { const [x, y, z] = at(u, i / 8); return [x, y + 0.008, z * 1.006]; }), 0.006, 3, { caps: false });
}

export const CART_MODELS = Object.freeze({ street_barrow: barrow, street_cart: cart, street_cart_covered: covered });
