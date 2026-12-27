// Cycle rickshaw as it stands on the Grand Road: black roadster front, passengers in a tub of bare, dented sheet metal over two
// spoked wheels, folding hood on bows (rickshaw_hood.js), beams painted in coloured diamonds, rust on whatever is iron.

import { add, cross, normalize, scale, sub, translation } from '../../shared/mesh_builder.js';
import { PI, RigBuilder, Sheet, basis, both, emitGrid, gridNormals, gridded, lerp, pipe, profile, smooth, steps, turnedX, wheel } from '../form.js';
import { SPECS } from '../specs.js';
import { dice } from './cargo.js';
import { INK, blend, cushion, flower, garland, hanging, patches, plate, rag, shade, strap } from './kit.js';
import { alongAxis, chain, chainWheel, crankset, fork, guard, handlebar, saddle, spokedWheel, steeringLine, stirrup } from './pedal_drive.js';
import { BACK, UP, drawHood, farHood, hoodOn } from './rickshaw_hood.js';

const { axleFront: FRONT, axleRear: REAR, wheelFront: R, steering, seats } = SPECS.cycle_rickshaw;
const [{ at: SADDLE, hands, feet }] = seats;
const [, CY, CZ] = feet[0]; // crank axle
const on = steeringLine(steering);
const AXLE = alongAxis(steering, [R, FRONT]);
const DEG = PI / 180;
const TRACK = 0.492;
const FOOT = 0.456; // top of the footboard
const BLACK = 0x242321;
const RUST = 0x6d4b3e;
const COLOURS = [0xa8332c, 0x3a6ea5, 0xd9a62e];
const WHITE = 0xe0dacb;
const seatTube = (y) => [0, y, CZ + ((y - CY) * (SADDLE[2] + 0.01 - CZ)) / (SADDLE[1] - CY)];

// --- tub -------------------------------------------------------------------------------------------------------------

const TUB = { half: 0.392, back: 0.985, front: 0.075, corner: 0.12 };
const LONG = TUB.back - TUB.corner - TUB.front; // side, corner and half the back along the plan
const ROUND = (TUB.corner * PI) / 2;
const MIDDLE = LONG + ROUND + TUB.half - TUB.corner;
/** Metres by which the back lies further out than at the height of the seat: it bulges and tucks under below. */
const bulge = profile([[0.42, -0.1], [0.58, -0.075], [0.68, -0.02], [0.8, 0.012], [0.95, 0.03], [1.16, 0.052]]);
const wide = profile([[0.45, 1], [0.6, 1.005], [0.8, 1.025], [1.0, 1.03]]);
/** Dents of a long life: [s, y, radius, depth]. */
const DENTS = [[0.33, 0.66, 0.09, 0.009], [0.62, 0.86, 0.12, 0.007], [LONG + 0.1, 0.78, 0.08, 0.011], [MIDDLE - 0.12, 0.7, 0.09, 0.008], [MIDDLE + 0.27, 1.02, 0.09, 0.008], [2 * MIDDLE - LONG - 0.06, 0.68, 0.09, 0.012], [2 * MIDDLE - 0.5, 0.8, 0.13, 0.008]];

/** The sheet that wraps the passengers: `s` metres along the plan from the left front round the back to the right front. */
const tub = new Sheet((s, y) => {
  const mirrored = s > MIDDLE;
  const q = mirrored ? 2 * MIDDLE - s : s;
  let [x, z, turn] = [TUB.half, -TUB.front - q, 0];
  if (q > LONG + ROUND) [x, z, turn] = [TUB.half - TUB.corner - (q - LONG - ROUND), -TUB.back, PI / 2];
  else if (q > LONG) {
    turn = (q - LONG) / TUB.corner;
    [x, z] = [TUB.half - TUB.corner * (1 - Math.cos(turn)), -(TUB.back - TUB.corner) - TUB.corner * Math.sin(turn)];
  }
  let d = 0.0016 * Math.sin(17 * s + 5 * y) * Math.sin(13 * y);
  for (const [ds, dy, r, deep] of DENTS) d -= deep * smooth(1 - Math.hypot(s - ds, y - dy) / r);
  x = x * wide(y) + d * Math.cos(turn);
  return [mirrored ? -x : x, y, z - bulge(y) * smooth((-z - 0.45) / 0.5) - d * Math.sin(turn)];
}, { domain: [0, 2 * MIDDLE, 0.3, 1.3], du: 4e-3, dv: 4e-3 });

