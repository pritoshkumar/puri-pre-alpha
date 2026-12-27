// Things people carry. Modelled in the bind pose at the place where they are carried and skinned to one or two joints.

import { JOINT } from './skeleton.js';
import { lerp, smoothstep, vadd, vcross, vmad, vnorm, vsub } from './mathx.js';
import { lay, onTrunk, sheet } from './garments.js';
import { ball, tube } from './head.js';
import { MATERIAL, REGION, SLOT } from './skinned_mesh.js';

const TAU = Math.PI * 2;
const signOf = (side) => (side === 'l' ? 1 : -1);

/** Middle of the closed fist in the frame of the hand joint, for a side: where a handle or strap runs, along +-z. */
export const gripPoint = (body, side) => [signOf(side) * -0.026 * (body.hand / 0.168), -0.53 * body.hand, 0.004];

/** Box with rounded edges: a superellipsoid cut into rings, in a local frame. */
function softBox(mb, place, [w, h, d], o, { power = 0.32, columns = 12, bulge = 0 } = {}) {
  const rows = [];
  const steps = [-1, -0.985, -0.9, -0.45, 0.1, 0.6, 0.92, 0.99, 1];
  for (const v of steps) {
    const shrink = (1 - Math.abs(v) ** 7) ** 0.42 * (1 + bulge * (1 - v * v) * (v < 0 ? 1.15 : 0.85));
    rows.push(Array.from({ length: columns }, (_, k) => {
      const a = (TAU * (k + 0.5)) / columns;
      const s = Math.sin(a);
      const c = Math.cos(a);
      return place([(Math.sign(s) * Math.abs(s) ** power * w * shrink) / 2, (v * h) / 2, (Math.sign(c) * Math.abs(c) ** power * d * shrink) / 2]);
    }));
  }
  mb.grid(rows, { closed: true, ...o });
}

/** Degrees between the knuckles' direction and the shaft of a stick: the hand slopes forward when the stick is upright. */
export const STICK_TILT = 44;

/** Walking stick with a crook, held in the fist. `length`: palm to tip. */
export function addStick(mb, form, side, { length }) {
  const g = gripPoint(form.body, side);
  const [c, s] = [Math.cos((STICK_TILT * Math.PI) / 180), Math.sin((STICK_TILT * Math.PI) / 180)];
  const at = ([x, y, z]) => form.place(`hand_${side}`, vadd(g, [x, y * c - z * s, y * s + z * c]));
  const o = { material: MATERIAL.wood, slot: SLOT.FIXED, weights: [[JOINT[`hand_${side}`], 1]], sides: 7, capped: true };
  // The handle lies in the palm, the shaft leaves it in front.
  const handle = [[0, -0.022, -0.062], [0, -0.004, -0.058], [0, 0.002, -0.03], [0, 0.002, 0.012], [0, -0.006, 0.036], [0, -0.024, 0.047], [0, -0.06, 0.049]];
  tube(mb, handle.map(at), 0.0095, { ...o, shade: [0.95, 0.9, 0.85] });
  const shaft = [0.05, length * 0.5, length - 0.02].map((d) => at([0, -d, 0.049 - 0.03 * (d / length)]));
  tube(mb, shaft, [0.0095, 0.0085, 0.0078], { ...o, shade: [0.9, 0.86, 0.8] });
  tube(mb, [length - 0.024, length].map((d) => at([0, -d, 0.049 - 0.03 * (d / length)])), 0.0105, { ...o, material: MATERIAL.leather, shade: [0.12, 0.12, 0.12] });
}

/**
 * Broom of dry stalks as long as the stick: a bundle that is tied where the right hand holds it and opens towards the ground. It
 * leaves the fist on the side of the thumb, so many degrees from where the hand points.
 */
