// Models of street vendors' things: cloth roofs, tables with goods, carts, cabins. All stand at the origin and face +z, the
// side of the customers. All MODELLED and generic. A stall is put together from several of them, see stalls.js.
//
// Each model costs one draw call, or two if it has both cloth, which is seen from two sides, and other materials. So whatever
// is mostly cloth is all made of `fabric`, and everything else has none.

import { Rng } from '../shared/rng.js';
import { GOODS, METAL, THING, along, frustum, jar, kettle, move, plate, sheet } from './goods.js';

const WOOD = 'wood';
/** Half the size of a cloth roof between its posts, and the height of its front and back. */
export const ROOF = Object.freeze({ x: 1.28, z: 0.98, front: 2.5, back: 2.82, over: 0.14 });
export const TENT = Object.freeze({ x: 1.28, z: 0.98, eaves: 2.46, ridge: 2.98 });
/** Half sizes of tables and carts, and heights of their tops. */
export const CABIN = Object.freeze({ x: 0.95, z: 0.72, sill: 1.02, counter: 0.16, head: 2.25, top: 2.66 });
const FLAP = { y: 2.52, z: 0.72 };
export const TEA = Object.freeze({ x: 1.05, z: 0.4, drum: 0.89, bench: Object.freeze({ x: -0.2, z: 1.23 }) }); // one can walk between table and bench
export const UMBRELLA = Object.freeze({ r: 1.25, rim: 2.34, top: 2.8 });

/** Cloth roof tied to four posts, higher at the back, sagging between them. `sag`: metres in the middle, `hem`: hanging edge. */
function roof({ paint = null, sag = 0.11, hem = 0 } = {}) {
  return (mb, lod) => {
    const { x: hx, z: hz, front, back, over } = ROOF;
    const at = (u, v) => {
      const [s, t] = [u * 2 - 1, v * 2 - 1]; // v runs from the back to the front
      const pull = 0.05 * (1 - s * s) * Math.sign(t) * Math.abs(t) ** 6; // edges are drawn in between the ties
      const wrinkle = sag > 0.15 ? 0.03 * Math.sin(5 * s + 3 * t) * (1 - t * t) : 0;
      return [s * (hx + over) * (1 - 0.03 * (1 - t * t)), back + (front - back) * v - (sag + wrinkle) * (1 - s * s) * (1 - t * t) - 0.05 * Math.abs(t) ** 8, t * (hz + over) - pull];
    };
    const [nu, nv] = [[8, 6], [4, 2], [paint ? 4 : 1, 1]][lod];
    sheet(mb, at, nu, nv, 0xffffff, paint);
    if (!hem || lod === 2) return;
    // The edge in front hangs down in scallops.
    const n = lod === 0 ? 14 : 4;
    for (let i = 0; i < n; i++) {
      const [p, q] = [at(i / n, 1), at((i + 1) / n, 1)];
      const low = hem * (lod === 0 ? 0.8 + 0.2 * (i % 2) : 0.9);
      mb.quad('fabric', [p[0], p[1] - low, p[2] + 0.01], [q[0], q[1] - low, q[2] + 0.01], q, p, { color: paint ? paint[(i >> 1) % paint.length] : i % 4 < 2 ? 0xffffff : 0xdcdcdc });
    }
  };
}

/** Cloth over a ridge, open in front and behind. */
function tent(mb, lod) {
  const { x, z, eaves, ridge } = TENT;
  const [n, k] = [[4, 5], [2, 2], [1, 1]][lod];
  for (const side of [-1, 1]) {
    const at = (u, v) => {
      const along = u * 2 - 1;
      const out = side > 0 ? v : 1 - v;
      return [along * (x + 0.12), ridge - (ridge - eaves) * out - 0.07 * Math.sin(Math.PI * out) - 0.05 * (1 - along * along) * (1 - out), side * out * (z + 0.16)];
    };
    sheet(mb, at, k, n, 0xffffff, side > 0 ? null : [0xe6e6e6]);
  }
}

