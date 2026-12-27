// Three-seat passenger auto-rickshaw: pressed steel cowl with a raked screen, open sides, canvas hood on bows.
// Look 0 has a black body with a band in the colour of the vehicle, as in the photographs of Puri (docs/references/vehicles.md).

import { add, multiply, rotationX, rotationY, translation } from '../../shared/mesh_builder.js';
import { PI, RigBuilder, Sheet, arc, basis, both, emitGrid, extrudeX, gridNormals, gridded, lerp, offsetLoop, pipe, profile, rounded, roundedBox, smooth, steps, track, turnedX, turnedZ, wheel } from '../form.js';
import { SPECS } from '../specs.js';
import { INK, blend, blockLamp, cushion, dusted, flower, garland, gauge, grip, hanging, headlamp, lemonCharm, lens, lever, mirror, pennant, plate, scrapes, shade, springStrut, strap, worn } from './kit.js';

const { axleFront: FRONT, axleRear: REAR, wheelFront: R, steering } = SPECS.auto_rickshaw;
const TRACK = 0.572; // rear wheels, from the middle
const FLOOR = 0.345; // passengers
const PEDALS = 0.375; // driver
const BELT = 0.8; // from here up the body has the colour of the vehicle
const RIM = 0.9; // upper edge of the rear body, lower edge of the hood

/**
 * hood, seam: canvas and its seams; painted: the lower body has the colour of the vehicle too; seat: covers; box: driver's seat box;
 * lamps: one in the middle or two; marks: scrapes on the lower cowl, [u, y, u, y, width]; closed: rain curtain with a window on the right, the side of the traffic.
 */
const STYLES = [
  { hood: 0x34353a, seam: 0x232427, painted: false, seat: blend(INK.maroon, 0x000000, 0.12), box: 0x2c5f86, lamps: 1, marks: [[1.2, 0.5, 1.52, 0.53, 0.03], [0.24, 0.4, 0.38, 0.41, 0.022]], closed: false },
  { hood: 0xc2902c, seam: 0x6e4f1c, painted: true, seat: 0x2b2d33, box: 0x3b3c3f, lamps: 1, marks: [[0.16, 0.63, 0.5, 0.585, 0.036]], closed: false },
  { hood: 0x6b2c2a, seam: 0xb7ab95, painted: false, seat: 0x3a4f3d, box: 0x7a3a2c, lamps: 2, marks: [[0.2, 0.47, 0.52, 0.44, 0.03], [1.24, 0.36, 1.46, 0.37, 0.024]], closed: true },
];
export const LOOKS = STYLES.length;

// --- cowl: `u` runs round the front from the right edge (0) to the left (SPAN), `y` is the height ----------------------

const SPAN = 1.7;
const nose = profile([[0.26, 0.7], [0.4, 0.755], [0.55, 0.83], [0.7, 0.895], [0.84, 0.937], [0.95, 0.947], [1.05, 0.93], [1.3, 0.768], [1.55, 0.606], [1.62, 0.56], [1.665, 0.525]]);
const flankEdge = profile([[0.26, 0.55], [1, 0.55], [1.35, 0.515], [1.665, 0.46]]);
const cowlHalf = profile([[0.26, 0.58], [0.5, 0.6], [0.9, 0.615], [1.1, 0.61], [1.4, 0.592], [1.665, 0.57]]);
const cowl = new Sheet((u, y) => {
  const w = PI * (1 - u / SPAN);
  const [c, s] = [Math.cos(w), Math.max(0, Math.sin(w))];
  return [cowlHalf(y) * Math.sign(c) * Math.abs(c) ** 0.8, y, flankEdge(y) + (nose(y) - flankEdge(y)) * s ** 0.8];
}, { domain: [0, SPAN, 0.26, 1.665] });
const round = (list) => [...list, ...list.slice(0, list[list.length - 1] === 0.5 ? -1 : undefined).reverse().map((k) => 1 - k)].map((k) => k * SPAN);
const COWL_BAND = 0.885;
const SCREEN = [[0.128, 1.075], [0.872, 1.075], [0.885, 1.555], [0.115, 1.555]].map(([k, y]) => [k * SPAN, y]);

// --- tub: `s` runs from the left door over the back (0 in the middle) to the right door, `y` is the height -------------

const BACK = 1.325;
const CORNER = 0.09;
const FLAT = 0.565;
const TURN = FLAT + (CORNER * PI) / 2;
const along = (z) => TURN + z + BACK - CORNER;
const flank = profile([[-0.7, 0.655], [-0.1, 0.645], [0.6, 0.605]]);
const tub = new Sheet((s, y) => {
  const d = Math.abs(s);
  let x = d;
  let z = -BACK;
  if (d > TURN) {
    z = d - along(0);
    x = flank(z);
  } else if (d > FLAT) {
    const a = (d - FLAT) / CORNER;
    x = FLAT + CORNER * Math.sin(a);
    z = -BACK + CORNER * (1 - Math.cos(a));
  }
  const tuck = 0.035 * smooth((0.52 - y) / 0.27);
  return [-Math.sign(s) * x * (1 - tuck / 0.655), y, z + tuck * smooth((-1 - z) / 0.3)];
}, { domain: [-along(0.6), along(0.6), 0.2, 1] });

// --- hood: `d` runs across from right to left, `t` along the middle line from the front over the back down to the rim --