const RIM = [[0, 0.51], [0.1, 0.535], [0.21, 0.61], [0.3, 0.73], [0.35, 0.86], [0.39, 0.945], [0.46, 0.985], [0.6, 1.02], [0.785, 1.055], [0.9, 1.09], [1.0, 1.108], [MIDDLE, 1.118]];
const mirrorOver = (half) => [...half, ...half.slice(0, half[half.length - 1][0] === MIDDLE ? -1 : undefined).reverse().map(([s, y]) => [2 * MIDDLE - s, y])];

/** Places where the paint has come off: small ragged spots of `color`. */
function chips(sheet, mb, [u0, u1], [v0, v1], count, size, color, us, vs, { seed, lift, material = 'metal_painted' }) {
  const roll = dice(seed);
  for (let i = 0; i < count; i++) {
    const [u, v] = [lerp(u0, u1, roll()), lerp(v0, v1, roll())];
    const r = size * lerp(0.4, 1.3, roll());
    const ring = steps(0, 2 * PI, 6).slice(0, -1).map((a) => [u + r * lerp(0.7, 1.6, roll()) * Math.cos(a), v + r * lerp(0.4, 0.8, roll()) * Math.sin(a)]);
    if (ring.some(([a, b]) => a < u0 || a > u1 || b < v0 || b > v1)) continue;
    sheet.trim(mb, material, [ring], us, vs, { lift, color });
  }
}

function passengerTub(mb, lod, { field, fieldEdge, rim: edgeColor, seed, sheet: [metal, bare] }) {
  const near = lod === 0;
  const rim = mirrorOver(near ? RIM : RIM.filter((_, i) => [0, 2, 4, 6, 8, 11].includes(i)));
  const foot = mirrorOver([[0, 0.425], [0.4, 0.425], [0.53, 0.58], [MIDDLE, 0.585]]);
  const cuts = near ? [0.33, 0.6, LONG, LONG + ROUND / 3, LONG + (2 * ROUND) / 3, LONG + ROUND, MIDDLE - 0.12] : [LONG, LONG + ROUND];
  const lines = [...cuts, ...(near ? [MIDDLE] : []), ...cuts.map((s) => 2 * MIDDLE - s).reverse()];
  const rows = near ? [0.52, 0.6, 0.68, 0.76, 0.84, 0.92, 1.0] : [0.6, 0.8];
  // Bare metal, dull and smeared; mud splashed up from the wheels, rust where water stands.
  const tone = (_s, _y, p) => {
    const mud = 0.85 * smooth((0.9 - p[1]) / 0.36) * (0.35 + 0.8 * patches(p, 0.07));
    const rust = smooth((patches([p[0], p[1] * 0.6, p[2] + seed], 0.055) - 0.62) / 0.24) * 0.7;
    return shade(blend(blend(bare, 0x7f6a53, mud), 0x704a38, rust), 0.66 + 0.46 * patches(p, 0.11));
  };
  tub.trim(mb, metal, [[...foot, ...rim.slice().reverse()]], lines, rows, {
    tint: near ? tone : null, color: near ? 0xffffff : shade(blend(bare, 0x7f6a53, 0.3), 0.88), back: { color: 0x8b8d8b, depth: 0.004, ao: 0.6, hem: 0x8f9494 },
  });
  // Rolled edge.
  const edge = gridded(rim, lines, rows, false).map(([s, y]) => tub.at(s, y));
  pipe(mb, 'metal_painted', edge, near ? 0.0085 : 0.011, { segs: near ? 5 : 3, color: edgeColor, caps: true });
  if (!near) return;

  // Painted field with a border, rubbed down to the metal in places; rivets, two reflectors. No lettering.
  const [a, b] = [MIDDLE - 0.215, MIDDLE + 0.215];
  const patch = (ring, color, lift) => tub.trim(mb, 'metal_painted', [ring], lines, rows, { lift, color });
  patch([[a, 0.815], [b, 0.81], [b, 0.92], [a, 0.922]], field, 0.0036);
  patch([[a + 0.012, 0.825], [a + 0.09, 0.825], [a + 0.09, 0.91], [a + 0.012, 0.91]], fieldEdge, 0.0068);
  tub.line(mb, 'metal_painted', gridded([[a, 0.796], [b, 0.792]], lines, rows, false), 0.012, { lift: 0.0036, color: fieldEdge });
  flower(mb, tub.place((a + b) / 2 + 0.05, 0.867, 0.0068), 0.034, 8, WHITE, fieldEdge, 'metal_painted');
  chips(tub, mb, [a, b], [0.812, 0.92], 16, 0.017, shade(bare, 0.85), lines, rows, { seed, lift: 0.0102 });
  for (const s of [-1, 1]) {
    turnedOut(mb, tub.place(MIDDLE + s * 0.265, 0.985, 0), [[0.027, -0.001], [0.026, 0.007], [0.018, 0.009], [0.017, 0.006], [0, 0.007]], 12, 'plastic', 0x5e2f26);
    for (const y of [0.63, 0.78, 0.95]) turnedOut(mb, tub.place(MIDDLE + s * (0.31 + 0.02 * (y - 0.6)), y, 0), [[0.0065, -0.0005], [0.005, 0.0028], [0, 0.0034]], 6, 'metal_painted', 0x6d5a4c);
  }
  plate(mb, tub.place(MIDDLE + 0.14, 1.0, 0.0065), 0.11, 0.05, 0xd9d5c6, 0);
}