function tentFrame(mb, lod) {
  const { x, z, eaves, ridge } = TENT;
  const n = [6, 4, 3][lod];
  for (const sx of [-1, 1]) {
    for (const [sz, h] of [[-1, eaves + 0.05], [0, ridge], [1, eaves + 0.05]]) mb.cylinder(WOOD, sx * x, sz * z, 0, h, 0.03, 0.024, n, { caps: lod === 0 ? 'top' : 'none' });
  }
  if (lod < 2) for (const [sz, h] of [[-1, eaves - 0.02], [0, ridge - 0.07], [1, eaves - 0.02]]) mb.tube(WOOD, [[-x - 0.1, h, sz * z], [x + 0.1, h - 0.01, sz * z]], 0.02, n - 1, { caps: lod === 0 });
}

/** Corrugated sheets on the same posts as a cloth roof, held down with stones. */
function sheetRoof(mb, lod) {
  const { x: hx, z: hz, front, back } = ROOF;
  const o = 0.22;
  const slope = (back - front) / (2 * hz);
  const at = (x, z, up = 0) => [x, front + (hz - z) * slope + 0.02 + up, z];
  const n = lod === 0 ? 3 : 1;
  const w = (2 * (hx + o)) / n;
  for (let i = 0; i < n; i++) {
    const [x0, x1, up] = [-hx - o + i * w - (i ? 0.05 : 0), -hx - o + (i + 1) * w, i % 2 ? 0.015 : 0];
    plate(mb, 'metal_sheet', [at(x0, hz + o, up), at(x1, hz + o, up), at(x1, -hz - o, up), at(x0, -hz - o, up)], lod === 0 ? 0.008 : 0, { color: [0xffffff, 0xdccfc4, 0xf2ece4][i] });
  }
  if (lod > 0) return;
  for (const [x, z] of [[-0.9, -0.7], [0.3, 0.6], [1, -0.5], [-0.2, -0.2]]) mb.within(move(...at(x, z, 0.02)), () => mb.lathe('laterite', [[0.09, 0], [0.1, 0.05], [0.05, 0.1], [0, 0.11]], 6));
}

/** Bamboo posts and rails under a cloth roof. */
function frame(mb, lod) {
  const { x, z, front, back } = ROOF;
  const n = [6, 4, 3][lod];
  for (const sx of [-1, 1]) {
    for (const [sz, h] of [[-1, back], [1, front]]) mb.cylinder(WOOD, sx * x, sz * z, 0, h + (lod === 0 ? 0.07 : 0), 0.032, 0.025, n, { caps: lod === 0 ? 'top' : 'none' });
    if (lod < 2) mb.tube(WOOD, [[sx * x, front - 0.03, z + 0.12], [sx * x, back - 0.03, -z - 0.1]], 0.02, n - 1, { caps: lod === 0 });
  }
  if (lod < 2) for (const [sz, h] of [[-1, back], [1, front]]) mb.tube(WOOD, [[-x - 0.12, h - 0.05, sz * z], [0, h - 0.075, sz * z], [x + 0.12, h - 0.05, sz * z]], 0.021, n - 1, { caps: lod === 0 });
  if (lod > 0) return;
  for (const s of [-1, 1]) mb.tube(WOOD, [[s * x, 1.5, -z], [s * x * 0.45, back - 0.08, -z]], 0.016, 5);
  // Rope at the ties.
  for (const sx of [-1, 1]) for (const [sz, h] of [[-1, back], [1, front]]) mb.cylinder('rubber', sx * x, sz * z, h - 0.09, h - 0.03, 0.036, 0.036, 6, { caps: 'none' });
}