const BOWS = [0.46, -0.06, -0.62, -1.06];
const ridge = track([[0.535, 1.652], [0.48, 1.698], [0.3, 1.73], [0, 1.75], [-0.45, 1.762], [-0.85, 1.752], [-1.07, 1.716], [-1.21, 1.62], [-1.288, 1.45], [-1.322, 1.18], [-1.337, 0.885]]);
const CROWN = 0.03;
const FOLD = 0.07;
const hoodHalf = (z, y) => 0.662 - 0.03 * smooth((y - 0.9) / 0.8) - 0.045 * smooth((z + 0.25) / 0.75);
const sag = (z) => {
  for (let i = 0; i + 1 < BOWS.length; i++) {
    const q = (BOWS[i] - z) / (BOWS[i] - BOWS[i + 1]);
    if (q > 0 && q < 1) return 0.05 * q * (1 - q);
  }
  return 0;
};
/** Direction to the inside of the hood at `t`, as [z, y]. */
function inwardAt(t) {
  const [az, ay] = ridge(Math.max(0, t - 2e-3));
  const [bz, by] = ridge(Math.min(ridge.total, t + 2e-3));
  const l = Math.hypot(bz - az, by - ay);
  return [(ay - by) / l, (bz - az) / l];
}
/** Point of the hood `d` metres from the middle line. */
function hoodPoint(d, t) {
  const [z, y] = ridge(t);
  const inward = inwardAt(t);
  const half = hoodHalf(z, y);
  const flat = half - FOLD;
  const a = Math.min(Math.abs(d), flat);
  const bent = Math.min(PI / 2, Math.max(0, Math.abs(d) - flat) / FOLD);
  const x = Math.sign(d) * (a + FOLD * Math.sin(bent));
  const q = (a / flat) ** 2;
  const crown = CROWN * lerp(1, 0.1, smooth((1.3 - y) / 0.4));
  const drop = crown * q + FOLD * (1 - Math.cos(bent)) + sag(z) * (1 - 0.6 * q);
  return [x, y + inward[1] * drop, z + inward[0] * drop];
}
const foldEnd = (t) => {
  const [z, y] = ridge(t);
  return hoodHalf(z, y) - FOLD + (FOLD * PI) / 2;
};
/** `k` from -1 to 1 across the hood, whatever its width. */
const hood = new Sheet((k, t) => hoodPoint(k * foldEnd(t), t), { domain: [-1, 1, 0, ridge.total] });
/** Side curtains and the hanging edge of the roof: the plane of (z, y), left side. */
const curtain = new Sheet((z, y) => [hoodHalf(z, y), y, z], { flip: true, domain: [-1.4, 0.6, 0.8, 1.8] });

// ----------------------------------------------------------------------------------------------------------------------

function sheetMetal(mb, lod, { painted, marks }) {
  const near = lod === 0;
  const us = round(near ? [0, 0.05, 0.12, 0.2, 0.3, 0.4, 0.5] : [0, 0.1, 0.24, 0.5]);
  const paint = worn({ high: 1.2, low: 0.3, most: 0.2 });
  const soot = painted ? worn({ high: 1.1, low: 0.25, most: 0.34 }) : dusted(INK.black, { most: 0.62 });
  const lower = painted ? 'car_paint' : 'metal_painted';
  // Up close the edges carry rubbers and rolled hems of their own.
  const inside = { depth: 0.011, ao: 0.42, color: 0x9a9a9a, ...(near && { hem: false }) };

  // Cowl: upper part with the screen, lower part, both with their inner side.
  const screen = rounded(SCREEN, 0.075, near ? 3 : 1);
  const band = [[0, COWL_BAND], [SPAN, COWL_BAND], [SPAN, 1.665], [0, 1.665]];
  const rows = near ? [1.02, 1.28, 1.5, 1.6] : [1.3];
  cowl.trim(mb, 'car_paint', [band, screen.slice().reverse()], us, rows, { tint: paint, back: inside });
  cowl.trim(mb, 'glass_clear', [screen], us, rows, { lift: -0.006 });
  const low = [[0, 0.265], [SPAN, 0.265], [SPAN, COWL_BAND], [0, COWL_BAND]];
  cowl.trim(mb, lower, [low], us, near ? [0.4, 0.55, 0.72] : [0.52, 0.72], { tint: soot, back: near ? null : { ...inside, material: 'metal_painted', color: 0x3a3b3d, ao: 0.3 } });
  // The inner side of the lower cowl is only seen between the driver's feet.
  if (near) lining(mb, cowl, low, us);
  if (near) scrapes(mb, cowl, us, [0.4, 0.55, 0.72], marks, { color: painted ? 0x8f8b84 : 0x77604c });

  // Tub with the two entrances and the wheel arches; the band above the belt has the colour of the vehicle.
  const [c, r] = [along(REAR), 0.268];
  const a = Math.asin((0.275 - R) / r);
  const n = near ? 9 : 4;
  // Upper edge of the right side from the cowl back to the belt: driver's entrance, partition, passengers' entrance.
  const door = [[1.6, 0.388], [0.03, 0.388], [0.005, 0.74], [-0.095, 0.74], [-0.125, 0.357], [-0.59, 0.357], [-0.66, 0.45], [-0.66, 1.4]];
  const edge = rounded(door.map(([z, y]) => [along(z), y]), [0, 0.05, 0.03, 0.03, 0.06, 0.05, 0.05, 0], near ? 2 : 1).slice(1, -1);
  const right = [...arc(c, R, r, PI - a, a, n), [along(-0.62), 0.275], [along(0.565), 0.255], [along(0.565), 0.388], ...edge, [along(-0.66), BELT]];
  const ring = [...right.map(([s, y]) => [-s, y]).reverse(), ...right];
  const lines = [-TURN, -TURN + 0.045, -FLAT - 0.047, -FLAT, 0, FLAT, FLAT + 0.047, TURN - 0.045, TURN];
  const sides = near ? [-0.66, 0.03] : [];
  tub.trim(mb, lower, [ring], near ? [...sides.map((z) => -along(z)).reverse(), ...lines, ...sides.map(along)].sort((p, q) => p - q) : [-TURN, -FLAT, 0, FLAT, TURN], near ? [0.36, 0.5] : [0.4], { tint: soot, back: { material: 'metal_painted', depth: 0.012, ao: 0.32, color: 0x343537, ...(near && { hem: false }) } });
  const rim = along(-0.66);
  const belt = rounded([[-rim, BELT], [rim, BELT], [rim, RIM + 0.012], [-rim, RIM + 0.012]], [0, 0, 0.03, 0.03], 2);
  tub.trim(mb, 'car_paint', [belt], near ? lines : [-TURN, -FLAT, FLAT, TURN], [], { tint: paint, back: { depth: 0.012, ao: 0.4, color: 0x8d8d8d, hem: false } });
  if (!near) return;

  // Rubbers, rolled edges, trim.
  cowl.bead(mb, 'rubber', gridded(screen, us, rows), 0.036, 0.013, { lift: -0.004, whole: true });
  cowl.bead(mb, 'metal_bare', us.map((u) => [u, COWL_BAND]), 0.016, 0.006, { closed: false, color: INK.chrome });
  cowl.bead(mb, 'metal_painted', us.map((u) => [u, 0.268]), 0.024, 0.01, { closed: false, color: INK.soot });
  tub.bead(mb, 'metal_bare', [-rim, ...lines, rim].map((s) => [s, BELT]), 0.014, 0.005, { closed: false, color: 0xd9dcde });
  for (const k of [-1, 1]) {
    tub.bead(mb, 'metal_painted', arc(k * c, R, r + 0.008, k > 0 ? PI - a : a, k > 0 ? a : PI - a, 10), 0.036, 0.016, { closed: false, whole: true, color: INK.soot, ao: 0.9 });
    tub.bead(mb, 'metal_painted', [[k * along(-0.65), 0.275], [k * along(-0.1), 0.267], [k * along(0.565), 0.257]], 0.018, 0.012, { closed: false, whole: true, lift: -0.006, color: INK.soot });
    tub.bead(mb, 'rubber', [[along(0.555), 0.388], ...edge, [along(-0.66), 0.7], [along(-0.66), RIM]].map(([s, y]) => [k * s, y]), 0.02, 0.012, { closed: false, whole: true, lift: -0.006 });
  }
  tub.bead(mb, 'metal_painted', [-c + r, -TURN, -FLAT, 0, FLAT, TURN, c - r].map((s) => [s, 0.275]), 0.018, 0.012, { closed: false, whole: true, lift: -0.006, color: INK.soot });
  both(mb, () => pipe(mb, 'metal_painted', steps(0.27, 1.655, 7).map((y) => cowl.point(SPAN, y)), 0.012, { segs: 5, color: INK.black }));
}