/** Turned part on a frame whose z points out of a surface: profile of [radius, z]. */
const turnedOut = (mb, m, prof, segs, material, color) => mb.within(m, () => mb.within([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0], () => mb.lathe(material, prof, segs, { smooth: true, color })));

/** Painted board that leans below the back, chipped along its lower edge. */
function lowerBoard(mb, lod) {
  const near = lod === 0;
  const board = new Sheet((x, t) => [x, lerp(0.475, 0.605, t), lerp(-1.03, -0.94, t) - 0.006 * Math.cos(3 * x)], { flip: true, domain: [-0.32, 0.32, 0, 1] });
  const xs = near ? steps(-0.31, 0.31, 6) : [-0.31, 0.31];
  const ts = near ? [0, 0.25, 0.6, 1] : [0, 1];
  const tone = (x, t, p) => shade(0xffffff, (0.62 + 0.38 * smooth(t / 0.5)) * (0.82 + 0.25 * patches(p, 0.06)));
  board.grid(mb, 'car_paint', xs, ts, { tint: near ? tone : null, back: { material: 'metal_painted', color: 0x5b5148, depth: 0.003, ao: 0.4 } });
  if (!near) return;
  chips(board, mb, [-0.3, 0.3], [0.02, 0.5], 14, 0.024, 0x7a6f64, xs, ts, { seed: 5, lift: 0.0026 });
  for (const x of [-0.17, 0, 0.17]) flower(mb, board.place(x, 0.6, 0.0026), 0.026, 6, WHITE, COLOURS[2], 'metal_painted');
  for (const s of [-1, 1]) turnedOut(mb, board.place(s * 0.29, 0.75, 0), [[0.008, 0], [0.006, 0.003], [0, 0.004]], 6, 'metal_painted', 0x74685c);
}

