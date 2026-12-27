// What carts and small lorries carry: fruit in piles, green coconuts, bananas, gunny sacks, crates, baskets, milk cans.
// Everything stands on the height it is given; nothing carries a name.

import { add, multiply, rotationX, rotationY, rotationZ, translation } from '../../shared/mesh_builder.js';
import { PI, Sheet, emitGrid, gridNormals, lerp, pipe, roundedBox, steps } from '../form.js';
import { blend, patches, shade, stamp } from './kit.js';

/** Repeatable numbers 0..1. */
export function dice(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    s ^= s >>> 12;
    return (s >>> 0) / 4294967296;
  };
}

const stretch = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0];

/** Round fruit of radius 1 about its middle; the underside is left open because it always lies on something. */
const ball = (segs, stalk) => stamp((mb) => {
  mb.lathe('plastic', [[0.7, -0.68], [1, 0], [0.7, 0.72], [0, 0.97]], segs, { smooth: true });
  if (stalk) mb.lathe('plastic', [[0.1, 0.9], [0, 1.2]], 3, { color: 0x4d5a28 });
});

/** Coconut as cut from the palm: pointed at the lower end, with the pale cut of the stalk on top. */
const nut = stamp((mb) => {
  mb.lathe('plastic', [[0.4, -0.9], [1, -0.05], [0.72, 0.7], [0.24, 0.97]], 8, { smooth: true });
  mb.lathe('plastic', [[0.235, 0.88], [0.21, 1.03], [0, 1.02]], 4, { color: 0xffe9c0 });
});

/**
 * Pile of fruit on a rectangle, layer over layer; those inside are left out.
 * @param {{r: number, colors: number[], seed?: number, segs?: number, tall?: number, layers?: number, stalk?: boolean, coconut?: boolean}} o
 */
export function pile(mb, [x0, x1], y, [z0, z1], { r, colors, seed = 1, segs = 7, tall = 1, layers = 9, stalk = false, coconut = false }) {
  const roll = dice(seed);
  const one = coconut ? nut : ball(segs, stalk);
  const [nx, nz] = [Math.floor((x1 - x0) / (2 * r) + 0.02), Math.floor((z1 - z0) / (2 * r) + 0.02)];
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const top = Math.min(nx, nz, layers) - 1;
  for (let k = 0; k <= top; k++) {
    const [mx, mz] = [nx - k, nz - k];
    for (let i = 0; i < mx; i++) for (let j = 0; j < mz; j++) {
      const hidden = i > 0 && j > 0 && i < mx - 1 && j < mz - 1 && k < top;
      if (hidden) continue;
      const at = [cx + (2 * i - mx + 1) * r + (roll() - 0.5) * r * 0.12, y + r * tall * (0.86 + 1.38 * k), cz + (2 * j - mz + 1) * r + (roll() - 0.5) * r * 0.12];
      const lean = multiply(rotationY(roll() * 2 * PI), rotationX((roll() - 0.5) * (coconut ? 1.1 : 0.9)));
      const s = r * lerp(0.93, 1.03, roll());
      const c = colors[Math.floor(roll() * colors.length)];
      mb.append(one, multiply(multiply(translation(...at), lean), stretch(s, s * tall, s)), { color: shade(c, lerp(0.86, 1.06, roll())), ao: k < top ? 0.85 : 1 });
    }
  }
}

/** Fried pastry: a filled triangle of dough standing on its base, about 8 cm wide, unit size. */
const pastry = stamp((mb) => {
  const base = [0, 1, 2].map((i) => [Math.cos((i * 2 * PI) / 3), 0, -Math.sin((i * 2 * PI) / 3)]);
  const tip = [0.08, 1.05, 0.05];
  for (let i = 0; i < 3; i++) {
    const [a, b] = [base[i], base[(i + 1) % 3]];
    const belly = [0, 1, 2].map((k) => (a[k] + b[k] + tip[k]) / 3 + (k === 1 ? 0.06 : ((a[k] + b[k]) / 2) * 0.42));
    for (const [p, q, tone] of [[a, b, 0xe4e0da], [b, tip, 0xffffff], [tip, a, 0xf4f0ea]]) mb.tri('plastic', p, q, belly, { color: tone });
  }
});