/** Dark inner side of a sheet, `depth` behind it, on the same columns but without rows. */
function lining(mb, sheet, [[u0, v0], , [u1, v1]], us, depth = 0.014) {
  const inner = new Sheet(sheet.at, { flip: true, domain: sheet.domain });
  const vs = [v0, 0.6, v1 + 0.03];
  inner.grid(mb, 'metal_painted', us, vs, { lift: depth, color: 0x3a3b3d, ao: 0.3 });
  for (const u of [u0, u1]) {
    const P = vs.map((v) => [sheet.point(u, v), inner.point(u, v, depth)]);
    emitGrid(mb, 'metal_painted', P, gridNormals(P, { flip: u === u1 }), { color: 0x2c2d2f, ao: 0.6, flip: u === u1 });
  }
}

function wheelHouses(mb) {
  both(mb, () => {
    const face = 0.27;
    const P = steps(0.245, PI - 0.245, 7).map((w) => {
      const [y, z] = [R + face * Math.sin(w), REAR + face * Math.cos(w)];
      return [0.5, -tub.at(along(z), y)[0] - 0.006].map((x) => [x, y, z]);
    });
    emitGrid(mb, 'interior_dark', P, gridNormals(P), { ao: 0.35 });
    const half = arc(REAR, R, face, 0.245, PI - 0.245, 8).map(([z, y]) => [0.5, y, z]);
    mb.face('interior_dark', half.reverse(), { ao: 0.3 });
  });
}

function canvas(mb, lod, { hood: cloth, seam, closed }) {
  const near = lod === 0;
  const black = dusted(cloth, { high: 2.4, low: 0.4, most: cloth === STYLES[0].hood ? 0.34 : 0.22, dust: blend(cloth, 0x8f887c, 0.6) });
  const L = ridge.total;
  const m = ridge.marks;
  const backAt = (y) => {
    let t = m[6];
    while (ridge(t)[1] > y) t += 0.005;
    return t;
  };
  const pane = rounded([[-0.4, backAt(1.47)], [0.4, backAt(1.47)], [0.4, backAt(1.18)], [-0.4, backAt(1.18)]], 0.05, near ? 2 : 1);
  const ks = near ? [-0.96, -0.9, -0.84, -0.42, 0, 0.42, 0.84, 0.9, 0.96] : [-0.88, 0, 0.88];
  const ts = near ? [m[1], m[2], lerp(m[2], m[3], 0.6), m[3] + 0.06, m[4] - 0.18, m[4], m[4] + 0.17, m[5], m[6], lerp(m[6], m[7], 0.5), m[7], lerp(m[7], m[8], 0.5), m[8], m[9]] : [m[3] + 0.06, m[4] + 0.17, m[6], m[7], m[8]];
  // The front edge lies on the top of the cowl and draws back at the corners, where the cowl does.
  const front = [[0, 0], [0.42, 0.004], [0.7, 0.02], [0.84, 0.045], [1, 0.1]];
  const outline = [...front.slice(1).reverse().map(([k, t]) => [-k, t]), ...front, [1, L], [-1, L]];
  const under = near ? null : { depth: 0.014, color: 0x403f3e, ao: 0.45 }; // up close there is a lining instead
  hood.trim(mb, 'plastic', [outline, pane.slice().reverse()], ks, ts, { tint: black, back: under });
  hood.trim(mb, 'glass_clear', [pane], [], [], { lift: -0.005 });

  // Hanging edge and rear quarter in one piece; its upper edge is where the fold of the roof ends.
  const upper = (most) => [0.1, ...ts.filter((t) => t > 0.11), L].map((t) => {
    const [, y, z] = hood.at(1, t);
    const n = inwardAt(t);
    const reach = most * smooth((t - 0.12) / 0.2);
    return [z - n[0] * reach, y - n[1] * reach];
  });
  const corner = rounded([[-1.2, 0.885], [-0.655, 0.885], [-0.625, 1.585], [0.462, 1.546], [0.462, 1.7]], [0, 0, 0.14, 0, 0], near ? 4 : 2).slice(1, -1);
  const side = [...corner, ...upper(0)];
  both(mb, () => {
    curtain.trim(mb, 'plastic', [side], [-1.1, -0.64, -0.3, 0.1], near ? [1.1, 1.35] : [], { tint: black, back: under });
    // The lining reaches up behind the fold, where the two meet.
    if (near) curtain.trim(mb, 'fabric', [[...corner, ...upper(0.022)]], [-0.64], [], { lift: -0.012, color: 0x6f6d68, ao: 0.5 });
  });
  if (closed) rainCurtain(mb, near, black, seam);
  if (!near) return;

  hood.trim(mb, 'fabric', [outline, offsetLoop(pane, -0.008).reverse()], [-0.88, -0.45, 0, 0.45, 0.88], [m[2], m[3] + 0.06, m[4], m[4] + 0.17, m[6], m[7], m[8]], { lift: -0.014, color: 0x6f6d68, ao: 0.48 });

  // Hems and seams, a patch, the tubes that carry the hood.
  hood.bead(mb, 'plastic', pane, 0.05, 0.007, { color: seam, whole: true, lift: -0.005 });
  for (const t of [m[4] + 0.17, m[6]]) hood.bead(mb, 'plastic', [-1, ...ks, 1].map((k) => [k, t]), 0.022, 0.004, { closed: false, color: seam });
  hood.trim(mb, 'plastic', [rounded([[0.2, m[4] - 0.2], [0.62, m[4] - 0.17], [0.6, m[4] + 0.06], [0.22, m[4] + 0.04]], 0.02, 1)], [], [m[4] - 0.08], { lift: 0.004, skirt: 0.0045, color: blend(cloth, 0x9a958c, 0.25) });
  const rolled = () => {
    // Rolled-up rain curtain above the entrance.
    mb.tube('plastic', [[0.602, 1.6, -0.6], [0.606, 1.612, -0.36], [0.6, 1.6, -0.12]], [0.028, 0.033, 0.027], 7, { color: shade(cloth, 1.15), caps: true, ao: 0.8 });
    for (const z of [-0.5, -0.22]) turnedZ(mb, 'fabric', [0.604, 1.607, z], [[0.035, -0.008], [0.035, 0.008]], 7, { color: 0x8d8a80 });
  };
  if (closed) rolled();
  else both(mb, rolled);
  both(mb, () => {
    curtain.bead(mb, 'plastic', corner, 0.02, 0.011, { closed: false, whole: true, color: seam, lift: -0.005 });
  });
  const steel = { color: INK.black, ao: 0.7 };
  for (const [t, end] of [[m[1] + 0.05, 0.86], [m[3] + 0.06, 0.97], [m[4] + 0.17, 0.97], [m[6], 0.97]]) pipe(mb, 'metal_painted', steps(-end, end, 6).map((k) => hood.point(k, t, -0.029)), 0.0105, { segs: 3, ...steel });
  both(mb, () => {
    pipe(mb, 'metal_painted', [[0.54, 1.636, 0.43], [0.585, 1.665, 0], [0.594, 1.668, -0.62], [0.585, 1.6, -1.12], [0.585, 1.3, -1.235], [0.585, 0.9, -1.25]], 0.0105, { segs: 5, ...steel });
    pipe(mb, 'metal_painted', [[0.605, 0.89, -0.645], [0.607, 1.3, -0.63], [0.594, 1.66, -0.62]], 0.0125, { segs: 6, ...steel });
    pipe(mb, 'metal_painted', [[0.585, 0.72, -0.05], [0.592, 1.2, -0.055], [0.585, 1.66, -0.06]], 0.0125, { segs: 6, ...steel });
  });
}