function seatsAndFloor(mb, lod, { seat, piping }) {
  const near = lod === 0;
  const flat = shade(seat, 0.92);
  if (near) {
    // A thin worn cushion on a board, narrower than the tub, and a pad against the back.
    mb.box('wood', -0.372, 0.768, -0.93, 0.372, 0.79, -0.462, { color: 0x8a7358, ao: 0.7 });
    cushion(mb, [-0.345, 0.79, -0.915], [0.345, 0.862, -0.47], { color: seat, channels: 4, puff: 0.015, power: 4.2, piping }, lod);
    mb.within(basis([0, 0.975, -0.986], [0, 0.14, 1]), () => cushion(mb, [-0.315, -0.095, -0.012], [0.315, 0.095, 0.034], { color: flat, channels: 4, puff: 0.009, power: 4 }, lod));
  } else {
    mb.box('plastic', -0.35, 0.77, -0.88, 0.35, 0.86, -0.47, { color: seat, faces: 'yYzxX' });
    mb.quad('plastic', [-0.32, 0.868, -0.93], [0.32, 0.868, -0.93], [0.31, 1.07, -0.985], [-0.31, 1.07, -0.985], { color: flat, ao: 0.8 });
  }
  // Board below the seat, planks of the footboard with a lip in front.
  mb.box('wood_painted', -0.384, FOOT - 0.006, -0.482, 0.384, 0.772, -0.466, { faces: 'yzZ', color: 0x83958c, ao: 0.6 });
  if (near) for (let i = 0; i < 4; i++) mb.box('wood', -0.386, FOOT - 0.02, -0.462 + i * 0.099, 0.386, FOOT, -0.366 + i * 0.099, { color: shade(0x9c8566, 0.85 + 0.14 * (i % 3)), faces: 'xXyYzZ', ao: 0.8 });
  else mb.box('wood', -0.386, FOOT - 0.02, -0.466, 0.386, FOOT, -0.07, { color: 0x9c8566, ao: 0.8 });
  mb.box('metal_painted', -0.388, FOOT - 0.028, -0.07, 0.388, FOOT + 0.022, -0.062, { color: 0x8e3a30 });
}

/**
 * hood: how it stands and what is on it, see drawHood(); seat, piping: covers; guards: mudguards behind; sheet: material and
 * colour of the tub; field, fieldEdge, rim: paint on it; charm: what is tied to the bars
 */
const DOWN = [[0, 0.9], [1, 0.9], [2, 0.87], [3, 0.82], [4, 0.76]];
const OPEN = [[0, 0.9], [1, 0.92], [1.5, 0.85], [2, 0.71], [2.4, 0.645], [3, 0.61], [4, 0.59]];
const STYLES = [
  {
    hood: hoodOn(BACK, { rolls: 2 }), seed: 3, sheet: ['metal_bare', 0xf4f4f2],
    cloth: { reach: DOWN, cloth: ['fabric', 0xa03531], bleach: 0.3, border: 0xcf9f34, straps: 0x3f7fb0, picture: 'arrows', valance: { h: 0.085, color: 0x923230, fringe: 0xcf9f34 }, sheet: 0x5f97c4 },
    seat: 0x74292a, piping: 0xb58f3c, guards: ['metal_painted', RUST], field: 0x4a1f26, fieldEdge: 0xcf9f34, rim: 0x7d6a5c, charm: 'towel',
  },
  {
    hood: hoodOn(UP), seed: 8, sheet: ['metal_painted', 0x8d8e8c],
    cloth: { reach: OPEN, cloth: ['fabric', 0x355f8c], bleach: 0.3, border: 0xc9b04a, straps: 0xd8d2c2, picture: 'flowers', valance: { h: 0.15, color: 0x2a2b2e, fringe: 0xd8d2c2 } },
    seat: 0x2f4f45, piping: 0xb9b19c, guards: ['metal_painted', 0x5f463c], field: 0x24507a, fieldEdge: 0xd8d2c2, rim: 0x8c3a30, charm: 'garland',
  },
  {
    hood: hoodOn(UP, { sag: 0.019, wave: 0.012 }), seed: 12, sheet: ['metal_painted', 0x9b9c98],
    cloth: { reach: OPEN, cloth: ['fabric', 0xcdb39f], bleach: 0.35, border: 0xb8532f, straps: 0x2f62a6, picture: 'bird', valance: { h: 0.13, color: 0xc4ab98, fringe: 0xb8532f } },
    seat: 0x6d2f35, piping: 0xc6bca4, guards: ['car_paint', undefined], field: 0x7c3428, fieldEdge: 0xd8d2c2, rim: 0x3a6489, charm: 'flag',
  },
];
export const LOOKS = STYLES.length;
export const SHARES = [26, 18, 16];
/** The hood that is laid back ends this far below the declared height. */
export const OVERLOAD = [-0.16, 0, 0];

// --- frame -----------------------------------------------------------------------------------------------------------

