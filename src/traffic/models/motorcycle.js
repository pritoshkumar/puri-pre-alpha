// Commuter motorcycle of the 100 to 125 cc class: long flat seat for two, small angular tank, boxy side covers, lamp in a mask,
// lying single cylinder, full chain case, leg guard, wire guard for saris on the left. No maker's marks; stripes and stickers
// without words. Four of five look like that in one of three ways; a few are the classic single (its own tank, seats and engine
// are in motorcycle_classic.js), and very few an older one with a carrier and milk cans.

import { add, multiply, normalize, rotationX, scale, translation } from '../../shared/mesh_builder.js';
import { PI, RigBuilder, Sheet, basis, beltAround, bend, both, decal, drawHull, ellipsoid, emitGrid, extrudeX, gridNormals, hull, lerp, mudguard, pipe, pressed, rounded, roundedBox, smooth, steps, turned, turnedX, turnedZ, wheel } from '../form.js';
import { SPECS } from '../specs.js';
import { lashedSack, milkCan, rope, sack, shopper } from './cargo.js';
import { INK, dusted, garland, gauge, grip, gripLine, headlamp, lens, lever, mirror, plate, rag, springStrut, strap, worn } from './kit.js';
import { lampMask, lampMaskFar, onMask } from './lamp_mask.js';
import { classicBody, classicEngine, classicFar, classicRear, nacelle } from './motorcycle_classic.js';

const { axleFront: FRONT, axleRear: REAR, wheelFront: R, steering, seats } = SPECS.motorcycle;
const { pivot, axis } = steering;
const DEG = PI / 180;
const BLACK = 0x1e1f21;
const VINYL = 0x25262a;
const ALLOY = 0x9b9d9c;

/** Point by distance up the steering axis from its pivot, `x` to the left and `d` ahead of it at right angles. */
const on = (t, x = 0, d = 0) => [x, pivot[1] + axis[1] * t - axis[2] * d, pivot[2] + axis[2] * t + axis[1] * d];
const LEGS = 0.0172; // the fork legs run through the axle, this far ahead of the steering axis
const AXLE = -0.5813; // the axle by distance along the steering axis

const tankShape = hull([[-0.085, 0.086, 0.045, 0.062, 0.757, 3.2], [0, 0.117, 0.084, 0.094, 0.765, 3.6], [0.1, 0.138, 0.114, 0.106, 0.77, 3.6], [0.21, 0.143, 0.125, 0.112, 0.774, 3.4], [0.305, 0.126, 0.108, 0.1, 0.78, 3], [0.365, 0.087, 0.07, 0.07, 0.784, 2.5], [0.393, 0.044, 0.032, 0.036, 0.784, 2.2]]);
/** Tank with hollows for the knees below a sharp shoulder; dents: [angle, z, radius, depth]. */
const tankOf = (dents = []) => {
  const sheet = new Sheet((w, z) => {
    const [x, y] = tankShape.at(w, z);
    const k = smooth((0.21 - z) / 0.15) * smooth((0.852 - y) / 0.045);
    let q = 1 - 0.23 * k;
    for (const [dw, dz, r, deep] of dents) q -= (deep / 0.13) * smooth(1 - Math.hypot((w - dw) * 0.12, z - dz) / r);
    return [x * q, y, z];
  }, { domain: tankShape.domain });
  sheet.angle = tankShape.angle;
  return sheet;
};
const tank = tankOf();
const dentedTank = tankOf([[0.45, 0.17, 0.075, 0.013], [2.7, 0.235, 0.07, 0.01]]);
const seat = hull([[-0.735, 0.085, 0.022, 0.03, 0.805, 3], [-0.7, 0.105, 0.036, 0.05, 0.8, 3.4], [-0.6, 0.128, 0.045, 0.062, 0.782, 3.8], [-0.45, 0.14, 0.05, 0.07, 0.77, 4], [-0.3, 0.142, 0.045, 0.072, 0.756, 4], [-0.12, 0.128, 0.045, 0.072, 0.745, 4], [0.0, 0.098, 0.05, 0.062, 0.752, 3.4], [0.07, 0.07, 0.05, 0.03, 0.786, 3]]);
const tail = hull([[-0.94, 0.05, 0.022, 0.03, 0.795, 2.8], [-0.86, 0.072, 0.034, 0.042, 0.782, 3], [-0.72, 0.105, 0.045, 0.05, 0.752, 3.2], [-0.55, 0.122, 0.04, 0.055, 0.725, 3.4], [-0.44, 0.118, 0.03, 0.04, 0.715, 3.4]]);
const CAST = { r: R, w: 0.078, rim: 0.232, kind: 'mag', spokes: 5, hub: 0.062, hubWidth: 0.092, rimColor: 0x2a2b2d, round: 20 };
const WIRE = { r: R, w: 0.082, rim: 0.236, kind: 'spoked', spokes: 28, hub: 0.05, hubWidth: 0.1, rimColor: 0xd0d3d5, round: 20 };
const DULL = 0x35363a; // black plastic after some years of sun
const PAINT = ['car_paint', undefined];
/**
 * lamp: see LAMPS; mask, panels: material and colour of the lamp's mask, of side covers and tail; guard: mudguard in front;
 * mirrors: on which sides there is one left; charm: what is tied to the bars; load: sack and bag
 */
const STYLES = [
  { shape: 'commuter', lamp: 'tall', wheel: CAST, guard: PAINT, panels: PAINT, tank, stripes: 'swoosh', mirrors: [1, -1], charm: 'cloth' },
  { shape: 'commuter', lamp: 'wide', wheel: WIRE, guard: ['metal_painted', 0x323337], panels: ['plastic', DULL], tank: dentedTank, stripes: 'bands', mirrors: [1], charm: 'garland', bright: true },
  { shape: 'commuter', lamp: 'tall', wheel: CAST, guard: ['plastic', DULL], panels: PAINT, tank: dentedTank, stripes: 'bands', mirrors: [1, -1], charm: 'rag', load: true },
  { shape: 'classic', lamp: 'nacelle', wheel: WIRE, guard: PAINT, panels: PAINT, mirrors: [1, -1] },
  { shape: 'milk', lamp: 'round', wheel: WIRE, guard: ['metal_bare', 0xc4c7c9], panels: PAINT, tank, stripes: 'old', mirrors: [1, -1], charm: 'cloth' },
];
export const LOOKS = STYLES.length;
/** Modelled after rows of parked motorcycles on the Grand Road, docs/references/vehicles.md [M2]. */
export const SHARES = [26, 22, 6, 5, 1];

