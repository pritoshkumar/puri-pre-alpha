// Fishing boats as they lie on the sand of Puri, and what lies beside them: heaps of net, an anchor with its rope, oars and
// bamboo poles, a box for fish. Shapes and colours after photographs from Puri beach, the size of the large boat after a
// published one that was built there; the rest is MODELLED (docs/references/vehicles.md, section 4). No writing on them.
//
// Each stands at the origin, y = 0 is the sand, the bow points to +z. The boats lean a little to their right and have sunk in,
// so that they reach below y = 0. BOAT_PAINT names the one material of each that takes the colour of a copy.

import { add, multiply, normalize, rotationX, rotationY, rotationZ, scale, sub, translation } from '../shared/mesh_builder.js';
import { Rng } from '../shared/rng.js';
import { PI, Sheet, both, clamp, emitGrid, gridNormals, lerp, pipe, profile, roundedBox, smooth, steps } from '../traffic/form.js';
import { disc, rect } from './scenes.js';

const GELCOAT = 'plastic'; // the outside of the fibreglass boats
const ENAMEL = 'metal_painted'; // the painted planks of the small boat
const OWN = 'car_paint'; // bands, bow and inside: they keep their colours
const TIMBER = 'wood_painted';
const NET = 'hair'; // fine strands, like meshes bunched together

const BLACK = 0x26282a;
const GREY_WOOD = 0xa89a84;
const ROPE = 0xbfb292;
const YELLOW_ROPE = 0xc4a968;
const BAMBOO = 0xc4b184;

const grey = (v) => Math.round(255 * clamp(v, 0, 1)) * 0x010101;
/** Slow, even wandering between -1 and 1. */
const wander = (a, b) => 0.5 * Math.sin(2.1 * a + 1.7 * Math.sin(1.3 * b)) + 0.5 * Math.sin(3.7 * b + 1.1 * Math.sin(2.9 * a));

// --- hulls -----------------------------------------------------------------------------------------------------------

const [WALL, LOW] = [0.6, 0.74]; // the side of a hull takes this share of q and goes down to this share of its depth

/**
 * Open hull with sections that get sharper towards the bow. All along z: half its width at the rail, height of rail and keel,
 * squareness of its sections (2: round).
 */
function shell({ half, rail, keel, square, flare }) {
  const [b, r, k, p] = [half, rail, keel, square].map(profile);
  const part = (s, z) => (1 - clamp(s, 0, 1) ** p(z)) ** (1 / p(z));
  /** Half the width at the height y. */
  const wide = (y, z) => {
    const s = clamp((r(z) - y) / (r(z) - k(z)), 0, 1);
    return b(z) * (1 - flare * s) * part(s, z);
  };
  /** q: 0 at the rail, WALL at the bilge, 1 at the keel. Left side. */
  const at = (q, z) => {
    if (q <= WALL) {
      const s = (q / WALL) * LOW;
      return [b(z) * (1 - flare * s) * part(s, z), lerp(r(z), k(z), s), z];
    }
    const x = (part(LOW, z) * (1 - q)) / (1 - WALL);
    const s = part(x, z);
    return [b(z) * (1 - flare * s) * x, lerp(r(z), k(z), s), z];
  };
  const [z0, z1] = [half[0][0], half[half.length - 1][0]];
  return { b, r, k, wide, at, z0, z1, side: new Sheet(at, { flip: true, du: 4e-3, dv: 4e-3, domain: [0, 1, z0, z1] }) };
}

/** Skin of a hull on both sides: strips of [q0, q1, material, color], from the rail down. */
function skin(mb, h, strips, zs, qs, tint) {
  both(mb, () => {
    for (const [q0, q1, material, color, from = h.z0, to = h.z1] of strips) {
      h.side.grid(mb, material, [q0, ...qs.filter((q) => q > q0 + 1e-6 && q < q1 - 1e-6), q1], zs.filter((z) => z >= from - 1e-6 && z <= to + 1e-6), {
        color, tint, ao: (_q, z, [, y]) => lerp(0.55, 1, smooth((y + 0.02 - 0.2 * h.k(z)) / 0.4)),
      });
    }
  });
}

/** Flat end of a hull at z, seen from outside: its section at the same `qs` as the skin. */
function end(mb, h, z, material, opts, { out, qs }) {
  const half = qs.map((q) => h.at(q, z));
  const ring = [...half, ...half.filter(([x]) => x > 1e-4).map(([x, y]) => [-x, y, z]).reverse()];
  mb.face(material, out > 0 ? ring.reverse() : ring, opts);
}

/** Inside of a hull: walls down to the floor, the floor, and the end wall at the stern. */
function inside(mb, h, floor, zs, lod, { thick, wall, deck, tint, material = OWN }) {
  const inner = (y, z) => Math.max(0.004, h.wide(y, z) - thick);
  const ts = lod === 0 ? [0, 0.35, 0.7, 1] : [0, 1];
  const walls = new Sheet((t, z) => { const y = lerp(h.r(z), floor(z), t); return [inner(y, z), y, z]; }, { du: 4e-3, dv: 4e-3, domain: [0, 1, h.z0, h.z1] });
  const ground = new Sheet((u, z) => [u * inner(floor(z), z), floor(z) + 0.02 * (1 - u * u), z], { flip: true, domain: [-1, 1, h.z0, h.z1] });
  ground.grid(mb, material, lod === 0 ? [-1, -0.6, 0, 0.6, 1] : [-1, 1], zs, { color: deck, tint, ao: (u) => lerp(0.85, 0.55, u * u) });
  if (lod === 2) return;
  both(mb, () => walls.grid(mb, material, ts, zs, { color: wall, tint, ao: (t) => lerp(0.95, 0.55, t) }));
  const [z, y0] = [h.z0 + thick, floor(h.z0)];
  const side = ts.map((t) => { const y = lerp(h.r(z), y0, t); return [inner(y, z), y, z]; });
  mb.face(material, [...side, ...side.map(([x, y]) => [-x, y, z]).reverse()].reverse(), { color: wall, ao: 0.7 });
}

/** Ribs on the inside of the wall, from `y0` under the rail down to the floor. */
function ribs(mb, h, floor, places, { thick, deep, wide, drop, material, color }) {
  const ts = steps(0, 1, 3);
  for (const z of places) {
    const form = new Sheet((t, w) => { const y = lerp(h.r(z) - drop, floor(z) + 0.004, t); return [h.wide(y, z) - thick - deep, y, z + (w * wide) / 2]; }, { domain: [0, 1, -1, 1] });
    form.grid(mb, material, ts, [-1, 1], { color, ao: (t) => lerp(0.95, 0.65, t), back: null });
    for (const w of [-1, 1]) {
      const strip = new Sheet((t, k) => { const y = lerp(h.r(z) - drop, floor(z) + 0.004, t); return [h.wide(y, z) - thick - deep * k, y, z + (w * wide) / 2]; }, { flip: w > 0, domain: [0, 1, 0, 1] });
      strip.grid(mb, material, ts, [0, 1], { color, ao: 0.7 });
    }
  }
}