export const BROOM_TILT = 55;
/** Along it: share of its length, half its thickness and half its breadth in metres. */
const STALKS = [[-0.085, 0.003, 0.003], [-0.08, 0.012, 0.013], [0.1, 0.015, 0.017], [0.27, 0.0165, 0.019], [0.3, 0.0145, 0.0175], [0.345, 0.018, 0.024], [0.6, 0.02, 0.046], [0.88, 0.016, 0.068], [1, 0.007, 0.074], [0.97, 0.001, 0.001]];
export function addBroom(mb, form, lod = 0) {
  const length = 0.525 * form.body.stature;
  const g = gripPoint(form.body, 'r');
  const [c, s] = [Math.cos((BROOM_TILT * Math.PI) / 180), Math.sin((BROOM_TILT * Math.PI) / 180)];
  const at = ([x, y, z]) => form.place('hand_r', vadd(g, [x, y * c + z * s, z * c - y * s]));
  const columns = [10, 6, 4, 3][lod];
  const list = STALKS.filter((_, i) => lod === 0 || (lod === 1 ? i !== 0 && i !== 3 && i !== 6 : i === 1 || i === 4 || i === 8));
  const middle = (d) => [0, -d * length, 0];
  const [straw, tie] = [[0.66, 0.55, 0.34], [0.36, 0.1, 0.09]];
  mb.grid(list.map(([d, thick, wide]) => Array.from({ length: columns }, (_, i) => {
    const a = (TAU * (i + 0.5)) / columns;
    const [x, y, z] = middle(d);
    // Single stalks end further up than others.
    return at([x + Math.sin(a) * wide, y + (d === 1 ? 0.03 * ((i * 7) % 5) * 0.25 : 0), z + Math.cos(a) * thick]);
  })), {
    closed: true, material: MATERIAL.solid, slot: SLOT.FIXED, weights: [[JOINT.hand_r, 1]], outside: (p, r) => vsub(p, at(middle(list[Math.min(r, list.length - 1)][0]))),
    shade: (r, i) => (list[r][0] === 0.3 || (lod === 0 && list[r][0] === 0.27) ? tie : straw.map((v) => v * (lod < 2 && i % 2 ? 0.76 : 1) * (list[r][0] < 0 ? 0.7 : 1))),
  });
}

/** Woven or plastic shopping bag hanging from the fist. */
export function addCarriedBag(mb, form, side, { slot = SLOT.DRAPE, size = 1 } = {}) {
  const g = gripPoint(form.body, side);
  const k = form.k * size;
  const at = (p) => form.place(`hand_${side}`, vadd(g, p));
  const weights = [[JOINT[`hand_${side}`], 1]];
  const top = -0.15 * k;
  const h = 0.27 * k;
  const rows = [];
  const steps = [[0, 0.94, 0.25], [0.004, 0.95, 0.35], [0.2, 0.99, 0.72], [0.55, 1.02, 1], [0.86, 1, 0.95], [0.97, 0.95, 0.84], [1, 0.85, 0.6], [1, 0.02, 0.02]];
  for (const [v, w, d] of steps) {
    rows.push(Array.from({ length: 12 }, (_, i) => {
      const a = (TAU * (i + 0.5)) / 12;
      const s = Math.sin(a);
      const c = Math.cos(a);
      const crease = 0.004 * Math.sin(5 * a + v * 7);
      return at([Math.sign(s) * Math.abs(s) ** 0.6 * (0.055 * d + crease) * k, top - v * h, Math.sign(c) * Math.abs(c) ** 0.4 * 0.145 * w * k]);
    }));
  }
  mb.grid(rows, { material: MATERIAL.cloth, slot, closed: true, weights, shade: (r) => (r < 2 ? 0.8 : 1), ao: (r) => (r > 5 ? 0.7 : 1) });
  mb.inRegion(REGION.TRIFLE, () => [1, -1].forEach((s) => {
    const loop = [[s * 0.014, top - 0.01, -0.075 * k], [s * 0.009, top * 0.4, -0.05 * k], [s * 0.003, 0.003, -0.02], [s * 0.003, 0.003, 0.02], [s * 0.009, top * 0.4, 0.05 * k], [s * 0.014, top - 0.01, 0.075 * k]];
    tube(mb, loop.map(at), loop.map(() => [0.0035, 0.0035]), { material: MATERIAL.cloth, slot, weights, shade: 0.75, sides: 4 });
  }));
}

/**
 * Strap from one point of a bag over a shoulder to another one, lying on the body.
 * @param {object} o
 * @param {number[]} o.from  where it is sewn on in front (or below, for a rucksack)
 * @param {number[]} o.to    where it is sewn on behind
 * @param {[number, number][]} o.front  [trunk station, sideways distance / k] on the way up
 * @param {[number, number][]} o.behind the same on the way down
 * @param {number} o.half    half breadth
 */