function wheels(rig, lod, { wheel: spec }) {
  const front = lod === 0 ? rig.node('front', { parent: 'bars', pivot: [0, R, FRONT], drive: 'front' }) : lod === 1 ? rig.nodes[0].mb : rig.body;
  front.within(translation(0, R, FRONT), () => wheel(front, spec, lod));
  const rear = lod === 0 ? rig.node('rear', { pivot: [0, R, REAR], drive: 'rear' }) : rig.body;
  rear.within(translation(0, R, REAR), () => wheel(rear, { ...spec, w: 0.088, hubWidth: spec.hubWidth + 0.008 }, lod));
}

/** Round lamp in a black bowl between two brackets. */
function roundLamp(mb, lod) {
  headlamp(mb, translation(0, 0.888, 0.56), { r: 0.082, back: 0.12 }, lod);
  if (lod === 0) both(mb, () => strap(mb, 'metal_painted', [0.088, 0.9, 0.41], [0.086, 0.888, 0.545], 0.05, 0.005, { color: BLACK, up: [1, 0, 0] }));
}

const LAMPS = { tall: (mb, lod, panels) => lampMask(mb, lod, 'tall', panels), wide: (mb, lod, panels) => lampMask(mb, lod, 'wide', panels), round: roundLamp, nacelle: (mb, lod) => headlamp(mb, nacelle(mb, lod), { r: 0.088, back: 0 }, lod) };

/** Fork, lamp, instruments, bars and front mudguard: everything that turns with the front wheel. */
function frontEnd(rig, lod, style) {
  const near = lod === 0;
  const mb = rig.node('bars', { pivot, axis, drive: 'steer' });
  both(mb, () => {
    mb.tube('metal_painted', [on(AXLE - 0.03, 0.085, LEGS), on(-0.3, 0.085, LEGS)], 0.02, near ? 8 : 4, { color: BLACK, caps: near });
    mb.tube('metal_bare', [on(-0.3, 0.085, LEGS), on(0.09, 0.085, LEGS)], 0.0145, near ? 7 : 4, { color: INK.chrome });
    if (near) mb.tube('metal_painted', [on(-0.315, 0.085, LEGS), on(-0.292, 0.085, LEGS)], 0.0235, 8, { color: BLACK, caps: true });
  });
  // Mudguard with its stays.
  mudguard(mb, style.guard[0], [0, R, FRONT], 0.322, (style.shape === 'classic' ? 38 : 50) * DEG, 202 * DEG, { width: 0.112, crown: 0.018, drop: style.shape === 'classic' ? 0.03 : 0.016, segs: near ? 9 : 5, across: near ? 3 : 2, color: style.guard[1], inside: 0x3a342c, hem: near ? undefined : false });
  if (near) {
    both(mb, () => strap(mb, 'metal_painted', on(-0.33, 0.066, LEGS), on(-0.262, 0.046, LEGS), 0.05, 0.005, { color: BLACK, up: [1, 0, 0] }));
    // Axle, brake plate and arm on the right.
    turnedX(mb, 'metal_bare', [0, R, FRONT], [[0, -0.115], [0.013, -0.115], [0.013, -0.106], [0.008, -0.105], [0.008, 0.105], [0.013, 0.106], [0.013, 0.115], [0, 0.115]], 6, { color: 0xc9cbcc });
    mb.within([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], () => turnedX(mb, 'metal_painted', [0.034, R, FRONT], [...(style.wheel === WIRE ? [[0, 0]] : []), [0.05, 0], [0.05, 0.02], [0.03, 0.025], [0, 0.025]], 12, { smooth: true, color: ALLOY }));
    strap(mb, 'metal_painted', [-0.064, R - 0.05, FRONT - 0.03], [-0.066, R + 0.035, FRONT - 0.06], 0.014, 0.006, { color: BLACK, up: [1, 0, 0] });
  }
  // Clamps.
  for (const t of [-0.12, 0.09]) mb.within(basis(on(t, 0, 0.006), axis, [0, 0, 1]), () => (near ? roundedBox(mb, 'metal_painted', -0.108, -0.026, -0.014, 0.108, 0.03, 0.014, 0.011, { color: t < 0 ? BLACK : ALLOY }) : mb.box('metal_painted', -0.105, -0.026, -0.014, 0.105, 0.03, 0.014, { color: BLACK })));

  LAMPS[style.lamp](mb, lod, style.panels);

  // Indicators.
  for (const s of [-1, 1]) {
    if (near) {
      pipe(mb, 'plastic', [[s * 0.08, 0.835, 0.535], [s * 0.125, 0.822, 0.55]], 0.009, { segs: 5, color: BLACK, caps: true });
      ellipsoid(mb, 'plastic', [s * 0.142, 0.82, 0.55], [0.028, 0.026, 0.036], 8, 4, { color: BLACK });
      lens(mb, basis([s * 0.142, 0.82, 0.565], [0, 0, 1]), 0.024, 0.022, 0.024, INK.amber, 0, { rim: null });
    } else mb.box('plastic', s * 0.142 - 0.022, 0.801, 0.545, s * 0.142 + 0.022, 0.839, 0.588, { color: 0xb5681a });
  }
  if (style.shape !== 'classic' || near) plate(mb, basis([0, 0.757, 0.51], [0, -0.1, 1]), 0.24, 0.045, INK.plateWhite, lod);
  if (near) {
    strap(mb, 'metal_painted', [0, 0.757, 0.44], [0, 0.757, 0.505], 0.06, 0.004, { color: BLACK });
  }
  bars(mb, near, style);
  if (!style.load) return;
  shopper(mb, BAG_AT, BAG, BAG_COLOURS, lod); // on the clutch side
}