/** The rail as a line on the left side, `up` above it and `out` beyond it. */
const railing = (h, zs, up = 0, out = 0) => zs.map((z) => [h.b(z) + out, h.r(z) + up, z]);

/** Board across, its ends cut to the inside of the hull. */
function thwart(mb, h, z, wide, drop, thick, color, skinThick) {
  const [t, u] = [h.r(z) - drop, h.r(z) - drop - thick];
  const [a, b] = [z - wide / 2, z + wide / 2];
  const [p, q] = [a, b].map((v) => h.wide(u, v) - skinThick);
  const o = { color };
  mb.face(TIMBER, [[-p, t, a], [-q, t, b], [q, t, b], [p, t, a]], o);
  mb.face(TIMBER, [[p, u, a], [q, u, b], [-q, u, b], [-p, u, a]], { ...o, ao: 0.6 });
  mb.face(TIMBER, [[-q, u, b], [q, u, b], [q, t, b], [-q, t, b]], o);
  mb.face(TIMBER, [[p, u, a], [-p, u, a], [-p, t, a], [p, t, a]], o);
}

/** Turns of rope round the rail, with an end that hangs down outside. */
function lashing(mb, [x, y, z], r, color, hang = 0) {
  const turn = Array.from({ length: 6 }, (_, i) => { const w = (i / 5) * 1.9 * PI; return [x + r * Math.cos(w), y + r * Math.sin(w), z + 0.03 * (i / 5 - 0.5)]; });
  mb.tube(TIMBER, turn, 0.009, 3, { color, caps: true });
  if (hang) mb.tube(TIMBER, [[x + r, y, z - 0.015], [x + r + 0.012, y - hang * 0.5, z + 0.02], [x + r - 0.02, y - hang, z + 0.05]], 0.008, 3, { color, caps: true });
}

/** Rope coiled up flat. */
function coil(mb, [x, y, z], r, turns, color, lod, thick = 0.011) {
  if (lod > 0) return void mb.lathe(TIMBER, [[r, 0], [r * 0.9, thick * 3], [r * 0.4, thick * 2.4]], 6, { color });
  const n = turns * 9;
  const line = steps(0, 1, n).map((t) => { const w = t * turns * 2 * PI; const k = r * (0.8 + 0.2 * Math.sin(5 * t + 1)) * (1 - 0.35 * t); return [x + k * Math.cos(w), y + thick * (1 + 1.6 * Math.abs(Math.sin(2.7 * t * turns))), z + k * Math.sin(w) * 0.85]; });
  mb.tube(TIMBER, line, thick, 3, { color });
}

const bamboo = (mb, a, b, r, lod, color = BAMBOO) => {
  const n = lod === 0 ? 8 : 1;
  const points = steps(0, 1, n).map((t) => add(scale(a, 1 - t), scale(b, t)));
  mb.tube(TIMBER, points, points.map((_, i) => r * (i % 2 ? 0.92 : 1.05)), [6, 4, 3][lod], { color, caps: lod < 2 });
};

// --- nets ------------------------------------------------------------------------------------------------------------

/** How far a tied net is drawn in where its cords run: 0 on the cord, 1 between two of them. */
const lobe = (x) => Math.abs(Math.sin(PI * x)) ** 0.6;

/**
 * Round bundle, `rx` by `rz` and `h` high, no two sides of it alike. (r, w): r 0 where the cords meet, 1 at the ground; the
 * cords run up at w = k * PI / ties. Beyond r = 1 the net spills out on the sand.
 */
function ball(seed, rx, rz, h, ties) {
  const rng = new Rng('boat/ball', seed);
  const [p, q, s] = [rng.range(0, 6), rng.range(0, 6), rng.range(0, 6)];
  const [mx, mz] = [rng.range(-0.16, 0.16), rng.range(-0.14, 0.14)];
  const deep = Array.from({ length: 2 * Math.max(1, ties) }, () => rng.range(0.03, 0.12));
  return (r, w) => {
    const k = Math.min(r, 1);
    const t = ties ? (((w / PI) * ties) % (2 * ties) + 2 * ties) % (2 * ties) : 0;
    const drawn = ties ? (1 - lobe(t)) * lerp(deep[Math.round(t) % deep.length], 0.05, 0.3) : 0.02;
    const a = w + 0.2 * Math.sin(w + p) + 0.1 * Math.sin(2 * w + q);
    const wide = k ** 0.84 * (1 - 1.1 * drawn * smooth(k * 1.6)) * (0.93 + 0.05 * Math.sin(2 * a + p) + 0.02 * Math.sin(5 * a + 3 * k));
    const round = smooth(k * 2); // nothing depends on the direction where all of them meet
    const lump = 1 + 0.13 * k * Math.sin(a + s) + round * (0.045 * Math.sin(3 * a + 4 * k + q) + 0.02 * Math.sin(7 * a + 9 * k));
    const high = (1 - k ** 3) ** 0.6 * (1 - round * drawn * (0.4 + k)) * lump;
    const out = Math.max(0, r - 1) * 10;
    const spill = 1 + out * (0.07 + 0.05 * Math.sin(2 * a + s));
    const c = (1 - k * k) * 0.8;
    return [rx * (wide * spill * Math.cos(a) + mx * c), (h * high) / 1.12 + 0.012 * (1 - out), rz * (wide * spill * Math.sin(a) + mz * c)];
  };
}

/** Long bundle along z. (u, v): u -1 to 1 along it, v 0 to 1 over it from left to right; the cords run across, `ties` of them. */
function roll(seed, rx, rz, h, ties, foot) {
  const [p, q] = Array.from({ length: 2 }, (_, i) => new Rng('boat/roll', seed, i).range(0, 6));
  return (u, v) => {
    const k = clamp(v, 0, 1);
    const l = ties ? lobe(((u + 1) / 2) * (ties + 1)) : 0.75;
    const e = (1 - Math.abs(u) ** 3.2) ** 0.5;
    const [c, s] = [Math.cos(PI * k), Math.sin(PI * k)];
    const across = Math.sign(c) * Math.abs(c) ** 0.8 * (0.45 + 0.55 * e) * (1 - 0.07 * (1 - l)) * (1 + 0.04 * Math.sin(5 * u + p));
    const high = s ** 0.72 * e * (1 - 0.13 * (1 - l)) * (0.9 + 0.1 * Math.sin(2.3 * u + q) + 0.03 * Math.sin(9 * k + 4 * u) + 0.05 * Math.sin(5 * u + 6 * k + p));
    const under = Math.max(0, -v, v - 1) * 10;
    // Both ends come down to the floor and close there.
    const close = smooth((Math.abs(u) - 0.72) / 0.28);
    const tuck = under * (1 - close);
    return [rx * across * (1 - 0.3 * tuck), h * high - foot * Math.max(under, close), rz * u * (1 - 0.08 * tuck)];
  };
}