function strap(mb, form, side, { from, to, front, behind, top, half, slot, over, shade = 0.85 }) {
  const s = signOf(side);
  const { k } = form;
  const path = [{ p: from, d: [0, 0, 1], pin: true }];
  const on = (list, back) => {
    for (const [t, x] of list) {
      const aside = smoothstep(0.62, 0.95, (x * k) / form.curves.w(t));
      // It turns over the shoulder by degrees.
      path.push({ p: onTrunk(form, s * Math.min(x * k, form.curves.w(t) * 0.97), t, 0, back), d: vnorm([s * aside * 2.5, smoothstep(0.8, 0.95, t), back ? -1 : 1]), t });
    }
  };
  on(front, false);
  for (const forward of [0.045, 0.008, -0.034]) path.push({ p: [s * top * k, form.y(0.93), form.curves.z(0.98) + forward * k], d: vnorm([0, 1, forward * 6]), t: 0.95 });
  on(behind, true);
  path.push({ p: to, d: [0, 0, -1], pin: true });
  const n = path.length;
  const base = path.map(({ p, d }, r) => {
    const along = vsub(path[Math.min(r + 1, n - 1)].p, path[Math.max(r - 1, 0)].p);
    const across = vnorm(vcross(along, d));
    return [-1, 0, 1].map((u) => vmad(p, across, u * half * k));
  });
  const dirs = path.map(({ d }) => [d, d, d]);
  const rows = lay(form, base, dirs, {
    ease: (p, r) => over(path[r].t ?? 0.4, path[r].d[2] < 0 ? Math.PI : 0) + 0.006 * k,
    arm: (p, r) => ((path[r].t ?? 0) > 0.8 ? 0.007 * k : null), pinned: (r) => path[r].pin === true, along: 0.95,
  });
  mb.inRegion(REGION.TRIFLE, () => sheet(mb, rows, { slot, out: (p, r) => path[r].d, thickness: 0.004, shade, weights: (p) => form.trunkWeights([p[0] * 0.55, Math.min(p[1], form.y(0.99)), p[2]]) }));
}

/** A strap over one shoulder with a cloth bag at the hip on the same side. */
export function addShoulderBag(mb, form, { side = 'l', slot = SLOT.DRAPE, over = () => 0.014, size = 1 }) {
  const s = signOf(side);
  const { k } = form;
  const [w, h, d] = [0.25 * k * size, 0.2 * k * size, 0.08 * k * size];
  const centre = [s * (form.curves.w(-0.02) + over(-0.02, Math.PI / 2) + d * 0.42), form.y(0.03), -0.012 * k];
  const pelvis = [[JOINT.pelvis, 0.8], [JOINT.spine, 0.2]];
  // Full below, drawn together at the top; it leans against the hip.
  const place = ([a, b, c]) => {
    const v = b / h + 0.5;
    return vadd(centre, [s * (a * lerp(1, 0.38, smoothstep(0.35, 1, v)) - 0.012 * k * v), b - 0.01 * k * (2 * c / w) ** 2 * smoothstep(0.6, 1, v), c * lerp(1, 0.9, v)]);
  };
  softBox(mb, place, [d, h, w], { material: MATERIAL.cloth, slot, weights: pelvis, shade: (r) => (r > 5 ? 0.9 : 1), ao: (r) => (r < 2 ? 0.7 : 1) }, { power: 0.5, bulge: 0.04 });
  const corner = (z) => place([d * 0.1, h * 0.47, z * w * 0.4]);
  const x = form.curves.w(0.3) / k;
  strap(mb, form, side, {
    from: corner(1), to: corner(-1), front: [[0.36, x], [0.52, 0.118], [0.68, 0.108], [0.82, 0.102]], behind: [[0.84, 0.1], [0.7, 0.104], [0.54, 0.114], [0.38, x]],
    top: 0.1, half: 0.014, slot, over,
  });
}