/** Tea stall: counter with stove, kettle, jars and glasses, a drum of water, gas, and in front of it a bench. */
function tea(mb, lod) {
  const rng = new Rng('tea');
  mb.within(move(TEA.bench.x, 0, TEA.bench.z), () => plankBench(mb, lod));
  const { x: hx, z: hz } = TEA;
  const h = 0.84;
  mb.box('wood_painted', -hx, 0.06, -hz, hx - 0.42, h - 0.03, hz, { color: 0x3b7a94, faces: 'xXzZ' });
  mb.box(WOOD, -hx - 0.02, h - 0.03, -hz - 0.02, hx - 0.4, h, hz + 0.02, { faces: lod === 0 ? undefined : 'xXyzZ' });
  mb.cylinder(THING, TEA.drum, -0.12, 0, 0.72, 0.2, 0.2, [12, 6, 4][lod], { color: 0x2f62a8 });
  mb.within(move(TEA.drum, 0, 0.25), () => gas(mb, lod));
  if (lod === 2) {
    mb.box(GOODS, -0.95, h, -0.3, 0.4, h + 0.22, 0.2, { color: 0xa88454, faces: 'xXyzZ' });
    return;
  }
  // Stove of sheet metal and clay.
  mb.cylinder(METAL, -0.72, 0.02, h, h + 0.17, 0.17, 0.16, lod === 0 ? 10 : 5, { color: 0x5a4a40 });
  kettle(mb, -0.72, h + 0.17, 0.02, 0.6, lod);
  mb.within(move(-0.28, h, -0.12), () => mb.lathe('metal_bare', [[0.12, 0], [0.13, 0.15], [0.14, 0.155], [0.12, 0.15], [0.115, 0.1], [0, 0.1]], lod === 0 ? 12 : 6));
  for (let i = 0; i < 5; i++) jar(mb, 0 + i * 0.14, h, -0.24, 0.06, 0.2, rng.pick([0xc9964a, 0xb9813a, 0xd9b46a, 0x8c5a35]), rng.pick([0xb23a2e, 0x2f62a8, 0x3f7a4d]), lod);
  if (lod > 0) return;
  for (let i = 0; i < 8; i++) mb.within(move(0.02 + (i % 4) * 0.085, h, 0.12 + (i >> 2) * 0.1), () => mb.lathe('plastic', [[0.024, 0], [0.032, 0.085], [0.028, 0.085], [0.024, 0.05], [0, 0.05]], 8, { color: i < 3 ? 0xb8794a : 0xd9e2df }));
  for (let i = 0; i < 4; i++) mb.box('wood_painted', -hx - 0.004, 0.12 + i * 0.17, hz + 0.001, hx - 0.42, 0.125 + i * 0.17, hz + 0.004, { color: 0x2c6078, faces: 'z' });
  mb.box(THING, 0.34, h, 0.1, 0.56, h + 0.02, 0.3, { color: 0xc9b9a0, faces: 'xXyzZ' }); // folded cloth
}

/** Gas cylinder of a stove. */
function gas(mb, lod) {
  const paint = { color: 0xb23328 };
  if (lod > 0) return void mb.cylinder(METAL, 0, 0, 0, 0.5, 0.155, 0.11, lod === 1 ? 6 : 4, paint);
  mb.lathe(METAL, [[0.13, 0], [0.13, 0.04], [0.155, 0.07], [0.158, 0.44], [0.11, 0.52], [0.04, 0.54], [0.035, 0.6], [0, 0.6]], 12, paint);
  mb.lathe(METAL, [[0.09, 0.52], [0.095, 0.6], [0.088, 0.6], [0.082, 0.52]], 10, { color: 0x8d9396 });
}