/** Let-down curtain over the right entrance, in folds, with a clear window. */
function rainCurtain(mb, near, tint, seam) {
  // Three soft folds that deepen towards the free lower edge; around the stiff pane the cloth is flat.
  const fold = (z, y) => (near ? 0.0065 : 0) * (1 - Math.cos(((z + 0.658) / 0.613) * 6 * PI)) * smooth((1.14 - y) / 0.36);
  const folds = new Sheet((z, y) => [hoodHalf(z, y) - 0.0065 + 0.002 * smooth((y - 1.45) / 0.1) - fold(z, y), y, z], { flip: true, domain: [-1, 0.3, 0.7, 1.7] });
  const outline = [[-0.658, 0.79], [-0.36, 0.784], [-0.045, 0.788], [-0.045, 1.6], [-0.658, 1.61]];
  const pane = rounded([[-0.56, 1.14], [-0.15, 1.14], [-0.15, 1.43], [-0.56, 1.43]], 0.04, near ? 2 : 1);
  mb.within([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], () => {
    folds.trim(mb, 'plastic', [outline, pane.slice().reverse()], near ? steps(-0.607, -0.096, 10) : [-0.36], near ? [0.9, 1.02, 1.13] : [], { tint, back: { depth: 0.003, color: 0x6a625a, ao: 0.5 } });
    folds.trim(mb, 'glass_clear', [pane], [-0.36], [], { lift: -0.0015 });
    if (near) folds.bead(mb, 'plastic', pane, 0.03, 0.006, { color: seam, whole: true, lift: -0.003 });
  });
}