/** School or travel rucksack. */
export function addBackpack(mb, form, { slot = SLOT.DRAPE, over = () => 0.014, size = 1 }) {
  const { k } = form;
  const [w, h, d] = [0.285 * k * size, 0.4 * k * size, 0.15 * k * size];
  const rear = Math.min(...[0.45, 0.6, 0.7, 0.8].map((t) => form.trunk(form.y(t), Math.PI, over(t, Math.PI))[2]));
  const centre = [0, form.y(0.98) - h * 0.5, rear - d * 0.5 + 0.012 * k];
  const weights = [[JOINT.chest, 0.8], [JOINT.spine, 0.2]];
  // Flat against the back, rounded behind, narrower towards the top.
  const place = ([a, b, c]) => {
    const up = smoothstep(0, 0.5, b / h);
    return vadd(centre, [a * (1 - 0.12 * up), b, c > 0 ? c * 0.8 : c * (1 - 0.3 * up)]);
  };
  softBox(mb, place, [w, h, d], { material: MATERIAL.cloth, slot, weights, ao: (r) => (r < 2 ? 0.7 : 1), shade: 1 }, { power: 0.42 });
  mb.inRegion(REGION.TRIFLE, () => softBox(mb, ([a, b, c]) => vadd(centre, [a, b - h * 0.18, c - d * 0.46]), [w * 0.7, h * 0.42, 0.055 * k * size], { material: MATERIAL.cloth, slot, weights, shade: 0.86 }));
  for (const side of ['l', 'r']) {
    const s = signOf(side);
    strap(mb, form, side, {
      from: vadd(centre, [s * w * 0.42, -h * 0.36, d * 0.3]), to: vadd(centre, [s * w * 0.26, h * 0.42, d * 0.32]),
      front: [[0.42, 0.15], [0.5, 0.142], [0.6, 0.128], [0.72, 0.116], [0.83, 0.11], [0.9, 0.109]], behind: [], top: 0.109, half: 0.021, slot, over, shade: 0.8,
    });
  }
}

/** Shallow basket with goods, on a coil of cloth on the head. */
export function addHeadLoad(mb, form, head, { slot = SLOT.DRAPE, radius = 0.205, goods = [0.75, 0.68, 0.32] }) {
  const s = head.shape.scale;
  const top = head.out([0, 0.139, -0.012]);
  const weights = head.weights;
  const at = (r, y, a) => [top[0] + r * Math.sin(a), top[1] + y * s, top[2] + r * Math.cos(a)];
  const ring = (r, y, n = 18) => Array.from({ length: n }, (_, i) => at(r, y, (TAU * i) / n));
  mb.grid([ring(0.05, -0.012, 12), ring(0.078, -0.004, 12), ring(0.082, 0.012, 12), ring(0.06, 0.022, 12)], { material: MATERIAL.cloth, slot, closed: true, weights, shade: (r, k) => (k % 2 ? 1 : 0.85), ao: 0.8, outside: (p, r) => (r === 0 ? [p[0] - top[0], -1, p[2] - top[2]] : [p[0] - top[0], 0, p[2] - top[2]]) });
  const R = radius * form.k;
  const cane = { material: MATERIAL.wood, slot: SLOT.FIXED, closed: true, weights };
  mb.grid([ring(0.01, 0.0215), ring(R * 0.55, 0.022), ring(R * 0.78, 0.036), ring(R * 0.93, 0.075), ring(R, 0.1), ring(R * 0.985, 0.106), ring(R * 0.93, 0.1), ring(R * 0.88, 0.082)], {
    ...cane, shade: (r, k) => [1.45, 1.35, 1.1].map((v) => Math.min(1, v * (0.62 + 0.1 * ((r + k) % 2)))), ao: (r) => (r < 2 ? 0.55 : r > 6 ? 0.6 : 1),
    outside: (p, r) => (r < 2 ? [0, -1, 0] : r > 5 ? [top[0] - p[0], 1, top[2] - p[2]] : [p[0] - top[0], -0.2, p[2] - top[2]]),
  });
  // Heap of fruit or vegetables.
  const heap = [[0, 0.122, 0.052], ...Array.from({ length: 5 }, (_, i) => [0.095, 0.103, 0.048, (TAU * i) / 5 + 0.3]), ...Array.from({ length: 8 }, (_, i) => [0.148, 0.088, 0.042, (TAU * i) / 8])];
  heap.forEach(([r, y, size, a = 0], i) => {
    const tone = 0.86 + 0.14 * ((i * 7) % 5) / 4;
    ball(mb, at((r * R) / 0.205, y, a), size * form.k, { material: MATERIAL.solid, slot: SLOT.FIXED, weights, shade: goods.map((v) => v * tone), ao: 0.9 }, 7, 4);
  });
  return { rim: [R, top[1] + 0.07 * s, top[2]] };
}

// --- things in the right hand, drawn as figures of their own (things.js) ----------------------------------------

/**
 * A telephone lies on the fingers, its long side turned from the knuckles' direction towards the thumb by so many degrees,
 * and its middle is so far above that of the hand. limbs.js holdFlat() poses the hand for it.
 */
export const PHONE = Object.freeze({ turn: 34, above: 0.04, half: 0.0775 });
/**
 * A newspaper held open: half its width, its height, how far below its middle the hands are. The fists hold its edges as
 * they would hold an upright bar, fingers behind it, the thumb in front and tipped towards the reader by `tip` degrees.
 */