/** Plank bench: half its length and width. */
export const PLANK = Object.freeze({ x: 0.75, z: 0.14, height: 0.44 });
function plankBench(mb, lod) {
  const { x, z, height: h } = PLANK;
  mb.box(WOOD, -x, h - 0.035, -z, x, h, z, { faces: lod === 2 ? 'xXyzZ' : 'xXyYzZ' });
  for (const s of [-1, 1]) mb.box(WOOD, s * (x - 0.16) - 0.02, 0, -z + 0.02, s * (x - 0.16) + 0.02, h - 0.035, z - 0.02, { faces: 'xXzZ' });
  if (lod === 0) mb.box(WOOD, -x + 0.18, 0.16, -0.015, x - 0.18, 0.2, 0.015, { faces: 'yYzZ' });
}

/** Laths over the joints of the sides and the back of a cabin, and a skirting that has got wet. `top(z)`: height of its roof. */
function laths(mb, lod, top) {
  const { x: hx, z: hz } = CABIN;
  const low = 0.24;
  const [lath, damp] = [{ color: 0xcdcac2 }, { color: 0xb9ab98 }];
  // Along one side: `at(a, y, out)` is a point a metres from its middle, `half` half its length.
  const side = (half, at, n, eaves) => {
    const strip = (a0, a1, y0, y1, out, opts) => {
      mb.quad(METAL, at(a0, y0, out), at(a1, y0, out), at(a1, y1, out), at(a0, y1, out), opts);
      if (lod > 0) return;
      mb.quad(METAL, at(a0, y0, 0), at(a0, y0, out), at(a0, y1, out), at(a0, y1, 0), opts);
      mb.quad(METAL, at(a1, y0, out), at(a1, y0, 0), at(a1, y1, 0), at(a1, y1, out), opts);
    };
    strip(-half, half, low, low + 0.3, 0.006, damp);
    for (let i = 0; i <= n; i++) {
      const a = -half + 0.03 + ((2 * half - 0.06) * i) / n;
      strip(a - 0.028, a + 0.028, low, eaves(a) - 0.03, 0.016, lath);
    }
    strip(-half, half, 1.32, 1.39, 0.02, lath);
  };
  const n = lod === 0 ? 4 : 2;
  side(hx, (a, y, out) => [-a, y, -hz - out], n, () => top(-hz));
  for (const s of [-1, 1]) side(hz, (a, y, out) => [s * (hx + out), y, -s * a], lod === 0 ? 3 : 2, (a) => top(-s * a));
}

/** Small cabin of planks and sheet metal on stones, shut or with an opening for cabinGoods(). */
function cabin(open) {
  return (mb, lod) => {
    const { x: hx, z: hz, sill, head, top } = CABIN;
    const low = 0.24;
    const o = 0.2; // eaves
    const [back, front] = [top - 0.15, top];
    const lid = (z) => back + ((front - back) * (z + hz + o)) / (2 * (hz + o)) - 0.012;
    const wall = (x0, x1, y0, y1, z = hz) => mb.quad(METAL, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]);
    for (const s of [-1, 1]) for (const t of [-1, 1]) mb.box('brick', s * (hx - 0.16) - 0.12, 0, t * (hz - 0.14) - 0.12, s * (hx - 0.16) + 0.12, low, t * (hz - 0.14) + 0.12, { faces: 'xXzZ' });
    mb.box(METAL, -hx, low, -hz, hx, lid(-hz), hz, { faces: lod === 2 ? 'Z' : 'ZY' });
    for (const s of [-1, 1]) mb.quad(METAL, [s * hx, low, s * hz], [s * hx, low, -s * hz], [s * hx, lid(-s * hz), -s * hz], [s * hx, lid(s * hz), s * hz]);
    plate(mb, 'metal_sheet', [[-hx - o, front, hz + o], [hx + o, front, hz + o], [hx + o, back, -hz - o], [-hx - o, back, -hz - o]], lod === 0 ? 0.014 : 0, { color: 0xb9b4ab });
    if (lod < 2) laths(mb, lod, lid);
    if (open) {
      wall(-hx, hx, low, sill);
      wall(-hx, hx, head, lid(hz));
      for (const s of [-1, 1]) wall(Math.min(s * hx, s * (hx - 0.1)), Math.max(s * hx, s * (hx - 0.1)), sill, head);
      // The shutter, propped up.
      plate(mb, METAL, [[-hx, FLAP.y, hz + FLAP.z], [hx, FLAP.y, hz + FLAP.z], [hx, head + 0.02, hz], [-hx, head + 0.02, hz]], lod === 0 ? 0.02 : 0, {});
      return;
    }
    wall(-hx, hx, low, lid(hz));
    if (lod === 2) return;
    const n = lod === 0 ? 9 : 3;
    for (let i = 1; i < n; i++) mb.box(METAL, -hx + (2 * hx * i) / n - 0.012, low + 0.03, hz, -hx + (2 * hx * i) / n + 0.012, top - 0.2, hz + 0.012, { color: 0xc9c9c9, faces: 'xXyz' });
    for (const y of [0.85, 1.65]) mb.box(METAL, -hx + 0.03, y, hz + 0.012, hx - 0.03, y + 0.05, hz + 0.03, { color: 0x8a8a8a, faces: 'xXyYz' });
    if (lod > 0) return;
    mb.box('metal_bare', -0.03, 1.55, hz + 0.03, 0.03, 1.63, hz + 0.055, { faces: 'xXyYz' });
    mb.tube('metal_bare', [[-0.02, 1.63, hz + 0.042], [-0.018, 1.67, hz + 0.042], [0.018, 1.67, hz + 0.042], [0.02, 1.63, hz + 0.042]], 0.005, 4);
  };
}