function cabin(mb, lod, { seat, box: boxColor }) {
  const near = lod === 0;
  // Floor: passengers' part, the raised part of the driver that follows the cowl, and the pan below the bench.
  mb.box('metal_painted', -0.61, 0.275, -0.62, 0.61, FLOOR - 0.012, -0.06, { color: INK.soot, faces: near ? 'xXyYZ' : 'yY', ao: 0.5 });
  const front = round([0.02, 0.16, 0.32, 0.5]).map((u) => cowl.point(u, 0.33, -0.03)).map(([x, , z]) => [x, z]);
  const plan = [[-0.585, -0.06], [0.585, -0.06], ...front.reverse()];
  if (near) {
    mb.prism('rubber', plan, 0.3, PEDALS, { caps: 'both', ao: 0.62 });
    mb.box('rubber', -0.57, FLOOR - 0.012, -0.52, 0.57, FLOOR, -0.105, { faces: 'xXyZz', ao: 0.55 });
    for (let k = -5; k <= 5; k++) mb.box('rubber', k * 0.095 - 0.012, FLOOR, -0.51, k * 0.095 + 0.012, FLOOR + 0.004, -0.115, { faces: 'xXy', ao: 0.55, color: 0xd8d2c6 });
  } else mb.cap('rubber', [plan], PEDALS, { ao: 0.6 });
  mb.box('interior_dark', -0.5, 0.3, -1.26, 0.5, 0.36, -0.6, { faces: 'Yy', ao: 0.35 });

  // Partition behind the driver, his seat, the engine cover under the bench.
  mb.box('metal_painted', -0.612, 0.34, -0.1, 0.612, 0.735, -0.055, { color: 0x2f3033, faces: 'xXyzZ', ao: 0.55 });
  const box = { color: boxColor, ao: 0.6 };
  if (near) {
    roundedBox(mb, 'metal_painted', -0.225, PEDALS, -0.05, 0.225, 0.606, 0.33, 0.03, { seg: 1, ...box });
    cushion(mb, [-0.245, 0.6, -0.055], [0.245, 0.703, 0.36], { color: seat, channels: 2, piping: 0x9c9486 }, lod);
    mb.within(multiply(translation(0, 0.99, -0.035), rotationX(-0.1)), () => cushion(mb, [-0.2, -0.15, -0.035], [0.2, 0.15, 0.03], { color: seat, channels: 2, piping: 0x9c9486 }, lod));
  } else {
    mb.box('metal_painted', -0.225, PEDALS, -0.05, 0.225, 0.61, 0.33, { ...box, faces: 'xXz' });
    mb.box('plastic', -0.245, 0.605, -0.05, 0.245, 0.7, 0.36, { color: seat, faces: 'xXyzZ' });
    mb.box('plastic', -0.2, 0.84, -0.07, 0.2, 1.14, -0.01, { color: seat, faces: 'xXyzZ' });
  }

  // Bench with back rest, and the shelf over the engine.
  const base = { color: 0x3b3c3f, ao: 0.42 };
  mb.face('metal_painted', [[-0.612, 0.33, -0.505], [0.612, 0.33, -0.505], [0.64, 0.56, -0.505], [-0.64, 0.56, -0.505]], base);
  both(mb, () => mb.face('metal_painted', [[0.612, 0.33, -0.505], [0.612, 0.33, -0.7], [0.64, 0.56, -0.7], [0.64, 0.56, -0.505]], base));
  if (near) {
    mb.box('metal_painted', -0.646, 0.54, -1.02, 0.646, 0.556, -0.502, { ...base, faces: 'yz' });
    cushion(mb, [-0.585, 0.535, -0.94], [0.585, 0.662, -0.47], { color: seat, channels: 4, piping: 0x9c9486, ao: 0.85 }, lod);
    mb.within(multiply(translation(0, 0.93, -0.985), rotationX(-0.14)), () => cushion(mb, [-0.585, -0.235, -0.04], [0.585, 0.235, 0.05], { color: seat, channels: 4, piping: 0x9c9486, ao: 0.8 }, lod));
    for (let i = 0; i < 4; i++) mb.box('interior_dark', -0.2, 0.395 + i * 0.03, -0.51, 0.2, 0.408 + i * 0.03, -0.502, { faces: 'z', ao: 0.4 });
    mb.box('metal_painted', -0.63, 0.87, -1.31, 0.63, 0.89, -1.02, { color: 0x3b3c3f, faces: 'yz', ao: 0.5 });
  } else {
    mb.box('plastic', -0.63, 0.54, -0.94, 0.63, 0.66, -0.47, { color: seat, faces: 'yz', ao: 0.8 });
    mb.box('plastic', -0.6, 0.68, -1.03, 0.6, 1.16, -0.94, { color: seat, faces: 'yzZ', ao: 0.7 });
  }
  if (!near) return;

  // Rails: across behind the driver, and two bars that close the right side towards the traffic.
  const rail = { segs: 6, color: INK.chrome };
  for (const y of [0.86, 1.03]) pipe(mb, 'metal_bare', [[-0.585, y, -0.062], [-0.3, y, -0.075], [0.3, y, -0.075], [0.585, y, -0.062]], 0.0115, rail);
  for (const x of [-0.13, 0.13]) strap(mb, 'metal_painted', [x, 0.72, -0.066], [x, 1.1, -0.082], 0.03, 0.008, { color: INK.black });
  for (const y of [0.56, 0.76]) pipe(mb, 'metal_bare', [[-0.648, y, -0.08], [-0.66, y, -0.36], [-0.656, y, -0.665]], 0.011, { ...rail, caps: true });
  // Shelf behind the cowl with a rolled lip.
  const inset = (u, y, depth) => {
    const p = cowl.point(u, y, -0.015);
    const n = cowl.normal(u, y);
    const l = Math.hypot(n[0], n[2]);
    return [p[0] - (n[0] / l) * depth, y, p[2] - (n[2] / l) * depth];
  };
  const us = round([0.03, 0.1, 0.18, 0.28, 0.39, 0.5]);
  const shelf = us.map((u) => [[1.052, 0], [1.045, 0.1], [1.03, 0.124], [0.94, 0.126], [0.925, 0]].map(([y, d]) => inset(u, y, d * smooth(Math.min(u, SPAN - u) / 0.24))));
  emitGrid(mb, 'plastic', shelf, gridNormals(shelf), { color: 0x3a3b3e, ao: 0.62 });
}

/** Head and tail lamps, plates and mirrors: all that shows of the details from further off. */
function lights(mb, lod, { lamps }) {
  const near = lod === 0;
  if (lamps === 1) headlamp(mb, multiply(cowl.place(SPAN / 2, 0.8, 0.03), rotationX(0.1)), { r: 0.072, back: 0.05 }, lod);
  else for (const k of [0.375, 0.625]) headlamp(mb, multiply(cowl.place(SPAN * k, 0.8, 0.022), rotationX(0.08)), { r: 0.058, back: 0.045 }, lod);
  plate(mb, tub.place(0, 0.45, 0.012), 0.3, 0.115, INK.plateYellow, lod);
  plate(mb, cowl.place(SPAN / 2, 0.66, 0.02), 0.26, 0.075, INK.plateYellow, lod);
  for (const s of [-1, 1]) blockLamp(mb, tub.place(s * 0.5, 0.7, 0.006), 0.075, 0.12, 0.026, INK.tail, { base: near ? INK.black : null });
  both(mb, () => mirror(mb, [cowl.point(SPAN * 0.985, 1.36), [0.625, 1.39, 0.585], [0.655, 1.36, 0.6]], [-0.25, 0.02, -1], { w: 0.1, h: 0.135 }, lod));
}