export const PAPER = Object.freeze({ half: 0.29, height: 0.4, low: 0.04, tip: 24 });

export function addPhone(mb, form, lod = 0) {
  const g = gripPoint(form.body, 'r');
  const [tc, ts] = [Math.cos((PHONE.turn * Math.PI) / 180), Math.sin((PHONE.turn * Math.PI) / 180)];
  // Across to the left, up, towards the reader.
  const at = ([a, b, q]) => form.place('hand_r', [g[0] + q, g[1] - ts * a - tc * b, g[2] - tc * a + ts * b]);
  const o = { material: MATERIAL.solid, slot: SLOT.FIXED, weights: [[JOINT.hand_r, 1]] };
  const [w, h, d, up] = [0.037, PHONE.half, 0.0045, PHONE.above];
  const face = (z, f, s) => [[[-w * f, up - h * s, z], [w * f, up - h * s, z]], [[-w * f, up + h * s, z], [w * f, up + h * s, z]]].map((row) => row.map(at));
  const out = (s) => () => vsub(at([0, 0, s]), at([0, 0, 0]));
  mb.grid(face(d, 1, 1), { ...o, shade: [0.02, 0.02, 0.024], outside: out(1) });
  if (lod < 2) mb.grid(face(d + 0.0004, 0.92, 0.94), { ...o, shade: (r) => (r ? [0.3, 0.38, 0.46] : [0.5, 0.52, 0.5]), ao: 1, outside: out(1) });
  mb.grid(face(-d, 1, 1), { ...o, shade: [0.1, 0.11, 0.13], outside: out(-1) });
  if (lod === 0) {
    const ring = (z) => [[-w, up - h, z], [w, up - h, z], [w, up + h, z], [-w, up + h, z]].map(at);
    mb.grid([ring(d), ring(-d)], { ...o, closed: true, shade: [0.16, 0.16, 0.17] });
  }
}

/** Small glass or clay cup of tea in the fist. */
export function addCup(mb, form, lod = 0) {
  const g = gripPoint(form.body, 'r');
  const n = [9, 6, 3, 3][lod];
  const ring = (r, z) => Array.from({ length: n }, (_, k) => form.place('hand_r', vadd(g, [0.004 + r * Math.sin((TAU * k) / n), r * Math.cos((TAU * k) / n), z])));
  const profile = lod === 0 ? [[0.001, -0.024], [0.022, -0.024], [0.0245, 0.015], [0.029, 0.062], [0.0268, 0.062], [0.0255, 0.05], [0.001, 0.05]] : [[0.022, -0.024], [0.029, 0.062], [0.001, 0.055]];
  const clay = [0.5, 0.25, 0.15];
  mb.grid(profile.map(([r, z]) => ring(r, z)), {
    material: MATERIAL.solid, slot: SLOT.FIXED, weights: [[JOINT.hand_r, 1]], closed: true,
    shade: (r) => (r === profile.length - 1 ? [0.42, 0.24, 0.12] : clay), ao: (r) => (r > 3 ? 0.75 : 1),
    outside: (p, r) => (lod === 0 && r > 3 ? vsub(form.place('hand_r', vadd(g, [0, 0, 0.12])), p) : vsub(p, form.place('hand_r', vadd(g, [0, 0, 0.012])))),
  });
}