/** Flat bar from a to b whose visible side, towards n, is painted in diamonds of three colours on white. */
function painted(mb, a, b, height, n) {
  const d = sub(b, a);
  const l = Math.hypot(...d);
  const up = normalize(cross(n, d));
  const m = basis(a, d, n);
  mb.within(m, () => mb.box('metal_painted', -height / 2, -0.012, 0, height / 2, 0, l, { color: 0x7d2a24, faces: 'xXYzZ' }));
  const count = Math.max(2, Math.round(l / (height * 1.5)));
  const at = (t, h) => add(add(a, scale(d, t)), scale(up, h * height * 0.5));
  for (let k = 0; k < count; k++) {
    const [p, q, c] = [k / count, (k + 1) / count, (k + 0.5) / count];
    const tri = (list, color) => mb.face('metal_painted', list, { color });
    tri([at(p, -1), at(c, 0), at(p, 1)], COLOURS[k % 3]);
    tri([at(q, 1), at(c, 0), at(q, -1)], COLOURS[(k + 1) % 3]);
    tri([at(p, 1), at(c, 0), at(q, 1)], WHITE);
    tri([at(q, -1), at(c, 0), at(p, -1)], WHITE);
  }
}

function frame(mb, lod) {
  const near = lod === 0;
  const n = near ? 7 : 3;
  const tube = (points, r, o = {}) => pipe(mb, 'metal_painted', points, r, { segs: n, color: BLACK, ...o });
  // Front: a strong roadster frame.
  tube([on(-0.05), on(0.095)], 0.0195, { caps: true });
  tube([on(0.07), seatTube(0.845)], 0.0155);
  tube([on(-0.02), [0, CY + 0.012, CZ + 0.01]], 0.0165);
  tube([[0, CY, CZ], seatTube(0.87)], 0.0165, { caps: true });
  mb.tube('metal_bare', [seatTube(0.86), seatTube(0.922)], 0.0125, near ? 7 : 3, { color: INK.chrome });
  turnedX(mb, 'metal_painted', [0, CY, CZ], [[0, -0.031], [0.022, -0.031], [0.022, 0.031], [0, 0.031]], near ? 10 : 5, { color: BLACK });
  // Beams back to the axle, the second pair up to the saddle.
  both(mb, () => {
    tube([[0.016, CY, CZ - 0.02], [0.05, CY + 0.02, 0.05], [0.33, 0.405, -0.1], [0.36, 0.405, -0.5], [0.36, 0.585, -0.64], [0.36, 0.59, -1.0]], 0.0145);
    tube([seatTube(0.8), [0.05, 0.72, 0.06], [0.3, 0.44, -0.09]], 0.0115);
    if (near) tube([[0.36, 0.405, -0.46], [0.36, R, REAR]], 0.012);
    // Bearing of the axle.
    mb.box('metal_painted', 0.345, R - 0.03, REAR - 0.04, 0.378, R + 0.03, REAR + 0.04, { color: BLACK, faces: 'xXyYzZ' });
    if (near) {
      painted(mb, [0.38, 0.6, REAR + 0.02], [0.38, R + 0.02, REAR + 0.005], 0.032, [1, 0, 0]);
      painted(mb, [0.38, 0.6, -1.0], [0.38, R + 0.015, REAR - 0.03], 0.032, [1, 0, 0]);
    } else strap(mb, 'metal_painted', [0.36, 0.6, -1.0], [0.36, R, REAR], 0.012, 0.03, { color: 0xc9b59a });
  });
  for (const [y, z] of [[0.565, -1.012], [0.43, -0.955]]) {
    if (near) painted(mb, [0.385, y, z], [-0.385, y, z], 0.036, [0, 0.12, -1]);
    else mb.box('metal_painted', -0.385, y - 0.017, z, 0.385, y + 0.017, z + 0.012, { color: 0xc9b59a });
  }
  if (!near) return;
  tube([[-0.36, 0.405, -0.1], [0.36, 0.405, -0.1]], 0.0125);
  tube([[-0.36, 0.592, -0.68], [0.36, 0.592, -0.68]], 0.0125, { ao: 0.6 });
}