/** Heap of such pastries on a tray, every one turned its own way. */
export function pastries(mb, [x0, x1], y, [z0, z1], { r = 0.044, colors, seed = 1, layers = 2 }) {
  const roll = dice(seed);
  const step = r * 1.55;
  for (let k = 0; k < layers; k++) {
    const [w, l] = [x1 - x0 - 2 * r - k * step, z1 - z0 - 2 * r - k * step];
    const [nx, nz] = [Math.max(1, Math.round(w / step) + 1), Math.max(1, Math.round(l / step) + 1)];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const at = [(x0 + x1) / 2 + w * (nx > 1 ? i / (nx - 1) - 0.5 : 0), y + k * r * 0.72, (z0 + z1) / 2 + l * (nz > 1 ? j / (nz - 1) - 0.5 : 0)];
      const lean = multiply(rotationY(roll() * 2 * PI), rotationX((roll() - 0.5) * 0.5 * Math.min(1, k)));
      const s = r * lerp(0.92, 1.04, roll());
      mb.append(pastry, multiply(multiply(translation(...at), lean), stretch(s, s, s)), { color: shade(colors[Math.floor(roll() * colors.length)], lerp(0.88, 1.08, roll())), ao: k < layers - 1 ? 0.75 : 1 });
    }
  }
}

/** Heap at a distance: four slopes and a top in the picture of heaped fruit. `grain`: size of a piece against an orange. */
export function block(mb, [x0, x1], y, [z0, z1], h, slope, color, grain = 1, material = 'goods') {
  mb.within(multiply(translation((x0 + x1) / 2, y, (z0 + z1) / 2), stretch(grain, grain, grain)), () => {
    const [a, b] = [(x1 - x0) / 2 / grain, (z1 - z0) / 2 / grain];
    const [t, s] = [h / grain, slope / grain];
    const lo = [[-a, 0, b], [a, 0, b], [a, 0, -b], [-a, 0, -b]];
    const hi = [[-a + s, t, b - s], [a - s, t, b - s], [a - s, t, -b + s], [-a + s, t, -b + s]];
    for (let i = 0; i < 4; i++) mb.quad(material, lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i], { color });
    mb.quad(material, ...hi, { color });
  });
}

/** One hand of bananas lying on its side, fruits bent upwards. */
export function bananas(mb, [x, y, z], yaw, seed, { count = 6, size = 1, colors = [0xf1c62f, 0xe9bb28, 0xd9b83a] } = {}) {
  const roll = dice(seed);
  mb.within(multiply(translation(x, y, z), rotationY(yaw)), () => {
    for (let i = 0; i < count; i++) {
      const row = i % 2;
      const a = (i - (count - 1) / 2) * 0.19;
      const l = 0.165 * size * lerp(0.9, 1.05, roll());
      const at = (t, up) => [Math.sin(a) * l * t + a * 0.03, 0.017 * size + row * 0.026 * size + up * size, Math.cos(a) * l * t];
      const p = [at(0, 0.024), at(0.16, 0.01), at(0.58, 0.003), at(1, 0.05)];
      mb.tube('plastic', p, [0.006, 0.0145, 0.0175, 0.005].map((r) => r * size), 4, { color: colors[Math.floor(roll() * colors.length)], caps: true });
    }
    mb.tube('plastic', [[0, 0.018 * size, -0.03 * size], [0, 0.036 * size, 0.012 * size]], [0.011 * size, 0.017 * size], 5, { color: 0x7d7a35, caps: true });
  });
}

/** Woven round basket, open above; the caller fills it. */
export function basket(mb, [x, y, z], r, h, { color = 0xb98f55, material = 'wood', segs = 12, lod = 0 } = {}) {
  mb.within(translation(x, y, z), () => {
    if (lod > 0) {
      mb.lathe(material, [[r * 0.78, 0], [r, h]], 7, { color });
      mb.lathe(material, [[r, h], [r * 0.88, h * 0.45]], 7, { color: shade(color, 0.7), ao: 0.6 });
      return;
    }
    mb.lathe(material, [[r * 0.78, 0], [r * 0.95, h * 0.55], [r, h]], segs, { smooth: true, color });
    mb.lathe(material, [[r, h], [r * 1.05, h + 0.006], [r * 1.03, h + 0.016], [r * 0.94, h + 0.012]], segs, { smooth: true, color: shade(color, 0.85) });
    mb.lathe(material, [[r * 0.94, h + 0.012], [r * 0.9, h * 0.5]], segs, { color: shade(color, 0.7), ao: 0.6 });
  });
}