function details(mb) {
  // Indicators and reflectors.
  for (const k of [0.23, 0.77]) blockLamp(mb, cowl.place(SPAN * k, 0.8, 0.006), 0.075, 0.042, 0.022, INK.amber, { closed: true });
  for (const k of [0.07, 0.93]) blockLamp(mb, cowl.place(SPAN * k, 0.965, 0.006), 0.085, 0.034, 0.016, INK.amber);
  for (const s of [-1, 1]) {
    blockLamp(mb, tub.place(s * 0.5, 0.605, 0.006), 0.075, 0.05, 0.022, INK.amber);
    lens(mb, tub.place(s * 0.3, 0.41), 0.022, 0.022, 0.01, INK.tail, 0);
  }
  // Engine lid: pressed frame, louvres, catch; bumper bar, silencer, mud flaps.
  tub.bead(mb, 'metal_painted', rounded([[-0.4, 0.54], [0.4, 0.54], [0.4, 0.77], [-0.4, 0.77]], 0.04, 1), 0.02, 0.008, { color: INK.black });
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) mb.box('interior_dark', s * 0.21 - 0.12, 0.585 + i * 0.04, -BACK - 0.004, s * 0.21 + 0.12, 0.6 + i * 0.04, -BACK + 0.004, { faces: 'Zy', color: 0xb0a898 });
  pipe(mb, 'metal_painted', [[-0.6, 0.345, -1.28], [-0.5, 0.345, -1.342], [0.5, 0.345, -1.342], [0.6, 0.345, -1.28]], 0.016, { segs: 6, curve: 2, color: INK.soot, caps: true });
  pipe(mb, 'metal_bare', [[0.3, 0.24, -0.9], [0.32, 0.24, -1.15], [0.34, 0.225, -1.32]], 0.019, { segs: 7, color: 0x8f7d6b, caps: true, ao: 0.7 });
  both(mb, () => {
    mb.box('rubber', 0.5, 0.09, -1.222, 0.645, 0.29, -1.214, { ao: 0.7, color: 0xe8e0d2 });
  });
  // Wiper, parked.
  cowl.bead(mb, 'rubber', [[0.62, 1.115], [0.76, 1.14], [0.92, 1.165], [1.05, 1.18]].map(([u, y]) => [u + 0.02, y]), 0.016, 0.012, { closed: false, whole: true, lift: 0.016 });
  pipe(mb, 'metal_painted', [cowl.point(0.86, 1.045, 0.004), cowl.point(0.86, 1.07, 0.024), cowl.point(0.87, 1.155, 0.018)], 0.0045, { segs: 4, color: INK.black });
  // Reflecting tape along the sills and across the back.
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) tub.trim(mb, 'plastic', [[[s * along(-0.56 + i * 0.17), 0.295], [s * along(-0.56 + (i + 1) * 0.17), 0.295], [s * along(-0.56 + (i + 1) * 0.17), 0.332], [s * along(-0.56 + i * 0.17), 0.332]].sort((p, q) => p[1] - q[1] || (p[1] < 0.3 ? p[0] - q[0] : q[0] - p[0]))], [], [], { lift: 0.0035, color: i % 2 ? 0xe3e1da : 0xb32420 });
}

function belongings(mb) {
  // Meter on the left of the cowl, without figures; flags, flowers and a blank card where the papers hang.
  mb.within(multiply(translation(0.43, 1.105, 0.655), rotationY(-2.75)), () => {
    roundedBox(mb, 'plastic', -0.07, -0.07, -0.05, 0.07, 0.09, 0.05, 0.012, { color: 0x262729 });
    mb.box('glass', -0.05, 0.015, 0.05, 0.05, 0.06, 0.053, { faces: 'z' });
    mb.box('plastic', -0.012, 0.09, -0.012, 0.012, 0.13, 0.012, { color: INK.red, faces: 'xXyzZ' });
  });
  pipe(mb, 'metal_painted', [[0.43, 1.04, 0.66], [0.47, 0.98, 0.66]], 0.01, { segs: 5, color: INK.black });
  pennant(mb, [0.12, 1.045, 0.845], 0.13, 0.12, INK.saffron, [0.9, 0, -0.5]);
  pennant(mb, [-0.16, 1.045, 0.84], 0.11, 0.1, INK.red, [-0.8, 0, -0.5]);
  garland(mb, hanging(cowl.point(SPAN * 0.16, 1.548, -0.035), cowl.point(SPAN * 0.84, 1.548, -0.035), 0.045, 19), 0.0165, [INK.marigold, INK.marigold, INK.yellow]);
  lemonCharm(mb, cowl.point(SPAN / 2 + 0.28, 0.69, 0.012), 0.9);
  mb.box('plastic', 0.24, 0.5, -0.104, 0.42, 0.63, -0.1, { color: 0xd8d2c0, faces: 'xXyYZ', ao: 0.7 });
  for (const [x, y, r, n, col] of [[-0.3, 0.57, 0.05, 6, INK.red], [-0.44, 0.5, 0.035, 5, INK.teal]]) flower(mb, basis([x, y, -0.1035], [0, 0, -1]), r, n, col, INK.yellow);
  for (const k of [0.3, 0.7]) flower(mb, cowl.place(SPAN * k, 0.955, 0.0035), 0.034, 6, k < 0.5 ? INK.red : INK.green, INK.white);
  flower(mb, basis([0.42, 0.85, -BACK - 0.0035], [0, 0, -1]), 0.03, 7, INK.red);
  flower(mb, basis([-0.42, 0.85, -BACK - 0.0035], [0, 0, -1]), 0.03, 7, INK.red);
  // A folded cloth on the shelf.
  roundedBox(mb, 'fabric', -0.42, 0.89, -1.24, -0.18, 0.93, -1.08, 0.018, { color: 0x8a4a3a, ao: 0.6 });
}