/** Axle and wheels behind, mudguards over them. */
function rear(rig, lod, { guards: [steel, paint] }) {
  const near = lod === 0;
  const mb = near ? rig.node('rear', { pivot: [0, R, REAR], drive: 'rear' }) : rig.body;
  turnedX(mb, 'metal_painted', [0, R, REAR], [[0, -0.543], [0.0115, -0.543], [0.0115, 0.543], [0, 0.543]], near ? 7 : 4, { color: 0x4a443c });
  const spec = { r: R, w: 0.046, rim: 0.314, kind: 'spoked', spokes: near ? 36 : 10, hub: 0.03, hubWidth: 0.075, rimColor: 0x86756a, round: 32 };
  both(mb, () => mb.within(translation(TRACK, R, REAR), () => wheel(mb, spec, lod)));
  if (near) {
    both(mb, () => turnedX(mb, 'metal_painted', [TRACK, R, REAR], [[0.036, 0.026], [0.034, 0.031], [0.015, 0.037], [0.015, 0.046], [0.0105, 0.046]], 8, { color: 0x8e3a30 }));
    chainWheel(mb, [-0.034, R, REAR], 0.04, 0);
    turnedX(mb, 'metal_painted', [-0.034, R, REAR], [[0.027, -0.006], [0.027, 0.006]], 8, { color: 0x4a443c });
  }
  both(rig.body, () => {
    const at = [TRACK, R, REAR];
    guard(rig.body, at, 8, 168, lod, { r: R + 0.028, width: 0.084, material: steel, color: paint, tail: near && steel === 'car_paint' ? 0x8e3a30 : null, segs: near ? 12 : 5 });
    if (!near) return;
    // Stays to the frame.
    for (const a of [35, 90, 148]) pipe(rig.body, 'metal_painted', [[0.38, 0.59, REAR + 0.12 * Math.cos(a * DEG)], [TRACK - 0.04, R + (R + 0.024) * Math.sin(a * DEG), REAR + (R + 0.024) * Math.cos(a * DEG)]], 0.0055, { segs: 4, color: BLACK });
  });
}

/** What the driver has tied to his bars: a checked towel against the sweat, plastic flowers, or a small flag without a sign. */
const CHARMS = {
  towel: (mb) => rag(mb, [-0.095, 1.017, 0.669], { w: 0.1, front: 0.21, behind: 0.15, rise: -0.27 }),
  garland(mb) {
    garland(mb, hanging(on(0.225, 0.13, 0.028), on(0.225, -0.13, 0.028), 0.085, 18), 0.0125, [INK.marigold, 0xd9831a, 0xe8dfc8], { material: 'plastic' });
  },
  flag(mb) {
    const foot = on(0.2, -0.045, 0.03);
    mb.tube('metal_painted', [foot, add(foot, [0, 0.17, 0])], 0.0028, 4, { color: 0x8a6a42, caps: true });
    for (const lift of [0.0006, -0.0006]) {
      const P = steps(0, 1, 3).map((t) => [-1, 1].map((s) => add(foot, [lift + 0.008 * Math.sin(5 * t), 0.128 + 0.034 * s * (1 - t) + 0.004 * s, -0.115 * t])));
      emitGrid(mb, 'plastic', P, gridNormals(P, { flip: lift < 0 }), { color: 0xd97a30, flip: lift < 0 });
    }
  },
};

function front(rig, lod, { charm }) {
  const near = lod === 0;
  const mb = rig.node('bars', { pivot: steering.pivot, axis: steering.axis, drive: 'steer' });
  fork(mb, on, AXLE, lod, { material: 'metal_painted', color: BLACK, wide: 0.042, crown: -0.066 });
  handlebar(mb, on, steering, lod, { hands, sweep: 14, height: 0.995, ahead: 0.03, gripColor: 0xd8d2c6 });
  guard(mb, [0, R, FRONT], 52, 200, lod, { r: R + 0.022, width: 0.06, material: 'metal_painted', color: BLACK });
  spokedWheel(rig, lod, 'front', [0, R, FRONT], { r: R, w: 0.044, rim: 0.315, rimColor: 0x86756a, round: 32 }, near ? { parent: 'bars' } : { into: mb });
  if (!near) return;
  stirrup(mb, on, -0.1, { d: 0.038, wide: 0.036 });
  turnedX(mb, 'metal_bare', [0, R, FRONT], [[0, -0.062], [0.0085, -0.062], [0.0085, 0.062], [0, 0.062]], 6, { color: INK.steel });
  both(mb, () => pipe(mb, 'metal_painted', [[0.028, R + 0.16, FRONT - 0.34], [0.052, R, FRONT]], 0.003, { segs: 4, color: BLACK }));
  CHARMS[charm](mb);
}