/** Low mound of small things in the picture of heaped goods. `grain`: how many times smaller than oranges they are. */
export function mound(mb, [x, y, z], rx, rz, h, color, { grain = 2, segs = 10 } = {}) {
  mb.within(multiply(translation(x, y, z), stretch(1 / grain, 1 / grain, rz / rx / grain)), () => mb.lathe('goods', [[1, 0], [0.92, 0.4], [0.6, 0.82], [0, 1]].map(([r, t]) => [r * rx * grain, t * h * grain]), segs, { smooth: true, color }));
}

/**
 * Filled gunny sack lying along local z, `at` the middle of its underside.
 * @param {number[]} size [width, height, length]
 */
export function sack(mb, at, yaw, [w, h, l], { color = 0xb99a6a, seed = 1, lod = 0, tilt = 0, cloth = 'fabric' } = {}) {
  const roll = dice(seed);
  const [p1, p2] = [roll() * 6, roll() * 6];
  const [na, material] = lod === 0 ? [10, cloth] : [6, 'plastic'];
  const form = new Sheet((a, t) => {
    const e = Math.min(1, (1 - Math.abs(t)) / 0.3);
    const k = 0.5 + 0.5 * Math.sqrt(Math.max(0, e * (2 - e)));
    const lump = 1 + 0.05 * Math.sin(3 * a + p1 + 2 * t) + 0.04 * Math.sin(5 * t + p2);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const q = (v) => Math.sign(v) * Math.abs(v) ** 0.72;
    return [q(c) * (w / 2) * k * lump * (1 - 0.12 * Math.max(0, 1 - e)), Math.max(0.002, h / 2 + q(s) * (h / 2) * lump * (s > 0 ? k : 0.6 + 0.4 * k)), (t * l) / 2];
  }, { domain: [-10, 10, -1, 1] });
  mb.within(multiply(multiply(translation(...at), rotationY(yaw)), rotationZ(tilt)), () => {
    const zs = lod === 0 ? steps(-1, 1, 6) : [-1, -0.7, 0.7, 1];
    form.grid(mb, material, steps(0, 2 * PI, na), zs, { tint: (_a, _t, p) => shade(color, 0.82 + 0.3 * patches([p[0] + seed, p[1], p[2]], 0.09)), ao: (_a, _t, p) => (p[1] < h * 0.2 ? 0.6 : 1) });
    for (const t of [-1, 1]) {
      // Sewn ends.
      const ring = steps(0, 2 * PI, na).slice(0, -1).map((a) => form.at(a, t));
      mb.face(material, t > 0 ? ring : ring.reverse(), { color: shade(color, 0.8) });
    }
  });
}

/**
 * Woven sack of rice, lashed on: flat sewn ends, drawn in where the ropes run, two stripes in the weave. Lies along local z,
 * `at` the middle of its underside. For close by; further away sack() does.
 * @param {number[]} size [width, height, length] @param {number[]} ties where the ropes run, -1 to 1 along it
 */