/** Bars, column, suspension arm and mudguard; everything that turns with the front wheel. */
function steeringGear(rig, lod, { painted }) {
  const near = lod === 0;
  const { pivot, axis } = steering;
  const on = (y, ahead = 0) => {
    const k = (y - pivot[1]) / axis[1];
    return [0, y, pivot[2] + axis[2] * k + ahead];
  };
  const mb = rig.node('bars', { pivot, axis, drive: 'steer' });
  const soot = painted ? worn({ high: 0.6, low: 0.2, most: 0.4 }) : dusted(INK.black, { most: 0.6, high: 0.7, low: 0.2 });
  const seg = near ? 7 : 4;
  mb.tube('metal_painted', [on(0.45), on(near ? 0.95 : 0.98)], 0.026, seg, { color: INK.black, ao: 0.7 });

  // Mudguard with skirts; it keeps off the wheel for the travel of the spring.
  const guard = new Sheet((q, k) => {
    const w = lerp(0.16, 2.86, q);
    const p = (k - 0.5) * PI * 0.999;
    const [s, c] = [Math.sin(p), Math.max(0, Math.cos(p))];
    const skirt = lerp(0.045, 0.1, Math.sin(PI * q) ** 0.7);
    const rr = 0.268 - skirt + skirt * c ** 0.6;
    return [Math.sign(s) * Math.abs(s) ** 0.75 * (0.102 - 0.014 * Math.abs(2 * q - 1) ** 3), 0.262 + rr * Math.sin(w), FRONT - 0.018 + rr * Math.cos(w)];
  }, { flip: true });
  guard.grid(mb, painted ? 'car_paint' : 'metal_painted', steps(0, 1, near ? 9 : 5), near ? [0, 0.12, 0.36, 0.64, 0.88, 1] : [0, 0.25, 0.75, 1], { tint: soot, back: { material: 'metal_painted', color: 0x3a342c, ao: 0.4, depth: 0.004, hem: near ? undefined : false } });

  // Suspension: arm and spring on the left of the wheel.
  if (near) {
    pipe(mb, 'metal_painted', [on(0.47), [0.05, 0.468, 1.0], [0.08, 0.43, 0.985], [0.08, 0.27, 0.955]], 0.019, { segs: 6, curve: 2, color: INK.soot, ao: 0.6, caps: true });
    strap(mb, 'metal_painted', [0.08, 0.262, 0.94], [0.08, R, FRONT + 0.02], 0.042, 0.016, { color: INK.soot, up: [1, 0, 0] });
    springStrut(mb, [0.083, 0.24, FRONT - 0.035], [0.083, 0.44, 1.0], 0.02, 0, { turns: 6, color: 0x2a2a2c });
    turnedX(mb, 'metal_bare', [0.04, R, FRONT], [[0.012, 0], [0.012, 0.056], [0.009, 0.062], [0, 0.062]], 7, { color: INK.steel });
    // Bright hoop before the mudguard.
    pipe(mb, 'metal_bare', [[0.1, 0.4, 1.17], [0.095, 0.4, 1.3], [0, 0.4, 1.333], [-0.095, 0.4, 1.3], [-0.1, 0.4, 1.17]], 0.009, { segs: 6, curve: 2, color: INK.chrome, caps: true });
    pipe(mb, 'metal_bare', [[0, 0.4, 1.33], [0, 0.31, 1.322]], 0.007, { segs: 5, color: INK.chrome });
  } else mb.tube('metal_bare', [[0.1, 0.4, 1.17], [0.08, 0.4, 1.32], [-0.08, 0.4, 1.32], [-0.1, 0.4, 1.17]], 0.01, 3, { color: INK.chrome });

  // Bars. The grips run through the driver's palms.
  const hands = SPECS.auto_rickshaw.seats[0].hands;
  const boss = on(0.985);
  if (near) turnedAlong(mb, boss, axis);
  for (const [k, [hx, hy, hz]] of hands.entries()) {
    const s = k === 0 ? 1 : -1;
    const out = [s * 0.9954, -0.04, -0.087];
    const at = (d) => add([hx, hy, hz], out.map((v) => v * d));
    pipe(mb, 'metal_painted', near ? [boss, [s * 0.085, 0.998, boss[2] - 0.008], [s * 0.15, 0.997, 0.71], [s * 0.185, 0.995, 0.63], at(-0.06)] : [boss, [s * 0.15, 0.997, 0.71], at(-0.07), at(0.07)], 0.0125, { segs: near ? 6 : 4, curve: near ? 2 : 0, color: INK.black });
    grip(mb, at(-0.065), at(0.078), 0.0165, lod);
    if (!near) continue;
    // Clamp with switches, lever, cable.
    roundedBox(mb, 'plastic', s * 0.175 - 0.022, 0.972, 0.6, s * 0.175 + 0.022, 1.022, 0.655, 0.008, { color: 0x202123 });
    lever(mb, [[s * 0.19, 0.99, 0.655], [s * 0.225, 0.985, 0.672], [s * 0.3, 0.978, 0.665], [s * 0.35, 0.974, 0.652]], 0.0065, 0);
    mb.tube('rubber', [[s * 0.19, 0.992, 0.66], [s * 0.14, 1.0, 0.76], [s * 0.07, 0.95, 0.855], [s * 0.04, 0.84, 0.845]], 0.0035, 4);
  }
  if (near) gauge(mb, basis(add(boss, [0, 0.052, -0.022]), [0, 0.8, -0.6], [0, 0.6, 0.8]), 0.036, { marks: 9 });
}

/** Cover over the head of the column. */
function turnedAlong(mb, at, axis) {
  const m = basis(at, axis, [0, 0, 1]);
  mb.within(m, () => turnedZ(mb, 'plastic', [0, 0, 0], [[0.03, -0.16], [0.036, -0.06], [0.056, -0.035], [0.058, 0.012], [0.044, 0.034], [0, 0.036]], 12, { smooth: true, color: 0x26272a }));
}

function frontWheel(rig, lod) {
  const spec = { r: R, w: 0.1, rim: 0.108, kind: 'steel', rimColor: 0xb9b3a6, round: 16 };
  const mb = lod === 0 ? rig.node('front', { parent: 'bars', pivot: [0, R, FRONT], drive: 'front' }) : rig.nodes[0].mb;
  mb.within(translation(0, R, FRONT), () => wheel(mb, spec, lod));
}

function rearWheels(rig, lod) {
  const spec = { r: R, w: 0.105, rim: 0.108, kind: 'steel', rimColor: 0xb9b3a6, oneSided: true, round: 16 };
  const mb = lod === 0 ? rig.node('rear', { pivot: [0, R, REAR], drive: 'rear' }) : rig.body;
  both(mb, () => mb.within(translation(TRACK, R, REAR), () => wheel(mb, spec, lod)));
}