function bars(mb, near, style) {
  for (const hand of seats[0].hands) {
    const s = Math.sign(hand[0]);
    const line = gripLine(hand, 10);
    const middle = on(0.128, 0, 0.012);
    pipe(mb, 'metal_painted', near ? [middle, add(middle, [s * 0.075, 0, 0]), add(middle, [s * 0.12, 0.016, 0.002]), [s * 0.185, 0.999, 0.352], line(-0.055), line(0.06)] : [middle, add(middle, [s * 0.1, 0, 0]), line(-0.08), line(0.066)], 0.011, { segs: near ? 6 : 4, curve: near ? 2 : 0, color: BLACK });
    grip(mb, line(-0.062), line(0.066), 0.0158, near ? 0 : 1);
    if (style.mirrors.includes(s)) mirror(mb, near ? [[s * 0.205, 1.012, 0.352], [s * 0.222, 1.045, 0.372], [s * 0.27, 1.066, 0.392], [s * 0.315, 1.066, 0.388]] : [[s * 0.21, 1.01, 0.352], [s * 0.315, 1.066, 0.388]], [-s * 0.22, 0.1, -1], { w: 0.122, h: 0.086, r: near ? 0.005 : 0.007 }, near ? 0 : 1);
    if (!near) continue;
    // Switches, lever, cable down to the head.
    mb.within(basis(line(-0.09), [s, 0, 0]), () => roundedBox(mb, 'plastic', -0.024, -0.02, -0.02, 0.022, 0.022, 0.02, 0.009, { color: 0x232427 }));
    mb.box('plastic', s * 0.222 - 0.005, 1.016, 0.334, s * 0.222 + 0.005, 1.027, 0.344, { color: s > 0 ? INK.amber : INK.red });
    lever(mb, [[s * 0.205, 1.004, 0.366], [s * 0.245, 1.002, 0.4], [s * 0.32, 0.996, 0.392], [s * 0.374, 0.992, 0.366]], 0.0062, 0);
    mb.tube('rubber', bend([[s * 0.21, 1.004, 0.376], [s * 0.165, 1.02, 0.425], [s * 0.105, 0.985, 0.468], [s * 0.075, 0.92, 0.468]], 2), 0.0036, 3);
  }
  if (!near) return;
  // Riser clamps, ignition lock with a key and its ribbon.
  for (const x of [-0.045, 0.045]) mb.within(basis(on(0.115, x, 0.012), axis, [0, 0, 1]), () => mb.box('metal_painted', -0.013, -0.018, -0.02, 0.013, 0.018, 0.028, { color: BLACK }));
  turned(mb, 'metal_bare', on(0.103, 0, 0.034), axis, [[0.015, 0], [0.015, 0.012], [0.011, 0.014], [0, 0.013]], 9, { color: 0xb0b3b5 });
  mb.within(basis(on(0.12, 0, 0.034), axis, [0, 0, 1]), () => mb.box('metal_bare', -0.0085, -0.001, 0, 0.0085, 0.001, 0.026, { color: 0xd9dbdc }));
  // Instruments on top of the lamp cowl, turned to the rider: two round faces, warning lamps.
  const top = basis([0, 0.992, 0.442], [0, 0.72, -0.694]);
  if (style.shape === 'classic') mb.within(top, () => {
    turnedZ(mb, 'metal_painted', [0, 0.01, 0], [[0, -0.056], [0.042, -0.049], [0.05 * 1.12, -0.026]], 16, { smooth: true, color: 0x1b1c1e });
    gauge(mb, translation(0, 0.01, 0.004), 0.05, { turn: -0.35 });
  });
  else mb.within(top, () => {
    if (style.shape === 'commuter') roundedBox(mb, 'plastic', -0.102, -0.044, -0.05, 0.102, 0.05, 0.008, 0.014, { seg: 1, color: 0x222326 });
    else for (const x of [-0.05, 0.052]) turnedZ(mb, 'metal_painted', [x, 0.004, 0], [[0, -0.058], [0.034, -0.046], [0.036 * 1.12, -0.018]], 16, { smooth: true, color: 0x1b1c1e });
    for (const [x, r, turn] of [[-0.05, 0.036, -0.3], [0.052, 0.036, 0.12]]) gauge(mb, translation(x, 0.004, 0.012), r, { turn, marks: x < 0 ? 9 : 5 });
    for (const [i, c] of [INK.green, 0x2a62b8, INK.amber].entries()) mb.box('plastic', -0.004, -0.024 + i * 0.016, 0.008, 0.006, -0.015 + i * 0.016, 0.0105, { color: c, faces: 'xXyYz' });
  });
  CHARMS[style.charm]?.(mb);
}

/** What hangs on the bars. */
const CHARMS = {
  /** A red cloth from a temple, knotted round the bar. */
  cloth(mb) {
    const red = { color: 0x9c2024 };
    turnedX(mb, 'plastic', [-0.115, 0.957, 0.372], [[0.016, -0.014], [0.021, -0.004], [0.02, 0.006], [0.015, 0.014]], 7, { ...red, smooth: true });
    for (const [dx, dz, l] of [[-0.012, -0.018, 0.085], [0.014, -0.026, 0.06]]) {
      const p = [-0.115, 0.945, 0.358];
      const q = add(p, [dx, -l, dz]);
      const w = [0.013, 0.004, 0.006];
      const P = [0, 0.5, 1].map((t) => [-1, 1].map((k) => add(add(scale(p, 1 - t), scale(q, t)), [w[0] * k * (0.6 + t * 0.7), 0, w[2] * Math.sin(3 * t + k)])));
      emitGrid(mb, 'plastic', P, gridNormals(P), red);
      emitGrid(mb, 'plastic', P, gridNormals(P, { flip: true }), { color: 0x7d1a1d, flip: true, lift: 0.0015 });
    }
  },
  /** Marigolds of yesterday across the mask. */
  garland(mb) {
    const along = steps(-1, 1, 19).map((t) => onMask('wide', t * 78 * DEG, 0.972 - 0.045 * (1 - t * t), 0.011));
    garland(mb, along, 0.0125, [0xd98a1c, 0xc9741a, 0xd98a1c, 0xa8622a], { material: 'plastic' });
  },
  /** The checked duster for the seat. */
  rag: (mb) => rag(mb, [-0.15, 0.965, 0.362], { w: 0.09, front: 0.12, behind: 0.17, color: 0xb9b4a2, stripe: 0x3d5f86, rise: -0.47 }),
};