export function lashedSack(mb, at, yaw, [w, h, l], ties, { color, stripe = 0x6a7f97 }) {
  const form = new Sheet((a, t) => {
    const e = Math.min(1, (1 - Math.abs(t)) / 0.38);
    const full = Math.sqrt(Math.max(0, e * (2 - e)));
    const tied = ties.reduce((m, q) => Math.max(m, Math.exp(-(((t - q) / 0.13) ** 2))), 0);
    const lump = 1 - 0.09 * tied + 0.035 * Math.sin(2 * a + 7 * t) + 0.025 * Math.sin(3 * a - 11 * t + 1);
    const q = (v) => Math.sign(v) * Math.abs(v) ** 0.75;
    const wide = lerp(0.84, 1, full) + 0.05 * (1 - e) ** 4;
    return [q(Math.cos(a)) * (w / 2) * wide * lump, h * lerp(0.36, 0.5, full) + q(Math.sin(a)) * (h / 2) * lerp(0.1, 1, full) * lump, (t * l) / 2];
  }, { domain: [-10, 10, -1, 1] });
  const around = steps(0, 2 * PI, 14);
  const along = [-1, -0.92, -0.78, -0.62, 0, 0.62, 0.78, 0.92, 1, ...ties.flatMap((q) => [q - 0.14, q, q + 0.14])].sort((p, q) => p - q);
  mb.within(multiply(translation(...at), rotationY(yaw)), () => {
    const tint = (_a, _t, p) => shade(color, 0.8 + 0.3 * patches([p[0] + 3, p[1], p[2]], 0.07));
    form.grid(mb, 'plastic', around, along, { tint, ao: (_a, _t, p) => (p[1] < h * 0.2 ? 0.7 : 1) });
    for (const t of [-1, 1]) {
      const ring = around.slice(0, -1).map((a) => form.at(a, t));
      mb.face('plastic', t > 0 ? ring : ring.reverse(), { color: shade(color, 0.75) });
    }
    for (const k of [2, 5]) form.line(mb, 'plastic', along.slice(1, -1).map((t) => [around[k], t]), 0.014, { lift: 0.0028, color: stripe });
  });
}

/** Stackable plastic crate: thin walls between a thick rim, corners and base; open above. */
export function crate(mb, [x, y, z], [w, h, l], { color = 0x2b5fa8, fill = null, lod = 0 } = {}) {
  mb.within(translation(x, y, z), () => {
    const [a, b] = [w / 2, l / 2];
    if (lod > 0) return mb.box('plastic', -a, 0, -b, a, h, b, { color, faces: 'xXyzZ' });
    const [p, q] = [a - 0.012, b - 0.012]; // the walls lie back
    mb.box('plastic', -p, 0.01, -q, p, h * 0.9, q, { color: shade(color, 0.72), faces: 'xXzZ', ao: 0.8 });
    mb.box('plastic', -a, 0, -b, a, h * 0.2, b, { color, faces: 'xXyYzZ' });
    for (const [i, j] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) mb.box('plastic', i > 0 ? a - 0.045 : -a, h * 0.2, j > 0 ? b - 0.045 : -b, i > 0 ? a : -a + 0.045, h * 0.86, j > 0 ? b : -b + 0.045, { color, faces: 'xXzZ' });
    // Rim with its inner side, then what lies in it.
    mb.box('plastic', -a, h * 0.86, -b, a, h, b, { color, faces: 'xXzZ' });
    const outer = [[-a, b], [a, b], [a, -b], [-a, -b]];
    const inner = outer.map(([u, v]) => [u * (1 - 0.03 / w), v * (1 - 0.03 / l)]);
    for (let i = 0; i < 4; i++) {
      const [o, n, m, k] = [outer[i], outer[(i + 1) % 4], inner[(i + 1) % 4], inner[i]];
      mb.quad('plastic', [k[0], h * 0.86, k[1]], [m[0], h * 0.86, m[1]], [n[0], h * 0.86, n[1]], [o[0], h * 0.86, o[1]], { color, ao: 0.5 });
      mb.quad('plastic', [o[0], h, o[1]], [n[0], h, n[1]], [m[0], h, m[1]], [k[0], h, k[1]], { color });
      mb.quad('plastic', [k[0], h, k[1]], [m[0], h, m[1]], [m[0], h * 0.55, m[1]], [k[0], h * 0.55, k[1]], { color: shade(color, 0.6), ao: 0.6 });
    }
    mb.quad('plastic', ...inner.map(([u, v]) => [u, h * 0.55, v]), { color: shade(color, 0.5), ao: 0.4 });
    if (fill) mound(mb, [0, h * 0.56, 0], a * 0.95, b * 0.95, h * 0.62, fill.color, { grain: fill.grain ?? 1.4, segs: 8 });
  });
}