/** What is seen in the opening of a cabin: counter, jars, shelf with packets. */
function cabinGoods(mb, lod, rng) {
  const { x: hx, z: hz, sill, head, counter } = CABIN;
  const [ix, inner] = [hx - 0.1, -hz + 0.12];
  mb.quad('interior_dark', [-ix, sill, inner], [ix, sill, inner], [ix, head, inner], [-ix, head, inner]);
  for (const s of [-1, 1]) {
    const [a, b] = s > 0 ? [inner, hz] : [hz, inner];
    mb.quad('interior_dark', [s * ix, sill, a], [s * ix, sill, b], [s * ix, head, b], [s * ix, head, a]);
  }
  mb.quad('interior_dark', [-ix, head, inner], [ix, head, inner], [ix, head, hz], [-ix, head, hz]);
  mb.box(WOOD, -hx + 0.02, sill - 0.03, inner, hx - 0.02, sill, hz + counter, { faces: 'xXyYz' });
  const colors = [0xc9392e, 0xe0a92e, 0x2f7f4b, 0x2e6fb0, 0xd86a2c, 0xd3a27a, 0x8c3f6a];
  if (lod === 2) {
    mb.box(THING, -ix + 0.05, sill, 0.1, ix - 0.05, sill + 0.24, 0.6, { color: 0xb98a4c, faces: 'xXyz' });
    mb.quad(THING, [-ix, 1.45, inner + 0.1], [ix, 1.45, inner + 0.1], [ix, 1.95, inner + 0.1], [-ix, 1.95, inner + 0.1], { color: 0xb5643c });
    return;
  }
  const n = lod === 0 ? 7 : 3;
  for (let i = 0; i < n; i++) jar(mb, -0.68 + (i * 1.36) / (n - 1), sill, 0.42, 0.075, 0.22, rng.pick([0xc9964a, 0xb9813a, 0xd9b46a, 0xa8562f]), rng.pick([0xb23a2e, 0x2f62a8, 0x3f7a4d]), lod);
  mb.box(WOOD, -ix, 1.46, inner, ix, 1.485, inner + 0.24, { faces: 'yYz' });
  for (let i = 0; i < (lod === 0 ? 9 : 4); i++) {
    const [w, x] = [lod === 0 ? 0.085 : 0.2, -ix + 0.1 + (i * (2 * ix - 0.2)) / (lod === 0 ? 8 : 3)];
    mb.box(THING, x - w, 1.485, inner + 0.03, x + w, 1.485 + rng.range(0.16, 0.34), inner + 0.2, { color: colors[i % 7], faces: 'xXyz' });
  }
  if (lod > 0) return;
  // Strips of small packets hang from the front edge.
  for (let i = 0; i < 8; i++) {
    const x = -0.74 + i * 0.21;
    for (let k = 0; k < 5; k++) mb.quad(THING, [x - 0.04, head - 0.04 - (k + 1) * 0.095, hz - 0.03], [x + 0.04, head - 0.04 - (k + 1) * 0.095, hz - 0.03], [x + 0.04, head - 0.045 - k * 0.095, hz - 0.035], [x - 0.04, head - 0.045 - k * 0.095, hz - 0.035], { color: colors[(i * 2 + (k >> 2)) % 7] });
  }
  for (const s of [-1, 1]) mb.tube('metal_bare', [[s * (hx - 0.04), 1.74, hz + 0.02], [s * (hx - 0.04), FLAP.y - 0.03, hz + FLAP.z - 0.05]], 0.01, 4);
}