/** Two nets bunched together: the colours run into each other. */
const netTint = (one, two, seed) => (a, b) => {
  const t = smooth(0.5 + 1.3 * wander(2.2 * a + seed, 1.9 * b));
  const f = 0.86 + 0.14 * wander(9 * a + seed, 7 * b);
  return [16, 8, 0].reduce((c, s) => c | (Math.round(f * lerp((one >> s) & 255, (two >> s) & 255, t)) << s), 0);
};

const COARSE = 2.6; // how many times longer than hair its strands are
/**
 * Net tied up with cords at a place: `long` for a roll along z, otherwise a round bundle. `cover`: a sheet of this colour lies
 * over its upper part. Returns the place of a point on it, `up` above.
 */
function nets(mb, lod, { seed, at: [x, y, z], size: [rx, rz, h], colors: [one, two], ties, long = false, foot = 0, cover = null }) {
  const form = (long ? roll : ball)(seed, rx, rz, h, lod === 0 ? ties : 0, foot);
  const girth = long ? (PI / 2) * (rx + h) : 0.43 * (rx + rz); // along b
  /** Shaded by its own triangles, as it has creases and closes at its ends. Strands run from end to end and meet there. */
  const grid = (material, as, bs, { color, tint, ao }, at = form) => mb.within(translation(x, y, z), () => {
    const P = as.map((a) => bs.map((b) => at(a, b)));
    const N = gridNormals(P, { closeCols: !long, flip: true });
    if (long && as[0] === -1) for (const i of [0, N.length - 1]) N[i] = N[i].map(() => normalize([0, 0.5, i ? 1 : -1]));
    if (!long && as[0] === 0) N[0] = N[0].map(() => normalize(N[1].reduce((sum, n) => add(sum, n), [0, 0, 0])));
    let run = 0;
    const uvs = P.flatMap((row, i) => {
      if (i) run += row.reduce((sum, p, j) => sum + Math.hypot(...sub(p, P[i - 1][j])), 0) / row.length;
      return bs.flatMap((b) => [(b * girth) / COARSE, run / COARSE]);
    });
    const combed = { emit: (key, data, o) => mb.emit(key, { ...data, uvs }, o) };
    emitGrid(combed, material, P, N, { color, flip: true, ao: (i, j) => ao(as[i], bs[j]), tint: (i, j) => tint(as[i], bs[j]) });
  });
  const tint = netTint(one, two, seed);
  const place = (a, b, up = 0) => add(form(a, b), [x, y + up, z]);
  if (long) {
    const vs = [[-0.1, 0, 0.09, 0.2, 0.33, 0.5, 0.67, 0.8, 0.91, 1, 1.1], [-0.1, 0, 0.22, 0.5, 0.78, 1, 1.1], [0, 0.3, 0.7, 1]][lod];
    grid(NET, lod === 2 ? [-0.93, -0.55, 0.55, 0.93] : steps(-1, 1, lod ? 5 : 3 * (ties + 1)), foot ? vs : vs.filter((v) => v >= 0 && v <= 1), { tint, ao: (_u, v) => lerp(0.6, 1, smooth(Math.sin(PI * clamp(v, 0, 1)) * 1.6)) });
    if (lod < 2) for (let i = 1; i <= ties; i++) if (lod === 0 || i % 2) mb.tube(TIMBER, steps(0.04, 0.96, lod === 0 ? 9 : 4).map((v) => place((2 * i) / (ties + 1) - 1, v, 0.008)), 0.012, 3, { color: i % 2 ? YELLOW_ROPE : ROPE });
    return place;
  }
  const ws = steps(0, 2 * PI, [6 * ties, 9, 5][lod]);
  const rs = [[0, 0.16, 0.34, 0.54, 0.74, 0.9, 1, 1.1], [0, 0.45, 0.8, 1], [0, 0.7, 1]][lod];
  grid(NET, cover === null ? rs : lod === 2 ? [0.8, 1] : rs.slice(-(lod === 0 ? 4 : 2)), ws, { tint: (r, w) => tint(r * Math.cos(w), r * Math.sin(w)), ao: (r) => lerp(1, 0.55, smooth((r - 0.6) / 0.4)) });
  if (cover !== null) {
    // The sheet hangs down in folds to different depths. From afar it ends where the net begins.
    const hang = lod === 2 ? form : (r, w) => add(form(r * (0.8 + 0.07 * Math.sin(4 * w)), w), [0, 0.03 + 0.012 * Math.sin(9 * w) * r, 0]);
    grid(OWN, [[0, 0.25, 0.5, 0.75, 0.92, 1], [0, 0.55, 1], [0, 0.8]][lod], ws, { color: cover, ao: () => 1, tint: (r, w) => grey(0.86 + 0.14 * Math.sin(9 * w + 4 * r)) }, hang);
  }
  if (lod < 2) for (let i = 0; i < (lod === 0 ? ties : 2); i++) {
    const w = (i * PI) / (lod === 0 ? ties : 2);
    const path = steps(-0.98, 0.98, lod === 0 ? 11 : 4).map((t) => place(Math.abs(t), t < 0 ? w + PI : w, cover === null ? 0.008 : 0.04));
    mb.tube(TIMBER, path, 0.012, 3, { color: i % 2 ? ROPE : YELLOW_ROPE });
  }
  return place;
}

/** Floats, as they are strung on the upper edge of a net. */
function floats(mb, places, colors) {
  places.forEach((p, i) => mb.within(multiply(translation(...p), multiply(rotationY(i * 1.9), rotationX(PI / 2 + 0.3 * Math.sin(3 * i)))), () => mb.lathe(TIMBER, [[0, -0.055], [0.034, -0.035], [0.036, 0.03], [0, 0.055]], 5, { color: colors[i % colors.length], smooth: true })));
}

// --- the fibreglass boat ---------------------------------------------------------------------------------------------