/** Aluminium milk can with lid and handles. */
export function milkCan(mb, [x, y, z], r, h, { lod = 0 } = {}) {
  const segs = lod === 0 ? 10 : 6;
  const c = { color: 0xc9cccd, smooth: true };
  mb.within(translation(x, y, z), () => {
    if (lod > 0) return mb.lathe('metal_bare', [[0, 0], [r, 0], [r, h * 0.7], [r * 0.6, h * 0.86], [r * 0.62, h], [0, h]], segs, { color: c.color });
    mb.lathe('metal_bare', [[0, 0.004], [r * 0.94, 0], [r, 0.012], [r, h * 0.62], [r * 0.93, h * 0.72], [r * 0.6, h * 0.82], [r * 0.58, h * 0.88]], segs, c);
    mb.lathe('metal_bare', [[r * 0.58, h * 0.88], [r * 0.7, h * 0.885], [r * 0.7, h * 0.94], [r * 0.3, h], [0, h]], segs, { ...c, color: 0xdadcdd });
    for (const s of [-1, 1]) mb.tube('metal_bare', [[s * r * 0.72, h * 0.76, 0], [s * r * 1.0, h * 0.82, 0], [s * r * 1.02, h * 0.72, 0], [s * r * 0.93, h * 0.68, 0]], 0.006, 4, { color: c.color });
  });
}

/** Sheet of cloth or plastic laid over something: points of a grid, seen from both sides through the cutout material. */
export function cloth(mb, P, color, tint = null, material = 'fabric') {
  return emitGrid(mb, material, P, gridNormals(P), { color, tint });
}

/** Folded cloth or a stack of paper: thin slabs, a little turned against each other. */
export function stack(mb, [x, y, z], [w, h, l], yaw, colors, seed = 3) {
  const roll = dice(seed);
  colors.forEach((color, i) => mb.within(multiply(translation(x + (roll() - 0.5) * 0.012, y + i * h, z), rotationY(yaw + (roll() - 0.5) * 0.16)), () => mb.box('plastic', -w / 2, 0, -l / 2, w / 2, h - 0.0015, l / 2, { color, faces: 'xXyzZ' })));
}

/** Rope as a hanging or lashed line. */
export const rope = (mb, points, r = 0.006, color = 0xb79c6c) => pipe(mb, 'wood', points, r, { segs: 4, color });

/**
 * Pilgrims' luggage lashed to a roof between x = -0.34 and 0.34: suitcases, a holdall, bedding in a sheet.
 * @param {number} y height of the roof @param {[number, number]} z back and front end
 */
export function luggage(mb, y, [z0, z1], lod) {
  const near = lod === 0;
  const at = (t) => lerp(z0, z1, t);
  const [red, blue, sand] = [0x74262e, 0x2f4f80, 0xb59f7c];
  if (lod === 2) {
    mb.box('plastic', -0.33, y, at(0.66), 0.31, y + 0.27, at(1), { color: red, faces: 'xXyzZ' });
    mb.box('plastic', -0.31, y, at(0.37), 0.33, y + 0.29, at(0.63), { color: blue, faces: 'xXyzZ' });
    mb.box('plastic', -0.31, y, at(0.02), 0.27, y + 0.34, at(0.32), { color: sand, faces: 'xXyzZ' });
    return;
  }
  const box = (x0, h0, za, x1, h1, zb, color) => (near ? roundedBox(mb, 'plastic', x0, y + h0, za, x1, y + h1, zb, 0.035, { color }) : mb.box('plastic', x0, y + h0, za, x1, y + h1, zb, { color, faces: 'xXyzZ' }));
  box(-0.33, 0, at(0.68), 0.31, 0.2, at(1), red);
  box(-0.26, 0.2, at(0.7), 0.27, 0.33, at(0.97), 0x3b3d42);
  sack(mb, [0.01, y, at(0.5)], PI / 2, [(z1 - z0) * 0.27, 0.27, 0.66], { color: blue, seed: 7, lod, cloth: 'plastic' });
  sack(mb, [-0.02, y, at(0.17)], PI / 2, [(z1 - z0) * 0.31, 0.3, 0.6], { color: sand, seed: 4, lod, cloth: 'plastic' });
  if (!near) return;
  // Zips, handles, lashing.
  for (const [h, za, zb, w] of [[0.1, at(0.68), at(1), 0.33], [0.265, at(0.7), at(0.97), 0.27]]) for (const s of [-1, 1]) mb.box('plastic', s > 0 ? w - 0.02 : -w - 0.0025, y + h - 0.006, za + 0.03, s > 0 ? w - 0.0175 : -w, y + h + 0.006, zb - 0.03, { color: 0xb9a988, faces: s > 0 ? 'x' : 'X' });
  mb.tube('plastic', [[-0.09, y + 0.1, at(1)], [-0.08, y + 0.13, at(1) + 0.03], [0.06, y + 0.13, at(1) + 0.03], [0.07, y + 0.1, at(1)]], 0.009, 4, { color: 0x2a2a2c });
  const over = [[0.83, [[0.337, 0.19], [0.28, 0.325], [0.26, 0.337]]], [0.5, [[0.335, 0.12], [0.26, 0.24], [0.13, 0.283]]], [0.17, [[0.32, 0.13], [0.25, 0.265], [0.12, 0.313]]]];
  for (const [t, half] of over) {
    const line = [[0.4, 0.035], ...half].map(([x, h]) => [x, y + h, at(t)]);
    mb.tube('wood', [...line.map(([x, h, z]) => [-x, h, z]), ...line.reverse()], 0.006, 4, { color: 0xc3ab7a });
  }
}