/** Tank, seat, side panels, tail. */
function bodywork(mb, lod, { shape, tank: skin, stripes: kind, panels: [cover, tone], load }) {
  if (shape === 'classic') return classicBody(mb, lod);
  const near = lod === 0;
  const old = shape === 'milk';
  const around = near ? 14 : 8;
  const zs = near ? [-0.085, -0.03, 0.03, 0.1, 0.17, 0.235, 0.29, 0.335, 0.37, 0.393] : [-0.085, 0.03, 0.2, 0.32, 0.393];
  drawHull(mb, 'car_paint', skin, around, zs, { caps: 'front', tint: worn({ high: 0.86, low: 0.66, most: old || cover !== 'car_paint' ? 0.34 : 0.16 }), ao: (_w, _z, [, y]) => lerp(0.62, 1, smooth((y - 0.68) / 0.08)) });
  const stripes = STRIPES[kind];
  (near ? stripes : stripes.slice(0, 1)).forEach(([outline, color], i) => decal(mb, 'plastic', skin, outline, around, zs, { color, lift: kind === 'old' && i ? 0.0055 : 0.003, skirt: near ? 0.0035 : 0 }));

  // Seat with welted edge, a mended place, and a strap for the pillion.
  const ts = near ? [-0.735, -0.71, -0.66, -0.56, -0.42, -0.27, -0.12, -0.03, 0.03, 0.07] : [-0.735, -0.68, -0.45, -0.12, 0.02, 0.07];
  drawHull(mb, 'plastic', seat, near ? 12 : 8, ts, { color: old ? 0x5a4131 : VINYL, ao: (_w, _z, [, y]) => lerp(0.5, 1, smooth((y - 0.68) / 0.09)) });
  if (near) {
    both(mb, () => seat.bead(mb, 'plastic', ts.slice(1, -2).map((z) => [0.62, z]), 0.05, 0.004, { closed: false, color: 0x3c3d41 }));
    for (const z of [-0.29, -0.33]) seat.bead(mb, 'plastic', steps(0.62, PI - 0.62, 5).map((w) => [w, z]), 0.012, 0.003, { closed: false, color: 0x1a1b1d });
    seat.bead(mb, 'plastic', steps(-0.2, PI + 0.2, 8).map((w) => [w, -0.27]), 0.034, 0.006, { closed: false, color: 0x1c1d20 });
    seat.trim(mb, 'plastic', [[[1.0, -0.6], [1.5, -0.62], [1.52, -0.54], [1.02, -0.53]]], steps(0, 2 * PI, 12), ts, { lift: 0.0035, color: 0x4b4236, skirt: 0.004 });
  }

  // Boxy side covers.
  const panel = rounded([[0.012, 0.698], [-0.385, 0.698], [-0.41, 0.645], [-0.29, 0.498], [-0.115, 0.465], [0.004, 0.545]], [0.02, 0.02, 0.035, 0.045, 0.04, 0.04], near ? 2 : 1);
  const bulge = new Sheet((z, y) => [0.098 + 0.034 * Math.cos(((z + 0.18) / 0.24) * 1.1) * Math.cos(((y - 0.61) / 0.17) * 1.1), y, z], { flip: true, domain: [-0.42, 0.1, 0.45, 0.72] });
  const dirt = (_z, y, p) => (cover === 'car_paint' ? worn({ high: 0.75, low: 0.45, most: 0.3 })(_z, y, p) : dusted(tone, { high: 0.72, low: 0.42, most: 0.42 })(_z, y, p));
  both(mb, () => {
    bulge.trim(mb, cover, [panel], near ? [-0.27, -0.17, -0.07] : [-0.17], near ? [0.58] : [], { tint: dirt, back: { color: 0x555555, depth: 0.004, ao: 0.4 } });
    if (!near) return;
    const mark = (ring, color) => bulge.trim(mb, 'plastic', [ring], [-0.17], [], { lift: 0.0035, color });
    if (kind === 'swoosh') {
      mark([[-0.33, 0.655], [-0.3, 0.63], [-0.03, 0.63], [-0.01, 0.655]], 0xcfccc2);
      mark([[-0.28, 0.613], [-0.266, 0.6], [-0.05, 0.6], [-0.04, 0.613]], 0xa93029);
    } else {
      mark([[-0.345, 0.648], [-0.25, 0.545], [-0.215, 0.545], [-0.31, 0.648]], 0x9aa0a6);
      mark([[-0.29, 0.648], [-0.195, 0.545], [-0.18, 0.545], [-0.275, 0.648]], 0x9aa0a6);
    }
  });
  mb.box('interior_dark', -0.078, 0.575, -0.29, 0.078, 0.7, -0.06, { faces: 'xXYzZ', ao: 0.5 });

  if (old) return;
  // Tail with its lamp.
  const tz = near ? [-0.94, -0.86, -0.79, -0.72, -0.63, -0.52, -0.44] : [-0.94, -0.8, -0.44];
  tail.grid(mb, cover, near ? steps(-0.5 * PI, 1.5 * PI, 12) : steps(-0.5 * PI, 1.5 * PI, 6), tz, { color: tone, ao: (_w, _z, [, y]) => lerp(0.55, 1, smooth((y - 0.68) / 0.06)) });
  if (near) mb.face(cover, steps(-0.5 * PI, 1.5 * PI, 12).slice(0, -1).map((w) => tail.at(w, -0.94)).reverse(), { color: tone, ao: 0.7 });
  const lamp = hull([[-0.962, 0.036, 0.014, 0.022, 0.792, 3], [-0.95, 0.052, 0.024, 0.036, 0.79, 3], [-0.93, 0.05, 0.021, 0.033, 0.788, 3], [-0.87, 0.05, 0.018, 0.03, 0.782, 3]]);
  drawHull(mb, 'plastic', lamp, near ? 12 : 6, near ? [-0.962, -0.95, -0.93, -0.87] : [-0.962, -0.88], { caps: 'back', color: INK.tail });
  if (!load) return;
  // A sack of rice lashed to the grab rail.
  const [at, color] = [[0, 0.822, -0.862], 0xc9c1ab];
  if (!near) {
    sack(mb, at, PI / 2, SACK, { seed: 9, color, lod });
    return;
  }
  lashedSack(mb, at, PI / 2, SACK, TIES.map((x) => (2 * x) / SACK[2]), { color });
  for (const x of TIES) rope(mb, [[x, 0.8, -0.752], [x, 0.93, -0.75], [x, 1.004, -0.8], [x, 1.01, -0.862], [x, 1.002, -0.93], [x, 0.93, -0.976], [x, 0.84, -0.972], [x * 0.6, 0.79, -0.93]], 0.0055, 0x7d6a4a);
}

const SACK = [0.24, 0.2, 0.54];
const TIES = [-0.13, 0.12];
const [BAG_AT, BAG] = [[0.214, 0.992, 0.374], [0.23, 0.28, 0.11]];
const BAG_COLOURS = [0x9a8f72, 0x8a3430, 0x3c5f6a];
/** Painted on the tank: outline as [z, y] and colour. */
const STRIPES = {
  swoosh: [
    [[[0.33, 0.775], [0.322, 0.806], [0.15, 0.79], [0.0, 0.757], [0.0, 0.742], [0.15, 0.757]], 0xd6d3c8],
    [[[0.335, 0.75], [0.332, 0.767], [0.15, 0.748], [0.02, 0.733], [0.035, 0.722], [0.15, 0.727]], 0xa93029],
  ],
  bands: [
    [[[0.3, 0.86], [0.255, 0.86], [0.1, 0.73], [0.15, 0.73]], 0x9aa0a6],
    [[[0.235, 0.86], [0.215, 0.86], [0.06, 0.73], [0.08, 0.73]], 0x9aa0a6],
  ],
  old: [
    [[[0.325, 0.812], [0.33, 0.752], [0.12, 0.728], [0.0, 0.738], [0.03, 0.778], [0.15, 0.802]], 0xc9c2ae],
    [[[0.3, 0.79], [0.305, 0.776], [0.12, 0.752], [0.05, 0.75], [0.07, 0.762], [0.15, 0.777]], 0x2b2d30],
  ],
};