/** 8.50 by 1.85 m with the roll on its rail; sheer and overhang as photographs show them. */
const TEPPA = shell({
  half: [[-4.25, 0.47], [-3.5, 0.655], [-2.3, 0.825], [-0.6, 0.898], [0.8, 0.882], [2, 0.73], [3, 0.465], [3.7, 0.25], [4.25, 0.045]],
  rail: [[-4.25, 0.9], [-3, 0.85], [-1, 0.83], [0.6, 0.85], [1.8, 0.94], [2.8, 1.11], [3.6, 1.32], [4.25, 1.56]],
  keel: [[-4.25, 0.14], [-3.4, 0.05], [-2.4, 0], [0.9, 0], [1.6, 0.09], [2.3, 0.31], [3.1, 0.72], [4.25, 1.42]],
  square: [[-4.25, 3], [-1, 3.3], [0.8, 3], [2.2, 2.1], [3.2, 1.65], [4.25, 1.5]],
  flare: 0.13,
});
const DECK = profile([[-4.25, 0.5], [0.9, 0.47], [1.8, 0.52], [2.6, 0.72], [3.4, 1.06], [4.25, 1.5]]);
const GLASS_LIE = multiply(translation(0, -0.06, 0), multiply(rotationZ(0.075), rotationX(0.006)));
const BAND = [0.3, 0.355]; // q of the black band
const TEPPA_Z = [
  [-4.25, -3.9, -3.4, -2.75, -2.1, -1.35, -0.6, 0.2, 0.9, 1.4, 1.8, 2.2, 2.6, 2.95, 3.35, 3.7, 4, 4.25],
  [-4.25, -3.3, -1.6, 0.4, 1.7, 2.95, 3.35, 4.25],
  [-4.25, -2, 0.9, 2.95, 4.25],
];

/**
 * What stays with a hull, whatever its paint is: the two fields at the bow, walls, floor and covers inside, from where to where
 * the number stood; `far`: bow and inside seen from afar.
 */
const SCHEMES = {
  green: { bow: [0xa9b3b6, 0xb59a60], wall: 0x959b7c, rib: 0x868c70, deck: 0x688a7d, lid: 0x7a9280, lids: [[0.3, 0.85]], number: [1.5, 2.35], far: [0xb39d6c, 0x7a907c] },
  yellow: { bow: [0xcbc2ad, 0x5f7c90], wall: 0xb3a47c, rib: 0xa2946f, deck: 0x748f91, lid: 0xb3ad9c, lids: [[-0.33, -1.2], [0.3, 0.85]], number: [-3.35, -2.6], far: [0x7f909a, 0x8f9a88] },
};

function glassHull(mb, lod, { bow, wall, rib, deck, lid, lids, number: [n0, n1], far }) {
  const h = TEPPA;
  const zs = TEPPA_Z[lod];
  const worn = (q, z) => grey(0.87 + 0.1 * wander(2.6 * z, 6 * q) - 0.12 * smooth((q - 0.45) / 0.25));
  const qs = [[0, 0.14, ...BAND, 0.45, 0.6, 0.7, 0.82, 1], [0, ...BAND, 0.48, 0.64, 0.82, 1], [0, ...BAND, 1]][lod];
  skin(mb, h, [
    [0, BAND[0], GELCOAT, 0xffffff],
    [...BAND, OWN, BLACK],
    ...(lod === 2 ? [[BAND[1], 1, GELCOAT, 0xe6e6e6, h.z0, 2.95], [BAND[1], 1, OWN, far[0], 2.95, h.z1]] : [
      [BAND[1], 0.82, GELCOAT, 0xffffff, h.z0, 2.95],
      [BAND[1], 0.82, OWN, bow[0], 2.95, 3.35],
      [BAND[1], 0.82, OWN, bow[1], 3.35, h.z1],
      [0.82, 1, OWN, 0x80594c],
    ]),
  ], zs, qs, worn);
  end(mb, h, h.z0, GELCOAT, { color: 0xe8e8e8, ao: 0.85 }, { out: -1, qs });
  if (lod === 2) {
    // Closed at the height of the rail; what lies deeper is not seen from afar.
    inside(mb, h, h.r, zs, lod, { thick: -0.03, deck: far[1], tint: null });
    both(mb, () => h.side.grid(mb, OWN, [0, 0.055], zs, { color: BLACK, lift: 0.03 }));
    return;
  }
  end(mb, h, h.z1, GELCOAT, { color: 0xffffff }, { out: 1, qs });
  inside(mb, h, DECK, zs, lod, { thick: 0.05, wall, deck, tint: (a, z) => grey(0.88 + 0.12 * wander(3 * z, 4 * a)) });
  // Fender: a thick dark roll on the rail all round.
  const along = lod === 0 ? [-4.24, -3.8, -3.3, -2.7, -2, -1.2, -0.4, 0.4, 1.1, 1.7, 2.2, 2.7, 3.15, 3.6, 3.95, 4.24] : zs;
  both(mb, () => mb.tube('rubber', railing(h, along, 0.02, -0.02), along.map((z) => (z > 3.5 ? lerp(0.047, 0.03, (z - 3.5) / 0.75) : 0.047)), lod === 0 ? 7 : 4, { color: 0xf0e6da, caps: true }));
  mb.box('rubber', -h.b(h.z0), h.r(h.z0) - 0.03, h.z0 - 0.02, h.b(h.z0), h.r(h.z0) + 0.055, h.z0 + 0.07, { color: 0xf0e6da });
  // The tip is decked over.
  const [t0, t1] = [3.9, 4.24].map((z) => [h.b(z) - 0.015, h.r(z) + 0.004, z]);
  mb.face(OWN, [[-t0[0], t0[1], t0[2]], [-t1[0], t1[1], t1[2]], t1, t0], { color: 0xa84a3a });
  mb.face(OWN, [[-t0[0], t0[1] - 0.05, t0[2]], [-t0[0], t0[1], t0[2]], t0, [t0[0], t0[1] - 0.05, t0[2]]], { color: 0x8d4034, ao: 0.8 });
  // Board for the motor.
  mb.box(TIMBER, -0.17, 0.6, h.z0 - 0.045, 0.17, 0.99, h.z0 - 0.0005, { color: 0x8d8172, faces: 'xXyYZz' });
  // Boards across, and the pole that is lashed on ahead of them.
  for (const [z, wide, color] of [[2.35, 0.3, GREY_WOOD], [1.55, 0.2, 0x9c8d76], [-2.95, 0.24, GREY_WOOD]]) thwart(mb, h, z, wide, 0.07, 0.035, color, 0.045);
  const [px, py] = [h.b(POLE.z) + POLE.over, h.r(POLE.z) + 0.105];
  bamboo(mb, [-px, py - 0.01, POLE.z - 0.03], [px, py + 0.01, POLE.z + 0.03], 0.043, lod);
  if (lod > 0) return;
  // Raised covers on the floor.
  for (const [x, z] of lids) roundedBox(mb, OWN, x - 0.12, DECK(z) - 0.01, z - 0.3, x + 0.12, DECK(z) + 0.075, z + 0.3, 0.02, { color: lid, ao: 0.85 });
  both(mb, (_mb, s) => {
    ribs(mb, h, DECK, [-3.6, -2.35, -1.6, -0.85, -0.1, 0.65, 1.2, 1.95], { thick: 0.05, deep: 0.022, wide: 0.085, drop: 0.05, material: OWN, color: rib });
    // Openings through which water runs off.
    const drains = [-2.5, -0.85, 0.75];
    for (const z of drains) mb.within(h.side.place(0.19, z, 0.003), () => {
      const lens = (a, b, n, lift) => Array.from({ length: n }, (_, i) => { const w = (i / n) * 2 * PI; return [b * Math.sin(w) * (1 - 0.35 * Math.abs(Math.cos(w))), a * Math.cos(w), lift]; });
      mb.face(OWN, lens(0.115, 0.034, 10, 0).reverse(), { color: 0xc9d3cf });
      mb.face(OWN, lens(0.085, 0.017, 6, 0.0025).reverse(), { color: 0x2b2f2e, ao: 0.6 });
    });
    // Where the number was, painted over; a mended place, another one worn bare by the sand.
    const stain = (color, ring, lift = 0.003) => h.side.trim(mb, OWN, [ring], qs, zs, { lift, color, tint: worn });
    stain(0xc6bca6, [[0.075, n0], [0.235, n0], [0.235, n1], [0.075, n1]]);
    stain(0xa79f8c, s > 0 ? [[0.42, -2.1], [0.55, -2.2], [0.62, -1.85], [0.57, -1.4], [0.44, -1.45]] : [[0.4, 0.3], [0.52, 0.2], [0.6, 0.55], [0.5, 1.1], [0.42, 0.9]]);
    stain(0x9a8f7e, s > 0 ? [[0.53, 0.7], [0.64, 0.5], [0.69, 1.1], [0.6, 1.6], [0.52, 1.4]] : [[0.5, -3.2], [0.64, -3.3], [0.69, -2.4], [0.56, -2.2]]);
    // Scrapes from the sand and from other boats, chips below the rail.
    const rng = new Rng('boat/wear', n0, s);
    for (let i = 0; i < 7; i++) {
      const [q, z, long, down] = [[0.39, 0.417, 0.444, 0.471, 0.498, 0.07, 0.258][i], rng.range(-3.8, 1.3), rng.range(0.25, 1.1), rng.range(-0.009, 0.009)];
      h.side.line(mb, OWN, steps(0, 1, 3).map((t) => [q + down * t + 0.002 * Math.sin(9 * t + i), z + long * t]), rng.range(0.005, 0.016), { lift: 0.008, color: i % 3 ? 0xa79c8e : 0x6b5a50 });
    }
    for (let i = 0; i < 6; i++) {
      const [q, z, a, b] = [rng.range(0.08, 0.26), rng.range(-3.9, 2.7), rng.range(0.012, 0.028), rng.range(0.03, 0.08)];
      if (drains.every((d) => Math.abs(z - d) > 0.25)) stain(i % 2 ? 0xada392 : 0x7c6c60, [[q - a, z], [q, z - b], [q + a, z - 0.3 * b], [q + 0.6 * a, z + b]], 0.0055);
    }
    for (const [z, hang] of [[-3.5, 0.3], [-1.6, 0], [1.2, 0.22], [POLE.z, 0], [3.2, 0]]) {
      const at = [h.b(z) - 0.02, h.r(z) + 0.02, z];
      lashing(mb, z === POLE.z ? add(at, [0, 0.03, 0.05]) : at, z === POLE.z ? 0.095 : 0.058, z > 2 ? ROPE : YELLOW_ROPE, s > 0 ? hang : hang * 0.7);
    }
  });
  coil(mb, [0.1, h.r(2.35) - 0.07, 2.35], 0.16, 3, YELLOW_ROPE, lod);
}
const POLE = { z: 2.75, over: 0.27 };