/** Loose bag with a gathered top, hung up by its handles at `at`. */
export function bag(mb, at, [w, h, d], color, { material = 'fabric' } = {}) {
  const rings = [[0, 0.72, 0.5], [0.1, 0.96, 0.95], [0.45, 1, 1], [0.8, 0.85, 0.7], [1, 0.62, 0.22]];
  const P = rings.map(([t, kx, kz]) => steps(0, 2 * PI, 8).map((a) => add(at, [Math.cos(a) * (w / 2) * kx, -0.09 - h * (1 - t), Math.sin(a) * (d / 2) * kz])));
  emitGrid(mb, material, P, gridNormals(P, { closeCols: true }), { color });
  mb.face(material, P[0].slice(0, -1), { color: shade(color, 0.7) });
  mb.face(material, P[P.length - 1].slice(0, -1).reverse(), { color: shade(color, 0.6) });
  for (const s of [-1, 1]) mb.tube('plastic', [add(at, [s * w * 0.2, -0.092, 0]), add(at, [s * w * 0.12, -0.03, 0]), at], 0.004, 3, { color });
}

/**
 * Flat shopping bag of woven plastic in stripes, hung up by its two handles at `at`; it bulges a little below.
 * @param {number[]} size [width along x, height, depth] @param {number[]} colors ground and two stripes
 */
export function shopper(mb, at, [w, h, d], colors, lod = 0) {
  if (lod > 0) return mb.box('plastic', at[0] - w / 2, at[1] - 0.09 - h, at[2] - d / 2, at[0] + w / 2, at[1] - 0.09, at[2] + d / 2, { color: blend(blend(colors[0], colors[2], 0.29), colors[1], 0.2) });
  const n = 20;
  const form = new Sheet((a, t) => {
    const q = (v, p) => Math.sign(v) * Math.abs(v) ** p;
    const deep = lerp(1, 0.28, t ** 1.6) * (1 - 0.12 * (1 - t) ** 6);
    return add(at, [(w / 2) * q(Math.cos(a), 0.42) * (1 - 0.05 * t), -0.09 - h * (1 - t) + 0.008 * Math.cos(2 * a) * t, (d / 2) * q(Math.sin(a), 0.62) * deep + 0.006 * Math.sin(3 * a + 7 * t)]);
  }, { flip: true, domain: [-10, 10, 0, 1] });
  const as = steps(0, 2 * PI, n);
  const stripe = (a, t, p) => shade(colors[Math.round((a / (2 * PI)) * n) % 5 === 0 ? 1 : t > 0.86 || (t > 0.3 && t < 0.45) ? 2 : 0], 0.8 + 0.3 * patches(p, 0.05));
  form.grid(mb, 'plastic', as, [0, 0.08, 0.32, 0.42, 0.7, 0.88, 1], { tint: stripe, back: { color: shade(colors[0], 0.6), depth: 0.004, ao: 0.4 } });
  mb.face('plastic', as.slice(0, -1).map((a) => form.at(a, 0)), { color: shade(colors[0], 0.6) });
  for (const s of [-1, 1]) mb.tube('plastic', [[-0.24 * w, -0.1, 0.13 * d * s], [-0.2 * w, -0.03, 0.05 * d * s], [0, 0, 0], [0.2 * w, -0.03, 0.05 * d * s], [0.24 * w, -0.1, 0.13 * d * s]].map((p) => add(at, p)), 0.004, 4, { color: colors[1] });
  return mb;
}