/** Open newspaper, held at its right edge; the left hand takes the other edge. Columns of grey stand for print. */
export function addPaper(mb, form, lod = 0) {
  const { half, height, low, tip } = PAPER;
  const g = gripPoint(form.body, 'r');
  const [tc, ts] = [Math.cos((tip * Math.PI) / 180), Math.sin((tip * Math.PI) / 180)];
  // Across to the left, up, towards the reader. A little hollow: the fold is further from the reader than the edges.
  const at = (a, b, side) => {
    const [x, y] = [a + half - 0.03, b + low];
    const q = 0.014 + 0.0012 * side + 0.05 * (Math.abs(a) / half - 0.93) + 0.05 * Math.sin(9 * a + 0.6) * b;
    return form.place('hand_r', [g[0] + x, g[1] - ts * y + tc * q, g[2] + tc * y + ts * q]);
  };
  const across = lod === 0 ? [-1, -0.96, -0.66, -0.63, -0.36, -0.33, -0.06, 0, 0.06, 0.33, 0.36, 0.63, 0.66, 0.96, 1] : lod === 1 ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1];
  const up = lod === 0 ? [-0.5, -0.46, -0.1, -0.06, 0.24, 0.28, 0.44, 0.5] : [-0.5, 0.5];
  const cell = (r, c) => {
    const a = (across[c] + across[c + 1]) / 2;
    const b = (up[r] + up[r + 1]) / 2;
    if (Math.abs(a) > 0.96 || Math.abs(a) < 0.06 || Math.abs(b) > 0.46 || across[c + 1] - across[c] < 0.05 || up[r + 1] - up[r] < 0.05) return 0.86;
    if (b > 0.28) return a < 0 ? 0.46 : 0.68; // headline
    return (r * 5 + c * 3) % 7 === 0 ? 0.4 : 0.68; // picture or text
  };
  const o = { material: MATERIAL.solid, slot: SLOT.FIXED, weights: [[JOINT.hand_r, 1]] };
  const towards = (side) => () => vsub(at(0, 0, 60 * side), at(0, 0, 0));
  for (const side of [1, -1]) {
    if (lod > 0) {
      mb.grid(up.map((b) => across.map((a) => at(a * half, b * height, side))), { ...o, shade: [0.62, 0.6, 0.55], outside: towards(side) });
      continue;
    }
    for (let r = 0; r + 1 < up.length; r++) {
      for (let c = 0; c + 1 < across.length; c++) {
        const v = cell(side > 0 ? r : up.length - 2 - r, c);
        mb.grid([r, r + 1].map((i) => [c, c + 1].map((k) => at(across[k] * half, up[i] * height, side))), { ...o, shade: [v, v * 0.975, v * 0.9], outside: towards(side) });
      }
    }
  }
}

/** Hard suitcase with a drawn-out handle, wheels at the origin, the handle towards +z. Its grip is `height` above the ground. */
export function addTrolley(mb, weights, height, lod = 0) {
  const o = { weights, closed: true };
  const [w, h, d] = [0.185, 0.54, 0.1125]; // half as wide and as deep
  const [bottom, back] = [0.045, -0.03 - d];
  // Rounded corners: a ring at a height, drawn in by `inset`.
  const ring = (y, inset) => {
    const r = 0.034;
    const list = [];
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
      const turns = lod === 0 ? [0.08, 0.5, 0.92] : lod === 1 ? [0.1, 0.9] : [0.5];
      for (const t of sx * sz > 0 ? turns : turns.toReversed()) {
        const a = (t * Math.PI) / 2;
        list.push([sx * (w - inset - r * (1 - Math.sin(a))), bottom + y, back + sz * (d - inset - r * (1 - Math.cos(a)))]);
      }
    }
    return list;
  };
  const shell = lod === 0 ? [[0, null], [0, 0.026], [0.007, 0.008], [0.028, 0], [h - 0.028, 0], [h - 0.007, 0.008], [h, 0.026], [h, null]] : lod === 1 ? [[0, 0.02], [0.025, 0], [h - 0.025, 0], [h, 0.02], [h, null]] : [[0, 0], [h, 0], [h, null]];
  mb.grid(shell.map(([y, inset]) => (inset === null ? ring(y, 0).map(() => [0, bottom + y, back]) : ring(y, inset))), {
    ...o, material: MATERIAL.leather, slot: SLOT.DRAPE, shade: (r, k) => (lod === 0 && k % 3 === 1 ? 0.82 : 1), ao: (r) => (r < 2 ? 0.6 : 1), outside: (p) => [p[0], (p[1] - bottom - h / 2) * 0.5, p[2] - back],
  });
  const metal = { ...o, material: MATERIAL.solid, slot: SLOT.FIXED, shade: [0.4, 0.41, 0.43], sides: 4 };
  const dark = { ...metal, shade: [0.05, 0.05, 0.055] };
  if (lod < 3) for (const s of [-1, 1]) tube(mb, [[s * 0.085, bottom + h - 0.02, -0.055], [s * 0.085, height - 0.012, -0.004]], 0.006, metal);
  tube(mb, [[-0.095, height, 0], [0.095, height, 0]], [0.014, 0.014], { ...dark, capped: lod === 0 });
  if (lod === 0) for (const s of [-1, 1]) for (const z of [-0.055, -0.215]) tube(mb, [[s * 0.145 - 0.013, 0.025, z], [s * 0.145 + 0.013, 0.025, z]], 0.026, { ...dark, sides: 8, capped: true });
}