/** Large umbrella, its pole in a bag of sand. */
function umbrella(paint) {
  return (mb, lod) => {
    const { r, rim, top } = UMBRELLA;
    const n = [16, 8, 6][lod];
    const ribs = [8, 8, 6][lod];
    for (let i = 0; i < n; i++) {
      const color = paint ? paint[Math.floor((i * ribs) / n) % paint.length] : i % 2 && lod < 2 ? 0xe4e4e4 : 0xffffff;
      const [a, b] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
      const at = (angle, k, y) => [Math.cos(angle) * r * k * (lod === 0 && Math.round((angle * n) / Math.PI / 2) % 2 ? 0.965 : 1), y, -Math.sin(angle) * r * k];
      const mid = rim + (top - rim) * 0.66;
      if (lod === 0) {
        mb.quad('fabric', at(a, 1, rim), at(b, 1, rim), at(b, 0.5, mid), at(a, 0.5, mid), { color });
        mb.tri('fabric', at(a, 0.5, mid), at(b, 0.5, mid), [0, top, 0], { color });
      } else mb.tri('fabric', at(a, 1, rim), at(b, 1, rim), [0, top, 0], { color });
    }
    mb.cylinder('fabric', 0, 0, 0, top + (lod === 0 ? 0.05 : 0), 0.022, 0.022, [8, 5, 3][lod], { color: 0xc9c9c4, caps: lod === 0 ? 'top' : 'none' });
    if (lod < 2) mb.lathe('fabric', [[0.17, 0], [0.2, 0.05], [0.17, 0.12], [0.05, 0.16]], lod === 0 ? 10 : 6, { color: 0xb3a27e, smooth: true });
    if (lod > 0) return;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      mb.tube('fabric', [[0, rim - 0.14, 0], [Math.cos(a) * r * 0.55, rim + (top - rim) * 0.52, -Math.sin(a) * r * 0.55]], 0.006, 3, { color: 0xc9c9c4 });
    }
  };
}

const withRng = (name, draw) => (mb, lod) => draw(mb, lod, new Rng('goods', name));

const both = (...draw) => (mb, lod) => draw.forEach((d) => d(mb, lod));

export const STALL_MODELS = Object.freeze({
  street_tarp_slack: both(frame, roof({ sag: 0.2, hem: 0.12 })),
  street_tent: both(tentFrame, tent),
  street_sheet_roof: both(frame, sheetRoof),
  street_tea_stall: tea,
  street_cabin: both(cabin(true), withRng('cabin', cabinGoods)),
  street_cabin_shut: cabin(false),
  street_umbrella: umbrella(null),
  street_umbrella_camo: umbrella([0x6b6f45, 0x4f5a38, 0x8a8058, 0x5d5a3e]),
});