/** Mudguard, plate and lights at the back. */
function rearEnd(mb, lod, { shape, guard: [steel, tone] }) {
  if (shape === 'classic') return classicRear(mb, lod);
  if (shape === 'milk') return milkRear(mb, lod, steel, tone);
  const near = lod === 0;
  const guard = new Sheet((u, v) => {
    const a = lerp(62, 157, u) * DEG;
    const k = 2 * v - 1;
    const r = lerp(0.345, 0.428, smooth((u - 0.25) / 0.75)) + 0.018 * (1 - k * k) - 0.05 * Math.max(0, Math.abs(k) - 0.72);
    return [k * lerp(0.082, 0.062, u), R + r * Math.sin(a), REAR + r * Math.cos(a)];
  }, { flip: true });
  guard.grid(mb, 'plastic', steps(0, 1, near ? 10 : 4), steps(0, 1, near ? 4 : 2), { color: BLACK, back: { color: 0x3a342c, depth: 0.004, ao: 0.4 } });
  const plateAt = basis([0, 0.605, -0.985], [0, 0.42, -0.9]);
  if (!near) {
    plate(mb, plateAt, 0.2, 0.1, INK.plateWhite, 1);
    return pipe(mb, 'metal_bare', [[0.12, 0.728, -0.43], [0.152, 0.79, -0.7], [0.1, 0.892, -0.815], [-0.1, 0.892, -0.815], [-0.152, 0.79, -0.7], [-0.12, 0.728, -0.43]], 0.0095, { segs: 3, color: INK.chrome });
  }
  plate(mb, plateAt, 0.2, 0.1, INK.plateWhite, 0);
  strap(mb, 'metal_painted', [0, 0.69, -0.9], [0, 0.6, -0.975], 0.05, 0.004, { color: BLACK });
  lens(mb, basis([0, 0.505, -1.016], [0, 0.3, -1]), 0.026, 0.018, 0.008, INK.tail, 0);
  for (const s of [-1, 1]) {
    pipe(mb, 'plastic', [[s * 0.05, 0.722, -0.865], [s * 0.115, 0.712, -0.872]], 0.008, { segs: 5, color: BLACK, caps: true });
    ellipsoid(mb, 'plastic', [s * 0.132, 0.71, -0.872], [0.027, 0.025, 0.034], 8, 4, { color: BLACK });
    lens(mb, basis([s * 0.132, 0.71, -0.886], [0, 0, -1]), 0.023, 0.021, 0.024, INK.amber, 0, { rim: null });
  }
  // Grab rail round the end of the seat.
  pipe(mb, 'metal_bare', [[0.12, 0.728, -0.43], [0.15, 0.748, -0.56], [0.152, 0.8, -0.71], [0.128, 0.878, -0.8], [0.07, 0.896, -0.822], [-0.07, 0.896, -0.822], [-0.128, 0.878, -0.8], [-0.152, 0.8, -0.71], [-0.15, 0.748, -0.56], [-0.12, 0.728, -0.43]], 0.0095, { segs: 6, color: INK.chrome });
}

/** Steel mudguard with a carrier, and on both sides a can of milk in a frame of flat iron. */
function milkRear(mb, lod, steel, tone) {
  const near = lod === 0;
  mudguard(mb, steel, [0, R, REAR], 0.345, 48 * DEG, 186 * DEG, { width: 0.128, crown: 0.02, drop: 0.018, segs: near ? 9 : 5, across: near ? 3 : 2, color: tone, inside: 0x3a342c, hem: near ? undefined : false });
  plate(mb, basis([0, 0.53, -0.985], [0, 0.25, -1]), 0.2, 0.1, INK.plateWhite, lod);
  const iron = { color: 0x2f5a45 };
  const flat = { ...iron, faces: 'xXyY' };
  for (const s of [-1, 1]) milkCan(mb, [s * 0.255, 0.392, -0.79], 0.122, 0.47, { lod });
  // A cloth bundle on the carrier.
  sack(mb, [0, 0.843, -0.79], PI / 2, [0.22, 0.13, 0.32], { seed: 5, color: 0x8a4a3a, lod, cloth: 'plastic' });
  if (!near) {
    mb.box('plastic', -0.035, 0.6, -0.985, 0.035, 0.67, -0.93, { color: INK.tail });
    mb.box('metal_painted', -0.38, 0.375, -0.92, 0.38, 0.39, -0.66, { ...iron, faces: 'xXyYzZ' });
    return mb.box('metal_painted', -0.13, 0.828, -0.94, 0.13, 0.844, -0.64, { ...iron, faces: 'xXyYzZ' });
  }
  lens(mb, basis([0, 0.635, -0.955], [0, 0.12, -1]), 0.038, 0.03, 0.028, INK.tail, 0, { closed: true });
  mb.box('metal_painted', -0.03, 0.605, -0.955, 0.03, 0.665, -0.88, { color: BLACK, faces: 'xXyYz' });
  strap(mb, 'metal_painted', [0, 0.6, -0.94], [0, 0.52, -0.975], 0.06, 0.004, { color: BLACK });
  for (const z of [-0.88, -0.7]) {
    strap(mb, 'metal_painted', [-0.385, 0.3885, z], [0.385, 0.3885, z], 0.022, 0.005, flat);
    for (const s of [-1, 1]) {
      strap(mb, 'metal_painted', [s * 0.128, 0.386, z], [s * 0.128, 0.835, z], 0.022, 0.005, { ...flat, up: [1, 0, 0] });
      strap(mb, 'metal_painted', [s * 0.382, 0.386, z], [s * 0.382, 0.47, z], 0.022, 0.005, { ...iron, up: [1, 0, 0] });
    }
  }
  for (const y of [0.47, 0.66]) both(mb, () => mb.tube('metal_painted', [[0.128, y, -0.655], [0.3, y, -0.655], [0.384, y, -0.72], [0.384, y, -0.86], [0.3, y, -0.925], [0.128, y, -0.925]], 0.0055, 4, iron));
  for (const x of [-0.12, -0.06, 0, 0.06, 0.12]) mb.box('metal_painted', x - 0.009, 0.832, -0.95, x + 0.009, 0.842, -0.62, { ...iron, faces: 'xXyzZ' });
  for (const z of [-0.945, -0.63]) mb.box('metal_painted', -0.135, 0.826, z - 0.008, 0.135, 0.832, z + 0.008, iron);
  both(mb, () => mb.tube('metal_painted', [[0.12, 0.83, -0.65], [0.115, 0.725, -0.5]], 0.007, 5, iron));
}