/** Outboard motor on its board, tilted up. Local z points ahead, the clamp is at the origin. */
function outboard(mb, lod) {
  const near = lod === 0;
  const [dark, pale] = [0x3a4650, 0xb9bdbc];
  if (lod < 2) mb.box(OWN, -0.09, -0.2, 0.0, 0.09, 0.03, 0.045, { color: 0x9b9d9c });
  mb.within(multiply(translation(0, 0.03, -0.09), rotationX(1.12)), () => {
    // Hood, leg, gear case with fin and propeller, tiller.
    if (near) {
      roundedBox(mb, OWN, -0.15, 0.12, -0.24, 0.15, 0.4, 0.16, 0.055, { seg: 2, color: dark });
      roundedBox(mb, OWN, -0.13, 0.02, -0.2, 0.13, 0.13, 0.13, 0.03, { color: pale });
    } else mb.box(OWN, -0.15, 0.03, -0.24, 0.15, 0.4, 0.16, { color: dark });
    mb.box(OWN, -0.045, lod === 2 ? -0.78 : -0.62, -0.12, 0.045, 0.03, 0.05, { color: pale, faces: 'xXYzZ' });
    if (lod === 2) return;
    if (near) mb.box(OWN, -0.095, -0.5, -0.24, 0.095, -0.485, 0.05, { color: pale });
    mb.within(multiply(translation(0, -0.67, -0.06), rotationX(PI / 2)), () => mb.lathe(OWN, near ? [[0, -0.17], [0.03, -0.15], [0.048, -0.04], [0.045, 0.08], [0.02, 0.16], [0, 0.17]] : [[0, -0.17], [0.048, 0], [0, 0.17]], near ? 8 : 4, { color: pale, smooth: true }));
    if (near) {
      mb.box(OWN, -0.007, -0.82, -0.12, 0.007, -0.7, 0.03, { color: pale });
      for (let i = 0; i < 3; i++) mb.within(multiply(translation(0, -0.67, -0.225), multiply(rotationZ((i * 2 * PI) / 3 + 0.3), rotationY(0.5))), () => mb.box(OWN, -0.042, 0.02, -0.004, 0.042, 0.115, 0.004, { color: 0xa9adab }));
      pipe(mb, OWN, [[0, 0.09, 0.12], [0.02, 0.12, 0.32], [0.03, 0.13, 0.55]], 0.017, { segs: 5, color: 0x33383c, caps: true });
      mb.tube('rubber', [[0.029, 0.129, 0.5], [0.032, 0.133, 0.64]], 0.022, 6, { caps: true });
    }
  });
}

/** Can for fuel. */
function can(mb, [x, y, z], color) {
  roundedBox(mb, OWN, x - 0.09, y, z - 0.16, x + 0.09, y + 0.36, z + 0.16, 0.03, { color });
  pipe(mb, OWN, [[x, y + 0.35, z - 0.09], [x, y + 0.41, z - 0.06], [x, y + 0.41, z + 0.04], [x, y + 0.35, z + 0.07]], 0.012, { segs: 5, color });
  mb.cylinder(OWN, x, z + 0.12, y + 0.355, y + 0.395, 0.024, 0.024, 6, { color: 0x24262a, caps: 'top' });
}