/** The whole at a distance: folded sheets in the same outline and colours, opaque materials only. */
function far(mb, { painted, hood: canvasColor, seat: cover, lamps, closed }) {
  const soot = 0x2d2a27;
  const cloth = blend(canvasColor, 0x8f887c, 0.06);
  const [lower, dirt] = painted ? ['car_paint', 0xd8d8d8] : ['metal_painted', soot];
  const us = [0, 0.128, 0.34, 0.66, 0.872, 1].map((k) => k * SPAN);
  cowl.grid(mb, lower, us, [0.27, COWL_BAND], { color: dirt });
  cowl.grid(mb, 'car_paint', us, [COWL_BAND, 1.075]);
  cowl.grid(mb, 'car_paint', us, [1.555, 1.665]);
  cowl.grid(mb, 'glass', us.slice(1, -1), [1.075, 1.555], { color: 0xb0b8bc });
  for (const u of [us.slice(0, 2), us.slice(-2)]) cowl.grid(mb, 'car_paint', u, [1.075, 1.555]);
  const inner = new Sheet(cowl.at, { flip: true, domain: cowl.domain });
  inner.grid(mb, 'interior_dark', us, [COWL_BAND, 1.075], { lift: 0.0005, ao: 0.4 });
  inner.grid(mb, 'interior_dark', us, [0.27, COWL_BAND], { lift: 0.0005, ao: 0.4 });
  inner.grid(mb, 'glass', us.slice(1, -1), [1.075, 1.555], { lift: 0.0005, color: 0xb0b8bc });
  for (const u of [us.slice(0, 2), us.slice(-2)]) inner.grid(mb, 'interior_dark', u, [1.075, 1.555], { lift: 0.0005, ao: 0.5 });
  inner.grid(mb, 'interior_dark', us, [1.555, 1.665], { lift: 0.0005, ao: 0.5 });
  // Tub, band, hood.
  const rim = along(-0.66);
  const lines = [-TURN, -FLAT, FLAT, TURN];
  tub.trim(mb, lower, [[[-rim, 0.28], [rim, 0.28], [rim, BELT], [-rim, BELT]]], lines, [], { color: dirt });
  tub.trim(mb, 'car_paint', [[[-rim, BELT], [rim, BELT], [rim, 0.885], [-rim, 0.885]]], lines, []);
  const ts = [0, 3, 5, 7, 10].map((i) => ridge.marks[i]);
  hood.grid(mb, 'plastic', [-1, -0.85, 0, 0.85, 1], ts, { color: cloth });
  const top = ts.map((t) => hood.at(1, t)).map(([, y, z]) => [z, y]);
  const dark = { ao: 0.4 };
  both(mb, () => {
    curtain.trim(mb, 'plastic', [[[-0.655, 0.885], [-0.64, 1.56], [0.48, 1.55], ...top]], [], [], { color: cloth });
    const sill = [[-0.68, 0.275], [-0.68, 0.36], [-0.11, 0.36], [-0.09, 0.74], [0, 0.74], [0.03, 0.385], [0.56, 0.385], [0.56, 0.265]];
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 5], [2, 3, 4], [2, 4, 5], [0, 5, 7], [5, 6, 7]]) mb.tri(lower, ...[i, j, k].map((q) => [0.62, sill[q][1], sill[q][0]]), { color: dirt });
    mb.box('metal_painted', 0.575, 0.74, -0.07, 0.6, 1.66, -0.045, { color: soot, faces: 'xXzZ' });
    mb.quad('interior_dark', [0.612, 0.28, -1.02], [0.612, 0.28, -0.684], [0.63, 0.885, -0.684], [0.63, 0.885, -1.02], dark);
    mb.quad('interior_dark', [0.619, 0.36, -0.11], [0.619, 0.38, 0.03], [0.619, 0.74, 0], [0.619, 0.74, -0.09], dark);
    const [y0, y1, z] = [0.9, 1.56, -0.655];
    mb.quad('interior_dark', [0.62, y0, -1.2], [hoodHalf(z, y0) - 0.001, y0, z], [hoodHalf(z, y1) - 0.001, y1, z + 0.012], [0.6, y1, -1.1], dark);
    mb.within(translation(TRACK, R, REAR), () => wheel(mb, { r: R, w: 0.105, rim: 0.108, kind: 'steel', oneSided: true, far: 7 }, 2));
    mb.box('plastic', 0.605, 1.295, 0.6, 0.703, 1.425, 0.6005, { color: INK.black, faces: 'zZ' });
  });
  const seat = shade(cover, 0.95);
  if (closed) for (const [x, ao] of [[-0.628, 1], [-0.624, 0.5]]) mb.quad('plastic', ...(ao === 1 ? [[x, 0.786, -0.67], [x, 0.786, -0.045], [x, 1.6, -0.045], [x, 1.6, -0.67]] : [[x, 0.786, -0.67], [x, 0.786, -0.045], [x, 1.6, -0.045], [x, 1.6, -0.67]].reverse()), { color: cloth, ao });
  mb.face('interior_dark', [[-0.55, 1.6, 0.42], [-0.6, 1.6, 0], [-0.6, 1.6, -1], [0.6, 1.6, -1], [0.6, 1.6, 0], [0.55, 1.6, 0.42]], dark);
  mb.face('rubber', [[-0.61, 0.36, 0.7], [0.61, 0.36, 0.7], [0.61, 0.36, -0.5], [-0.61, 0.36, -0.5]], { ao: 0.6 });
  mb.quad('interior_dark', [0.6, 0.285, -1.26], [0.6, 0.285, 0.6], [-0.6, 0.285, 0.6], [-0.6, 0.285, -1.26], { ao: 0.35 });
  mb.box('plastic', -0.6, 0.36, -0.97, 0.6, 0.66, -0.47, { color: seat, faces: 'xXyz', ao: 0.7 });
  mb.box('plastic', -0.62, 0.66, -1, 0.62, 1.62, -0.95, { color: shade(seat, 0.6), faces: 'z', ao: 0.5 });
  mb.box('metal_painted', -0.61, 0.36, -0.1, 0.61, 0.74, -0.05, { color: soot, faces: 'yzZ', ao: 0.6 });
  mb.box('plastic', -0.24, 0.4, -0.05, 0.24, 0.7, 0.36, { color: seat, faces: 'xXyz', ao: 0.8 });
  mb.box('plastic', -0.2, 0.84, -0.07, 0.2, 1.14, -0.01, { color: seat, faces: 'xXzZ', ao: 0.8 });
  // Front wheel under its mudguard, column, lamp.
  mb.within(translation(0, R, FRONT), () => wheel(mb, { r: R, w: 0.1, rim: 0.108, kind: 'steel', far: 7 }, 2));
  extrudeX(mb, lower, [[0.8, 0.34], [0.88, 0.48], [1.04, 0.545], [1.22, 0.46], [1.31, 0.32]].reverse(), -0.1, 0.1, { color: dirt });
  mb.box('metal_painted', -0.026, 0.5, 0.9, 0.026, 0.74, 0.96, { color: soot, faces: 'xXz' });
  for (const x of lamps === 1 ? [0] : [-0.27, 0.27]) mb.box('metal_bare', x - 0.06, 0.74, 0.8, x + 0.06, 0.86, lamps === 1 ? 0.975 : 0.905, { faces: 'xXyz', color: 0xe4e8ea });
}

/** @param {0 | 1 | 2} lod @param {number} look see STYLES @returns {import('../form.js').Rig} */
export function build(lod, look = 0) {
  const rig = new RigBuilder('auto_rickshaw', lod);
  const mb = rig.body;
  const style = STYLES[look];
  if (lod === 2) {
    far(mb, style);
    return rig.build();
  }
  sheetMetal(mb, lod, style);
  canvas(mb, lod, style);
  cabin(mb, lod, style);
  lights(mb, lod, style);
  if (lod === 0) {
    wheelHouses(mb);
    details(mb);
    belongings(mb);
  }
  steeringGear(rig, lod, style);
  frontWheel(rig, lod);
  rearWheels(rig, lod);
  return rig.build();
}