/** Frame, engine, exhaust, drive and everything the feet use. */
function machinery(mb, lod, { shape, bright = false }) {
  const near = lod === 0;
  const steel = { color: BLACK };
  const tube = (points, r, o = {}) => pipe(mb, 'metal_painted', points, r, { segs: near ? 5 : 3, ...steel, ...o });
  // Frame.
  mb.tube('metal_painted', [on(-0.1), on(0.072)], 0.028, near ? 9 : 4, { ...steel, caps: true });
  tube([[0, 0.7, 0.435], [0, 0.52, 0.352], [0, 0.34, 0.305], [0, 0.235, 0.215], [0, 0.222, 0.02], [0, 0.25, -0.14]], 0.0155, { caps: near });
  both(mb, () => {
    tube([[0.06, 0.7, 0.0], [0.1, 0.69, -0.3], [0.1, 0.7, -0.66]], 0.011, { caps: near });
    tube([[0.07, 0.33, -0.13], [0.09, 0.5, -0.27], [0.1, 0.69, -0.42]], 0.011);
  });

  if (shape === 'classic') classicEngine(mb, lod);
  else commuterEngine(mb, near);

  // Swinging arm, chain case, spring legs.
  tube([[-0.075, 0.335, -0.12], [-0.078, R, REAR - 0.03]], 0.0145, { caps: near });
  const chain = beltAround([-0.02, 0.335, 0.058], [REAR, R + 0.005, 0.098], near ? 7 : 3);
  if (near) {
    pressed(mb, 'metal_painted', chain, 0.062, 0.098, 0.012, { color: BLACK, tint: dusted(0xffffff, { high: 0.42, low: 0.2, most: 0.4 }) });
    mb.face('metal_painted', chain.map(([z, y]) => [0.062, y, z]), { color: 0x2b2927, ao: 0.6 });
  } else extrudeX(mb, 'metal_painted', chain, 0.062, 0.09, { color: BLACK });
  if (near) turnedX(mb, 'plastic', [0.0985, R + 0.005, REAR], [[0.022, -0.003], [0.02, 0.003], [0, 0.003]], 10, { color: 0x333438 });
  both(mb, () => {
    if (near) {
      springStrut(mb, [0.126, 0.36, -0.585], [0.122, 0.655, -0.455], 0.0235, 0, { turns: 5, wire: 0.0062, color: 0x1b1c1e });
      mb.tube('metal_painted', [[0.1225, 0.6, -0.479], [0.1217, 0.668, -0.45]], 0.027, 8, { color: BLACK, caps: true });
      turnedX(mb, 'metal_bare', [0.07, R + 0.028, REAR + 0.012], [[0.009, 0], [0.009, 0.072], [0.012, 0.072], [0.012, 0.08], [0, 0.08]], 6, { color: INK.steel });
    } else mb.tube('metal_painted', [[0.126, 0.34, -0.59], [0.122, 0.66, -0.455]], 0.026, 4, { color: 0x2c2d30 });
  });
  footwork(mb, near, tube, shape === 'commuter', bright);
}

/** Cases, lying cylinder with fins, head, intake, exhaust. */
function commuterEngine(mb, near) {
  const cases = { color: ALLOY };
  const outline = rounded([[-0.13, 0.27], [0.12, 0.245], [0.175, 0.31], [0.165, 0.42], [0.02, 0.45], [-0.12, 0.42]], 0.035, near ? 2 : 1);
  extrudeX(mb, 'metal_painted', outline, -0.07, 0.07, { color: 0x8f9192, ao: 0.85 });
  if (near) {
    pressed(mb, 'metal_painted', beltAround([0.095, 0.335, 0.076], [-0.06, 0.345, 0.055], 5), 0.068, 0.106, 0.016, { ...cases, ao: 0.95 });
    turnedX(mb, 'metal_bare', [0.104, 0.335, 0.095], [[0.052, 0], [0.047, 0.007], [0.018, 0.008], [0, 0.005]], 14, { smooth: true, color: 0xd7d9da });
    pressed(mb, 'metal_painted', beltAround([0.06, 0.34, 0.088], [-0.055, 0.33, 0.06], 5), -0.068, -0.112, 0.018, { ...cases, ao: 0.95 });
    mb.within([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], () => turnedX(mb, 'metal_bare', [0.11, 0.36, 0.075], [[0.03, 0], [0.027, 0.006], [0, 0.007]], 10, { smooth: true, color: 0xd7d9da }));
    const up = 0.14;
    mb.within(multiply(translation(0, 0.375, 0.165), rotationX(-up)), () => {
      for (let i = 0; i < 6; i++) mb.box('metal_painted', -0.062, -0.056, 0.006 + i * 0.0145, 0.062, 0.058, 0.0135 + i * 0.0145, { color: 0x55575a, ao: 0.85 });
      mb.box('metal_painted', -0.052, -0.047, 0, 0.052, 0.048, 0.1, { color: 0x3a3b3d, faces: 'xXyY', ao: 0.6 });
      roundedBox(mb, 'metal_painted', -0.064, -0.058, 0.093, 0.064, 0.062, 0.155, 0.016, { seg: 1, color: ALLOY });
      turnedZ(mb, 'metal_painted', [0, 0.004, 0.15], [[0.04, 0], [0.04, 0.012], [0.03, 0.016], [0, 0.016]], 12, { color: 0x9da0a1 });
      mb.tube('rubber', [[0.064, 0.01, 0.12], [0.082, 0.02, 0.122], [0.09, 0.07, 0.11], [0.05, 0.2, 0.06]], [0.008, 0.008, 0.0035, 0.0035], 5);
    });
    pipe(mb, 'metal_painted', [[0, 0.44, 0.27], [0, 0.49, 0.22], [0, 0.52, 0.12], [0, 0.55, -0.02]], 0.019, { segs: 7, curve: 2, color: 0x55575a });
    roundedBox(mb, 'plastic', -0.075, 0.495, 0.06, 0.075, 0.6, 0.3, 0.03, { seg: 1, color: BLACK, ao: 0.8 });
    turnedX(mb, 'metal_painted', [-0.03, 0.515, 0.055], [[0, -0.02], [0.024, -0.02], [0.024, 0.06], [0, 0.06]], 9, { color: ALLOY });
  } else {
    mb.box('metal_painted', -0.06, 0.33, 0.165, 0.06, 0.46, 0.31, { color: 0x77797b });
    mb.box('plastic', -0.07, 0.5, 0.07, 0.07, 0.6, 0.29, { color: BLACK, faces: 'xXyYzZ' });
    mb.box('metal_painted', -0.105, 0.28, -0.1, 0.1, 0.4, 0.15, { color: ALLOY, faces: 'xXyYzZ' });
  }

  // Exhaust on the right: pipe, silencer, bright shield.
  pipe(mb, 'metal_bare', near ? [[-0.02, 0.33, 0.29], [-0.03, 0.285, 0.305], [-0.055, 0.24, 0.27], [-0.105, 0.222, 0.16], [-0.128, 0.225, -0.02], [-0.133, 0.243, -0.2]] : [[-0.02, 0.34, 0.3], [-0.06, 0.235, 0.27], [-0.133, 0.243, -0.2]], 0.0155, { segs: near ? 7 : 4, curve: near ? 2 : 0, color: 0xa79a8b });
  mb.tube('metal_painted', near ? [[-0.133, 0.24, -0.17], [-0.136, 0.252, -0.24], [-0.145, 0.3, -0.52], [-0.15, 0.333, -0.76], [-0.151, 0.338, -0.8]] : [[-0.133, 0.24, -0.17], [-0.137, 0.258, -0.27], [-0.151, 0.338, -0.8]], near ? [0.018, 0.037, 0.042, 0.04, 0.032] : [0.02, 0.04, 0.036], near ? 10 : 5, { color: 0x2b2a29, caps: true });
  if (near) {
    mb.tube('metal_painted', [[-0.151, 0.337, -0.79], [-0.151, 0.341, -0.83]], 0.014, 7, { color: 0x3a3532, caps: true });
    const shield = new Sheet((u, v) => {
      const c = add([-0.1395, 0.27, -0.34], scale(normalize([-0.0125, 0.068, -0.48]), v * 0.34));
      return add(c, [-0.0475 * Math.cos(u), 0.0475 * Math.sin(u), 0]);
    }, { domain: [-0.9, 0.9, 0, 1] });
    shield.grid(mb, 'metal_bare', steps(-0.75, 0.75, 4), [0, 0.5, 1], { color: 0xdfe1e2, back: { material: 'metal_painted', color: 0x4a4642, depth: 0.002, ao: 0.6 } });
  }
}