const lying = (lie, draw) => (mb, lod) => mb.within(lie, () => draw(mb, lod));

const MOTOR_AT = [0, 0.985, -4.29];
/** With its net aboard; the motor has been taken home. */
const laden = lying(GLASS_LIE, (mb, lod) => {
  glassHull(mb, lod, SCHEMES.green);
  const place = nets(mb, lod, { seed: 3, at: [0, DECK(-1) + 0.1, -1.05], size: [0.72, 1.35, 0.68], colors: [0x4a8f80, 0x6aa79a], ties: 4, long: true, foot: 0.12 });
  if (lod < 2) nets(mb, lod, { seed: 21, at: [0.03, DECK(-3.6) - 0.01, -3.55], size: [0.47, 0.44, 0.44], colors: [0xc2ab5c, 0x9fa765], ties: 2 });
  if (lod === 0) floats(mb, [[0.62, 0.3], [0.8, 0.42], [0.72, 0.62], [0.9, 0.55], [0.5, 0.7], [-0.1, 0.3]].map(([u, v]) => place(u, v, 0.025)), [0xddd8c9, 0xc48d58]);
});
const motorised = lying(GLASS_LIE, (mb, lod) => {
  glassHull(mb, lod, SCHEMES.yellow);
  mb.within(translation(...MOTOR_AT), () => outboard(mb, lod));
  if (lod < 2) can(mb, [0.3, DECK(-3.5), -3.55], 0x9c4a40);
});

// --- the small plank boat --------------------------------------------------------------------------------------------

/** 5.60 by 1.28 m with the pipes on its rails. */
const SKIFF = shell({
  half: [[-2.75, 0.36], [-2, 0.5], [-0.9, 0.6], [0.2, 0.61], [1.1, 0.51], [1.9, 0.33], [2.5, 0.15], [2.85, 0.035]],
  rail: [[-2.75, 0.62], [-1.6, 0.56], [0, 0.56], [1, 0.63], [1.8, 0.76], [2.85, 1.03]],
  keel: [[-2.75, 0.1], [-1.9, 0.02], [-1, 0], [0.5, 0], [1.1, 0.07], [1.7, 0.29], [2.85, 0.94]],
  square: [[-2.75, 2.7], [-0.6, 2.9], [0.6, 2.6], [1.5, 1.9], [2.85, 1.5]],
  flare: 0.16,
});
const SKIFF_LIE = multiply(translation(0, -0.05, 0), multiply(rotationZ(0.1), rotationX(0.012)));
const SOLE = profile([[-2.75, 0.2], [-1, 0.09], [0.6, 0.09], [1.3, 0.22], [2, 0.52], [2.85, 0.98]]);
const SKIFF_Z = [
  [-2.75, -2.4, -1.9, -1.3, -0.65, 0, 0.55, 1, 1.4, 1.8, 2.2, 2.55, 2.85],
  [-2.75, -1.8, -0.4, 1, 1.9, 2.85],
  [-2.75, -1.2, 0.8, 2.85],
];
const STRAKES = [0, 0.15, 0.31, 0.46, 0.66, 1]; // q at the seams between the planks

/** Narrow open boat of planks; every second one is painted. White pipes are lashed on its rails as fenders. */
const skiff = lying(SKIFF_LIE, (mb, lod) => {
  const h = SKIFF;
  const zs = SKIFF_Z[lod];
  const worn = (q, z) => grey(0.87 + 0.13 * wander(3.1 * z, 9 * q));
  const [pale, bare, dark] = [0xffffff, 0xb0a28b, 0x8d7d68];
  const seams = [STRAKES, [0, 0.31, 0.46, 0.66, 1], [0, 0.31, 1]][lod];
  const qs = lod === 0 ? [...STRAKES, 0.56, 0.82].sort((a, b) => a - b) : seams;
  skin(mb, h, seams.slice(1).map((q, i) => {
    const painted = lod === 0 ? i % 2 === 0 && i < 4 : i === 0;
    return [seams[i], q, painted ? ENAMEL : TIMBER, painted ? pale : i === seams.length - 2 ? dark : bare];
  }), zs, qs, worn);
  end(mb, h, h.z0, lod === 2 ? TIMBER : ENAMEL, { color: lod === 2 ? bare : 0xe4e4e4 }, { out: -1, qs });
  if (lod === 2) {
    inside(mb, h, h.r, zs, lod, { thick: 0, deck: 0x7d705e, tint: null, material: TIMBER });
    return;
  }
  end(mb, h, h.z1, TIMBER, { color: bare }, { out: 1, qs });
  inside(mb, h, SOLE, zs, lod, { thick: 0.03, wall: 0x9a8b74, deck: 0x8a7b66, tint: worn, material: TIMBER });
  // Rail: a batten on top of both skins, and across the stern.
  const top = new Sheet((u, z) => [Math.max(0, h.b(z) + 0.012 - 0.06 * u), h.r(z) + 0.012, z], { domain: [0, 1, h.z0, h.z1] });
  both(mb, () => top.grid(mb, TIMBER, [0, 1], zs, { color: 0xbdb09a, back: { color: 0xa39580, depth: 0.03, ao: 0.7 } }));
  mb.box(TIMBER, -0.35, 0.615, h.z0 - 0.012, 0.35, 0.655, h.z0 + 0.05, { color: 0xbdb09a });
  for (const [z, w, color] of [[-2.35, 0.3, 0xb4a68f], [-1.45, 0.16, 0xa6977f], [0.5, 0.16, 0xb4a68f], [1.2, 0.22, 0xa6977f], [1.75, 0.4, 0xb4a68f]]) if (lod === 0 || w > 0.2) thwart(mb, h, z, w, 0.05, 0.025, color, 0.025);
  both(mb, (_mb, s) => {
    const to = s > 0 ? 1.35 : 0.75;
    const pipeZ = lod === 0 ? steps(-2.7, to, 8) : [-2.7, -1, to];
    mb.tube(OWN, railing(h, pipeZ, 0.058, -0.01), 0.041, lod === 0 ? 7 : 4, { color: 0xd3d1c7, caps: lod > 0 });
    if (lod > 0) return;
    // The wider ends of the pipe, open.
    for (const [z, d] of [[-2.7, -1], [to, 1]]) mb.within(multiply(translation(...railing(h, [z], 0.058, -0.01)[0]), rotationX((d * PI) / 2)), () => mb.lathe(OWN, [[0.034, -0.1], [0.048, -0.09], [0.048, 0.01], [0.038, 0.012], [0.036, -0.06], [0, -0.06]], 7, { color: 0xc4c2b8, ao: 0.8 }));
    for (const [z, hang] of [[-2.45, 0.16], [-1.8, 0], [-1, 0.3], [-0.2, 0], [0.6, 0.2]]) lashing(mb, [h.b(z) - 0.015, h.r(z) + 0.04, z], 0.064, YELLOW_ROPE, s > 0 ? hang : hang * 0.6);
    ribs(mb, h, SOLE, [-2.05, -0.95, -0.25, 0.85, 1.45], { thick: 0.03, deep: 0.026, wide: 0.045, drop: 0.03, material: TIMBER, color: 0x9c8c75 });
    lashing(mb, [h.b(2.45) + 0.005, h.r(2.45) - 0.06, 2.45], 0.03, ROPE, s > 0 ? 0.24 : 0);
  });
  const place = nets(mb, lod, { seed: 8, at: [0, 0.3, -0.5], size: [0.5, 0.72, 0.42], colors: [0x3f8a76, 0x67a08c], ties: 3, long: true, foot: 0.2 });
  if (lod === 0) {
    floats(mb, [[-0.62, 0.35], [-0.75, 0.5], [-0.58, 0.62], [-0.85, 0.4]].map(([u, v]) => place(u, v, 0.025)), [0xe6e0cd, 0xddd3b6]);
    coil(mb, [0, h.r(1.75) - 0.05, 1.72], 0.13, 3, 0x7fa0b4, lod);
  }
});