/** The whole at a distance. */
function far(mb, { hood, cloth, seat, guards: [steel, paint], sheet: [metal, bare] }) {
  const tube = (a, b, r = 0.017, color = BLACK) => mb.tube('metal_painted', [a, b], r, 3, { color });
  farHood(mb, hood, cloth);
  // Tub, cushion, footboard, the painted board below the back.
  const [s0, s1] = [0.34, LONG + ROUND / 2];
  tub.grid(mb, metal, [s0, s1, 2 * MIDDLE - s1, 2 * MIDDLE - s0], [0.6, 1.1], { color: shade(blend(bare, 0x7f6a53, 0.3), 0.88), back: { material: 'metal_painted', color: 0x77746f, depth: 0.0005, ao: 0.5, hem: false } });
  mb.box('plastic', -0.38, 0.77, -0.9, 0.38, 0.86, -0.46, { color: seat, faces: 'yYz' });
  mb.box('wood_painted', -0.385, 0.43, -0.48, 0.385, 0.77, -0.468, { faces: 'xXzZ', color: 0x83958c, ao: 0.6 });
  mb.box('wood', -0.386, 0.42, -0.47, 0.386, FOOT, -0.065, { color: 0x9c8566, faces: 'xXyYz' });
  mb.box('car_paint', -0.31, 0.475, -1.03, 0.31, 0.6, -1.0, { color: 0xb4b4b4 });
  // Front frame, fork, bars.
  tube(on(-0.05), on(0.11), 0.021);
  tube(on(0.07), seatTube(0.845));
  tube(on(-0.02), [0, CY, CZ]);
  tube([0, CY, CZ], seatTube(0.95));
  tube(on(-0.06), on(AXLE.t, 0, AXLE.d), 0.022);
  both(mb, () => mb.tube('metal_bare', [on(0.24, 0, 0.02), [0.31, 1.038, 0.548]], 0.0145, 3, { color: 0xb9bcbe }));
  saddle(mb, SADDLE, 2);
  mb.within(translation(0, R, FRONT), () => wheel(mb, { r: R, w: 0.044, rim: 0.315, kind: 'spoked', rimColor: 0x86756a }, 2));
  both(mb, () => {
    mb.within(translation(TRACK, R, REAR), () => wheel(mb, { r: R, w: 0.046, rim: 0.314, kind: 'spoked', rimColor: 0x86756a, far: 6 }, 2));
    const P = [20, 62, 112, 168].map((a) => [-0.04, 0.04].map((x) => [TRACK + x, R + (R + 0.03) * Math.sin(a * DEG), REAR + (R + 0.03) * Math.cos(a * DEG)]));
    emitGrid(mb, steel, P, gridNormals(P, { flip: true }), { color: paint, flip: true });
    emitGrid(mb, steel, P, gridNormals(P), { color: 0x8a8a8a, ao: 0.6, lift: 0.002 });
  });
}

/** @param {0 | 1 | 2} lod @param {number} look see STYLES @returns {import('../form.js').Rig} */
export function build(lod, look = 0) {
  const rig = new RigBuilder('cycle_rickshaw', lod);
  const mb = rig.body;
  const style = STYLES[look];
  if (lod === 2) {
    far(mb, style);
    return rig.build();
  }
  front(rig, lod, style);
  frame(mb, lod);
  saddle(mb, SADDLE, lod, { color: 0x3a2a22, wide: 0.11 });
  passengerTub(mb, lod, style);
  lowerBoard(mb, lod);
  seatsAndFloor(mb, lod, style);
  drawHood(mb, lod, style.hood, style.cloth);
  rear(rig, lod, style);
  crankset(rig, lod, [CY, CZ], { ring: 0.09 });
  chain(mb, -0.034, [CY, CZ, 0.09], [R, REAR, 0.04], lod);
  return rig.build();
}