function footwork(mb, near, tube, guarded, bright) {
  const [px, py, pz] = seats[0].feet[0];
  const [qx, qy, qz] = seats[1].feet[0];
  both(mb, () => {
    // Rider's pegs on a bar below the engine, pillion pegs on a stay from the frame.
    mb.tube('rubber', [[px - 0.062, py - 0.016, pz], [px + 0.045, py - 0.016, pz]], near ? [0.0125, 0.0145] : 0.013, near ? 8 : 4, { caps: true });
    mb.tube('rubber', [[qx - 0.05, qy - 0.015, qz], [qx + 0.05, qy - 0.015, qz]], 0.0125, near ? 8 : 4, { caps: true });
    if (!near) return tube([[0.1, 0.5, -0.27], [qx - 0.05, qy - 0.015, qz]], 0.01);
    tube([[0.05, 0.262, pz], [0.09, 0.29, pz], [px - 0.06, py - 0.016, pz]], 0.0105);
    tube([[0.1, 0.55, -0.3], [0.128, 0.44, -0.29], [qx - 0.05, qy - 0.015, qz]], 0.009);
    tube([[0.09, 0.34, -0.15], [0.12, 0.35, -0.22], [qx - 0.052, qy - 0.015, qz]], 0.008);
  });
  // Leg guard: two loops of bent tube with rubber sleeves.
  const bent = bright ? (points, r) => pipe(mb, 'metal_bare', points, r, { segs: near ? 5 : 3, color: 0xdcdfe1 }) : tube;
  both(mb, () => {
    bent([[0, 0.6, 0.39], [0.1, 0.6, 0.392], [0.2, 0.575, 0.38], [0.252, 0.5, 0.362], [0.252, 0.38, 0.335], [0.19, 0.3, 0.315], [0.09, 0.272, 0.28], [0, 0.27, 0.248]], 0.0105);
    if (near) mb.tube('rubber', [[0.2512, 0.478, 0.3575], [0.2512, 0.402, 0.3405]], 0.0155, 7, { caps: true, color: 0xffffff });
  });
  if (!near && !guarded) return;
  if (!near) return tube([[0.2, 0.61, -0.55], [0.21, 0.58, -0.86], [0.2, 0.38, -0.84], [0.19, 0.36, -0.55]], 0.006);

  // Gear pedal left, brake pedal right.
  tube([[0.105, 0.3, 0.01], [0.128, 0.31, 0.06], [0.128, 0.335, 0.2]], 0.006);
  mb.tube('rubber', [[0.128, 0.338, 0.205], [0.176, 0.338, 0.207]], 0.0095, 7, { caps: true });
  tube([[0.128, 0.31, 0.05], [0.13, 0.335, -0.03]], 0.0055);
  mb.tube('rubber', [[0.13, 0.338, -0.03], [0.166, 0.338, -0.03]], 0.0085, 6, { caps: true });
  tube([[-0.06, 0.262, 0.03], [-0.145, 0.272, 0.07], [-0.15, 0.305, 0.19]], 0.0065);
  mb.box('metal_painted', -0.185, 0.305, 0.185, -0.135, 0.313, 0.235, { color: INK.soot });
  // Kick lever, folded.
  tube([[-0.11, 0.335, -0.07], [-0.135, 0.36, -0.09], [-0.142, 0.485, -0.15]], 0.0085);
  mb.tube('rubber', [[-0.14, 0.488, -0.15], [-0.142, 0.478, -0.075]], 0.0105, 7, { caps: true });
  // Side stand and centre stand, both up.
  tube([[0.085, 0.232, 0.03], [0.108, 0.222, -0.05], [0.115, 0.215, -0.24], [0.14, 0.2, -0.27]], 0.0085, { caps: true });
  both(mb, () => tube([[0.07, 0.245, -0.1], [0.09, 0.2, -0.2], [0.095, 0.185, -0.33], [0.125, 0.172, -0.345]], 0.0095, { caps: true }));
  tube([[-0.092, 0.195, -0.24], [0, 0.192, -0.245], [0.092, 0.195, -0.24]], 0.007);
  if (!guarded) return;
  // Guard of bent wire that keeps a sari off the wheel, with a step for sitting sideways.
  const wire = { segs: 4, color: 0x26272a };
  tube([[0.128, 0.652, -0.47], [0.19, 0.625, -0.52], [0.208, 0.612, -0.62], [0.212, 0.59, -0.86], [0.206, 0.48, -0.925], [0.2, 0.375, -0.88], [0.196, 0.355, -0.7], [0.17, 0.352, -0.56], [0.105, 0.34, -0.5]], 0.0062, { segs: 5 });
  for (const [y, z1] of [[0.565, -0.895], [0.52, -0.915], [0.475, -0.922], [0.43, -0.91]]) mb.tube('metal_painted', [[0.2, y, -0.52], [0.21, y, -0.7], [0.209, y, z1]], 0.0032, wire.segs, { color: wire.color });
  tube([[0.19, 0.625, -0.52], [0.198, 0.5, -0.52], [0.18, 0.353, -0.565]], 0.005, { segs: 4 });
}