// --- gear on the sand ------------------------------------------------------------------------------------------------

/** A net tied up into a ball, the cords knotted at the top. */
function bundle(mb, lod, { seed, colors, cover = null }) {
  const place = nets(mb, lod, { seed, at: [0, -0.01, 0], size: [NETS.halfX - 0.08, NETS.halfZ - 0.03, NETS.height - 0.03], colors, ties: 3, cover });
  if (lod > 0) return;
  const top = place(0, 0, cover === null ? 0.012 : 0.045);
  mb.within(translation(...top), () => mb.lathe(TIMBER, [[0.02, -0.03], [0.04, 0.005], [0.025, 0.035], [0, 0.04]], 6, { color: YELLOW_ROPE, smooth: true }));
  const up = cover === null ? 0.016 : 0.05;
  const [x, , z] = place(1, 1.05);
  pipe(mb, TIMBER, [top, place(0.3, 0.8, up), place(0.55, 1.15, up), place(0.8, 0.95, up), place(0.95, 1.05, up), [x + 0.03, 0.012, z + 0.07], [x + 0.17, 0.012, z + 0.04], [x + 0.2, 0.012, z - 0.12], [x + 0.08, 0.02, z - 0.1]], 0.011, { segs: 3, curve: 2, color: YELLOW_ROPE });
  if (cover === null) floats(mb, [[0.3, 2.7], [0.45, 2.95], [0.6, 3.3], [0.72, 2.45], [0.66, 5.4], [0.8, 5.05], [0.9, 2.8]].map(([r, w]) => place(r, w, 0.02)), [0xddd8c9, 0xddd8c9, 0xc48d58]);
}
const NETS = { halfX: 0.88, halfZ: 0.72, height: 0.62 };

/** Box with thick walls and a lid that keeps fish on ice, ropes as handles. */
function fishBox(mb, lod) {
  const [body, lid] = [0x4a7899, 0xc4c2b6];
  if (lod === 2) {
    mb.box(OWN, -0.46, 0, -0.29, 0.46, 0.43, 0.29, { color: body, faces: 'xXzZ' });
    return void mb.box(OWN, -0.48, 0.43, -0.31, 0.48, 0.52, 0.31, { color: lid, faces: 'xXyzZ' });
  }
  if (lod === 1) {
    mb.box(OWN, -0.46, 0, -0.29, 0.46, 0.43, 0.29, { color: body, faces: 'xXzZ' });
    return void mb.box(OWN, -0.48, 0.42, -0.31, 0.48, 0.52, 0.31, { color: lid });
  }
  roundedBox(mb, OWN, -0.46, -0.02, -0.29, 0.46, 0.425, 0.29, 0.035, { color: body, aoBottom: 0.6 });
  roundedBox(mb, OWN, -0.48, 0.42, -0.31, 0.48, 0.52, 0.31, 0.03, { color: lid });
  for (const z of [-0.29, 0.29]) for (const x of [-0.24, 0, 0.24]) mb.box(OWN, x - 0.03, 0.05, z > 0 ? z - 0.01 : z - 0.012, x + 0.03, 0.37, z > 0 ? z + 0.012 : z + 0.01, { color: body, faces: z > 0 ? 'xXyYz' : 'xXyYZ' });
  for (const s of [-1, 1]) {
    pipe(mb, TIMBER, [[s * 0.455, 0.34, -0.1], [s * 0.5, 0.25, -0.07], [s * 0.505, 0.23, 0.05], [s * 0.455, 0.34, 0.1]], 0.012, { segs: 5, curve: 1, color: ROPE });
    mb.box('metal_bare', s * 0.25 - 0.03, 0.36, 0.312, s * 0.25 + 0.03, 0.47, 0.32, { color: 0xa9aaa6 });
  }
  mb.within(multiply(translation(-0.35, 0.05, 0.288), rotationX(PI / 2)), () => mb.lathe('rubber', [[0.024, 0], [0.024, 0.025], [0, 0.028]], 7, {}));
}

/** Stake in the sand, its rope, and an anchor of four bent iron bars. */
function anchor(mb, lod) {
  const iron = 0x6b4a38;
  mb.tube(TIMBER, [[-0.62, -0.1, -0.2], [-0.585, 0.5, -0.225]], [0.03, 0.034], [7, 4, 3][lod], { color: 0x8b7a62, caps: true });
  const shank = [[0.3, 0.055, 0.02], [0.72, 0.05, 0.2]];
  mb.tube('metal_painted', shank, 0.016, [6, 4, 3][lod], { color: iron, caps: lod === 0 });
  if (lod === 2) return void mb.box('metal_painted', 0.62, 0, 0.02, 0.76, 0.2, 0.32, { color: iron, faces: 'xXyzZ' });
  for (let i = 0; i < 4; i++) {
    const w = i * (PI / 2) + 0.6;
    const bar = [[0, 0, 0], [0.12, 0, 0.03], [0.165, 0, -0.04], [0.17, 0, -0.12]].map(([a, , b]) => {
      const [u, v] = [a * Math.cos(w), a * Math.sin(w)];
      return [0.72 + b * 0.92 - v * 0.39, Math.max(0.012, 0.05 + u), 0.2 + b * 0.39 + v * 0.92];
    });
    mb.tube('metal_painted', lod === 0 ? bar : [bar[0], bar[3]], 0.012, lod === 0 ? 5 : 3, { color: iron, caps: lod === 0 });
  }
  const rope = [[-0.59, 0.36, -0.22], [-0.5, 0.05, -0.13], [-0.4, 0.013, 0.02], [-0.2, 0.013, 0.12], [0.02, 0.013, 0.05], [0.18, 0.013, -0.06], [0.3, 0.05, 0.02]];
  pipe(mb, TIMBER, rope, 0.012, { segs: 4, curve: lod === 0 ? 3 : 0, color: 0x8fa9a0 });
  if (lod > 0) return void mb.within(translation(-0.12, 0, -0.32), () => coil(mb, [0, 0, 0], 0.2, 3, 0x8fa9a0, lod));
  coil(mb, [-0.12, 0, -0.32], 0.2, 4, 0x8fa9a0, lod);
  lashing(mb, [-0.592, 0.37, -0.222], 0.042, 0x8fa9a0);
}