/** The whole at a distance. */
function far(mb, { shape, lamp, guard: [steel, tone], panels, mirrors, load }) {
  const black = { color: BLACK };
  if (shape === 'classic') classicFar(mb);
  else {
    tank.grid(mb, 'car_paint', steps(-0.35 * PI, 1.35 * PI, 5), [-0.085, 0.12, 0.3, 0.393]);
    mb.within(multiply(translation(0, 0.765, -0.34), rotationX(-0.04)), () => mb.box('plastic', -0.125, -0.06, -0.38, 0.125, 0.045, 0.4, { color: shape === 'milk' ? 0x5a4131 : VINYL }));
    extrudeX(mb, 'metal_painted', [[-0.15, 0.24], [0.2, 0.24], [0.31, 0.34], [0.3, 0.46], [0.02, 0.46], [-0.15, 0.4]], -0.085, 0.085, { color: 0x67696a });
    mb.box('plastic', -0.07, 0.5, 0.07, 0.07, 0.6, 0.29, black);
    mb.box('interior_dark', -0.07, 0.56, -0.3, 0.07, 0.7, 0, { faces: 'xXYzZ', ao: 0.5 });
    both(mb, () => {
      const panel = [[0.47, -0.12], [0.67, -0.4], [0.698, 0.01]];
      mb.face(panels[0], panel.map(([y, z]) => [0.115, y, z]), { color: panels[1] });
      mb.face(panels[0], panel.map(([y, z]) => [0.1145, y, z]).reverse(), { color: panels[1], ao: 0.5 });
    });
    mb.box('metal_painted', -0.185, 0.24, -0.8, -0.11, 0.33, -0.2, { color: 0x4b4a48, faces: 'xXyYzZ' });
  }
  if (shape === 'commuter') {
    tail.grid(mb, panels[0], steps(0, PI, 2), [-0.94, -0.5], { color: panels[1] });
    mb.quad('plastic', tail.at(0, -0.94), tail.at(0, -0.5), tail.at(PI, -0.5), tail.at(PI, -0.94), black);
    mb.box('plastic', -0.05, 0.75, -0.96, 0.05, 0.815, -0.88, { color: INK.tail, faces: 'xXyYZ' });
    mudguard(mb, 'plastic', [0, R + 0.03, REAR - 0.015], 0.4, 85 * DEG, 160 * DEG, { width: 0.12, crown: 0, drop: 0, segs: 2, across: 1, color: BLACK, inside: 0x3a342c, hem: false });
  } else if (shape === 'milk') {
    for (const s of [-1, 1]) mb.within(translation(s * 0.255, 0.38, -0.79), () => mb.lathe('metal_bare', [[0.122, 0], [0.122, 0.33], [0.075, 0.47], [0, 0.48]], 5, { color: 0xc9cccd }));
    mb.box('plastic', -0.13, 0.83, -0.94, 0.13, 0.95, -0.64, { color: 0x8a4a3a, faces: 'xXyzZ' });
    mudguard(mb, steel, [0, R, REAR], 0.355, 60 * DEG, 180 * DEG, { width: 0.12, crown: 0, drop: 0, segs: 3, across: 1, color: tone, inside: 0x3a342c, hem: false });
  }
  // Fork with lamp and bars.
  strap(mb, 'metal_painted', on(AXLE, 0, LEGS), on(0.09, 0, LEGS), 0.2, 0.035, { color: 0x5d5f62 });
  if (shape === 'commuter') {
    lampMaskFar(mb, lamp, panels);
    if (load) {
      mb.box('plastic', -0.26, 0.83, -0.97, 0.26, 1.01, -0.755, { color: 0xb9b19c });
      shopper(mb, BAG_AT, BAG, BAG_COLOURS, 2);
    }
  } else {
    turnedZ(mb, 'metal_painted', [0, lamp === 'round' ? 0.888 : 0.9, 0.56], [[0.04, lamp === 'round' ? -0.12 : -0.2], [0.09, 0]], 6, black);
    turnedZ(mb, 'metal_bare', [0, lamp === 'round' ? 0.888 : 0.9, 0.56], [[0.09, 0], [0, 0.028]], 6, { color: 0xe6ebee });
  }
  mb.box('rubber', -0.37, 0.985, 0.318, 0.37, 1.012, 0.345);
  for (const s of mirrors) mb.box('plastic', s * 0.315 - 0.06, 1.025, 0.382, s * 0.315 + 0.06, 1.108, 0.3825, { ...black, faces: 'zZ' });
  mudguard(mb, steel, [0, R, FRONT], 0.322, 50 * DEG, 190 * DEG, { width: 0.1, crown: 0, drop: 0, segs: 4, across: 1, color: tone, inside: 0x3a342c, hem: false });
  mb.box('metal_painted', 0.06, 0.232, -0.7, 0.1, 0.39, -0.02, black);
}

/** @param {0 | 1 | 2} lod @param {number} look see STYLES @returns {import('../form.js').Rig} */
export function build(lod, look = 0) {
  const rig = new RigBuilder('motorcycle', lod);
  const style = STYLES[look];
  if (lod === 2) {
    far(rig.body, style);
    wheels(rig, lod, style);
    return rig.build();
  }
  frontEnd(rig, lod, style);
  wheels(rig, lod, style);
  bodywork(rig.body, lod, style);
  rearEnd(rig.body, lod, style);
  machinery(rig.body, lod, style);
  return rig.build();
}