/** Two bamboo poles and two oars side by side, their ends on a block of wood. */
function oars(mb, lod) {
  const rise = (z, r) => r + 0.125 * smooth((z + 2.2) / 4.4);
  bamboo(mb, [-0.13, 0.03, -2.22], [-0.09, rise(2.2, 0.03), 2.24], 0.027, lod);
  bamboo(mb, [0.02, 0.03, -2.05], [-0.01, rise(1.9, 0.03), 2.12], 0.024, lod, 0xb7a47a);
  mb.box(TIMBER, -0.3, -0.03, 1.42, 0.34, 0.105, 1.56, { color: 0x8f806b, faces: lod === 2 ? 'xXyzZ' : 'xXyzZY' });
  for (const [x, z, yaw, color] of [[0.17, 0.55, 0.05, GREY_WOOD], [0.29, 0.35, -0.04, 0x9a8a72]]) {
    // A plank of 1.8 m by 7 cm that is cut thin where the hands hold it.
    mb.within(multiply(translation(x, 0.085, z), multiply(rotationY(yaw), rotationX(-0.062))), () => {
      if (lod > 0) return void mb.box(TIMBER, -0.03, -0.012, -0.9, 0.03, 0.012, 0.9, { color, faces: 'xXyzZ' });
      const outline = [[0.033, -0.9], [0.035, -0.35], [0.021, -0.05], [0.019, 0.86], [0.027, 0.9]];
      const ring = [...outline, ...outline.map(([a, b]) => [-a, b]).reverse()];
      mb.prism(TIMBER, ring, -0.0125, 0.0125, { caps: 'both', color });
    });
  }
}

// --- what the street worker needs ------------------------------------------------------------------------------------

/** name -> (mb, lod) => void, like the entries of DRAW in props.js */
export const BOAT_MODELS = {
  street_boat: laden,
  street_boat_motor: motorised,
  street_boat_small: skiff,
  street_nets: (mb, lod) => bundle(mb, lod, { seed: 5, colors: [0x55909a, 0x86b3a8] }),
  street_nets_covered: (mb, lod) => bundle(mb, lod, { seed: 12, colors: [0x4f7f78, 0x8f9a6a], cover: 0x5a7596 }),
  street_fish_box: fishBox,
  street_anchor: anchor,
  street_oars: oars,
};

/** The material of each that takes the colour of a copy, for PAINTED in props.js. */
export const BOAT_PAINT = { street_boat: GELCOAT, street_boat_motor: GELCOAT, street_boat_small: ENAMEL };

/** Colours for copies: red, orange-red, sea blue, red-brown as photographed; the small ones weathered white, dull red, grey-blue. */
export const BOAT_TINTS = { street_boat: [0xa34a3d, 0xb0674a, 0x5a959f, 0x7a5345], street_boat_small: [0xd9d4c6, 0xa4574a, 0x7f97a3] };
BOAT_TINTS.street_boat_motor = BOAT_TINTS.street_boat;

/**
 * What is solid of a hull that lies as `lie` says: pieces between `cuts` with the outline of its rail and of what is lashed to
 * that, which stands out by `out` and up by `up`. Where the bow hangs over, a piece begins at the height of the keel.
 */
function alongHull(tag, h, cuts, lie, [out, up]) {
  const [x0, y0] = [lie[3], lie[7]];
  const side = (x, z) => [lie[0] * x + lie[1] * h.r(z) + lie[2] * z + x0, z];
  return cuts.slice(1).map((zb, i) => {
    const za = cuts[i];
    const ring = [side(h.b(za) + out, za), side(-h.b(za) - out, za), side(-h.b(zb) - out, zb), side(h.b(zb) + out, zb)];
    const under = Math.min(h.k(za), h.k(zb)) + y0;
    return { tag, x: 0, z: (za + zb) / 2, ring, height: Math.max(h.r(za), h.r(zb)) + y0 + up, ...(under > 0.15 ? { from: under } : {}) };
  });
}

const teppa = alongHull('prop:boat', TEPPA, [-4.29, -3.5, -2.3, -1.15, 0, 0.95, 1.65, 2.3, 2.95, 3.6, 4.26], GLASS_LIE, [0.03, 0.07]);
const POLE_Y = TEPPA.r(POLE.z) + 0.105 - 0.06;
const pole = { ...rect('prop:boat', -0.075 * POLE_Y, POLE.z, TEPPA.b(POLE.z) + POLE.over - 0.01, 0.055, POLE_Y + 0.12), from: POLE_Y - 0.12 };
const motor = { ...rect('prop:boat', -0.07, -4.69, 0.13, 0.45, 1.32), from: 0.62 };

/** What a walker meets of each, in its own frame: half its width and depth, height, solids for scenes.js. Low things have none. */
export const BOATS = Object.freeze({
  street_boat: { halfX: 1, halfZ: 4.3, height: 1.52, solids: [...teppa, pole] },
  street_boat_motor: { halfX: 1, halfZ: 5.15, height: 1.52, solids: [...teppa, pole, motor] },
  street_boat_small: { halfX: 0.72, halfZ: 2.9, height: 1, solids: alongHull('prop:boat_small', SKIFF, [-2.76, -1.9, -0.9, 0.1, 0.8, 1.5, 2.17, 2.85], SKIFF_LIE, [0.045, 0.1]) },
  street_nets: { ...NETS, solids: [disc('prop:nets', -0.17, 0, 0.52, 0.5), disc('prop:nets', 0.17, 0, 0.52, 0.5)] },
  street_nets_covered: { ...NETS, solids: [disc('prop:nets', -0.17, 0, 0.52, 0.5), disc('prop:nets', 0.17, 0, 0.52, 0.5)] },
  street_fish_box: { halfX: 0.5, halfZ: 0.32, height: 0.52, solids: [rect('prop:fish_box', 0, 0, 0.47, 0.3, 0.52)] },
  street_anchor: { halfX: 0.9, halfZ: 0.56, height: 0.5, solids: [disc('prop:stake', -0.59, -0.22, 0.04, 0.5)] },
  street_oars: { halfX: 0.36, halfZ: 2.26, height: 0.2, solids: [] },
});
