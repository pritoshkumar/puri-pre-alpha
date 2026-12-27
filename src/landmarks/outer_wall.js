// The outer wall of the precinct, Meghanada Pacheri, after photographs of 2016 to 2026 (docs/references/landmarks.md): squared stone of
// many dark colours with thin light joints, a limewashed band with a stained cornice at its foot, battlements that are all of one form.
// The side towards the court is modelled.

import { withWinding } from '../shared/polygon.js';
import { Rng } from '../shared/rng.js';
import { roofLion } from './beasts.js';
import { PRECINCT } from './facts.js';
import { CLEAN, dist, joint, lerp, mix, moulded, offsetLine, range, skin, STONES } from './geom.js';
import { LIME, plate, tintFor, WASHED } from './ornament.js';
import { grain, limeWear, stoneWear } from './wear.js';

const STONE = 'stone_khondalite';

/**
 * Colours of the blocks. Two photographs of September 2026, compared with the limewash above: one dark brown of varying lightness, and few
 * blocks of another hue. The texture varies as well: beside photographs the wall was too restless, so the differences are half of what was
 * read off single blocks. share: how often a kind occurs where the wall is dark and where it is light,
 * for the kinds lie in patches some metres wide. pairs: two of the kind often lie side by side; they are drawn as one piece.
 */
const BLOCKS = Object.freeze([
  { color: 0x332c29, share: [17, 5] }, // darkest
  { color: 0x38302c, share: [25, 9], pairs: true },
  { color: 0x3e3531, share: [25, 17], pairs: true },
  { color: 0x443a35, share: [14, 21], pairs: true },
  { color: 0x4b413a, share: [7, 18], pairs: true },
  { color: 0x4e4034, share: [3, 12] }, // ochre
  { color: 0x45352e, share: [6, 7] }, // red-brown
  { color: 0x534942, share: [3, 11] },
].map((b) => Object.freeze({ ...b, tint: tintFor(STONE, b.color) })));
/** What all of them together look like from afar, joints and dirt included. */
const FAR = tintFor(STONE, 0x463c37);
const JOINT = tintFor('plaster', 0x483e39); // a little lighter than the stone, not more
const GAP = 0.01; // m, width of a joint
const COURSES = 14; // between the foot and the band: 32 cm each on average, seen are 25 to 37 cm
const WASH = WASHED.color;

/** Heights of the parts above the road. */
const FOOT = 1.0; // from here up the wall is built block by block
const { wallLow: WALK, limewashFrom: BAND, wallHigh: TOP, merlon: HEAD } = PRECINCT;
const SILL = TOP - HEAD;

/**
 * Stretch of the wall between two gates.
 * @param {Array<[number, number]>} line its outer face, the street on the left hand of someone who follows it
 * @param {Array<[number, number]>} [seats] places where a small painted lion sits on the wall instead of a merlon
 */
export function outerWall(work, line, level, seats = []) {
  const { lod, mb } = work;
  const y = level.road;
  const key = `outer-wall-${line[0].map(Math.round)}`;
  const open = { closed: false };
  if (lod === 0) {
    skin(mb, STONE, moulded(line, [[0.16, -0.4, 0.4, 1], [0.16, 0.42, 0.9, 0.55], [0.06, 0.53, 0.7, 0.7], [0.06, FOOT - 0.06, 0.9, 0.6], [-0.02, FOOT, 0.6, 0.9]], { ...open, y }), { ...open, color: FAR, scale: 0.8, wear: stoneWear(key, { column: 2.4, ochre: 0 }) });
    masonry(mb, line, y, key);
  } else skin(mb, STONE, moulded(line, [[0.12, -0.4, 0.5, 0.9], [0.12, 0.55, 0.85, 0.5], [0, 0.7, 0.8, 0.6], [0, 1.8, 1, 0.1], [0, BAND, 0.85, 0.5]], { ...open, y }), { ...open, color: FAR, scale: 0.8, wear: stoneWear(key, { column: lod === 1 ? 4 : Infinity, patch: 0.3, ochre: 0 }) });
  band(mb, line, y, key, lod);
  if (lod === 0) growth(mb, line, y, key);

  // Seen from the court: the back of the wall, the walk on top of it, the back of the parapet.
  const lime = limeWear(key, { column: [2.4, 5, Infinity][lod] });
  const white = { ...open, color: LIME.old, wear: lime };
  const back = offsetLine(line, -PRECINCT.wallThickness, false);
  const rear = offsetLine(line, -PRECINCT.parapet, false);
  const between = (p, q) => [withWinding([...p, ...q.slice().reverse()])];
  const behind = (l) => l.slice().reverse();
  skin(mb, LIME.material, moulded(behind(back), [[0, level.court, 0.6, 0.8], [0, y + WALK, 1, 0.5]], open), white);
  mb.cap(LIME.material, between(rear, back), y + WALK, { color: LIME.old, ao: 0.9 });
  skin(mb, LIME.material, moulded(behind(rear), [[0, y + WALK, 0.6, 0.6], [0, y + SILL, 1, 0.4]], open), white);
  if (lod < 2) {
    mb.cap(LIME.material, between(line, rear), y + SILL, { color: LIME.old, ao: 0.75 });
    battlements(mb, line, y + SILL, key, lod, seats);
  } else {
    // Seen from afar the battlements merge into a band as high as they cover on average.
    const crest = y + SILL + 0.86 * HEAD;
    mb.walls('temple_limewash', line, y + SILL, crest, { ...open, color: WASH });
    mb.walls('temple_limewash', behind(rear), y + SILL, crest, { ...open, color: WASH });
    mb.cap('temple_limewash', between(line, rear), crest, { color: WASH });
  }
  for (let i = 0; i + 1 < line.length; i++) work.solid('outer-wall', withWinding([line[i], line[i + 1], back[i + 1], back[i]]), level.road, level.road + TOP);
}

/** Outward direction and length of every straight piece of a line, and how far along it begins. */
function* pieces(line) {
  let from = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const [p, q] = [line[i], line[i + 1]];
    const len = dist(p, q);
    const t = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    yield { p, q, len, from, t, out: [t[1], -t[0]] };
    from += len;
  }
}

/**
 * Block by block: light mortar a finger's breadth behind the face, and before it the blocks, each a piece of the stone texture that is one
 * block there as well. The courses rise and fall a little, no two are of the same height.
 */
function masonry(mb, line, y, key) {
  const rng = new Rng(key, 'masonry');
  mb.walls('plaster', offsetLine(line, -0.012, false), y + FOOT - 0.02, y + BAND, { closed: false, color: JOINT, aoBottom: 0.7, aoTop: 0.55 });
  const heights = range(COURSES, () => rng.range(0.26, 0.38));
  const fit = (BAND - FOOT) / heights.reduce((a, b) => a + b, 0);
  const levels = heights.reduce((at, h) => [...at, at.at(-1) + h * fit], [FOOT]);
  const seed = rng.fork('waves').seed;
  const wave = (k, s) => {
    if (k === 0 || k === COURSES) return 0;
    const cell = Math.floor(s / 4.5);
    return 0.028 * (2 * lerp(grain(seed, cell, k), grain(seed, cell + 1, k), s / 4.5 - cell) - 1);
  };
  /** How light the wall is around this place, 0 to 1. */
  const patch = (k, s) => {
    const [i, j] = [Math.floor(s / 3.6), Math.floor(k / 4)];
    const row = (r) => lerp(grain(seed + 9, i, r), grain(seed + 9, i + 1, r), s / 3.6 - i);
    return Math.min(1, Math.max(0, 1.5 * lerp(row(j), row(j + 1), k / 4 - j) - 0.25));
  };
  const mesh = () => ({ positions: [], normals: [], uvs: [], tints: [], indices: [] });
  const [g, mortar] = [mesh(), mesh()];
  for (const { p, len, from, t, out } of pieces(line)) {
    for (let k = 0; k < COURSES; k++) {
      let s = 0;
      while (s < len - 1e-6) {
        const light = patch(k, from + s);
        const kind = rng.weighted(BLOCKS.map((b) => [b, lerp(...b.share, light)]));
        const pair = Boolean(kind.pairs && rng.chance(0.9));
        let long = rng.range(0.38, 0.84) + (pair ? rng.range(0.38, 0.84) : 0);
        if (len - s - long < 0.35) long = len - s;
        const [s0, s1] = [s + (s ? GAP / 2 : 0), s + long - (s + long < len - 1e-6 ? GAP / 2 : 0)];
        const high = levels[k + 1] - levels[k] - GAP;
        const { u0, u1, v0, v1, middle } = piece(rng, pair ? 2 : 1, s1 - s0, high);
        // Every block lies a little differently, so that a low sun does not light them alike.
        const [turn, nod] = [rng.range(-0.05, 0.05), rng.range(-0.05, 0.05)];
        const tone = rng.range(0.93, 1.04);
        const base = g.positions.length / 3;
        // From left to right for someone in front of the wall, that is against the direction of the line.
        for (const [at, top, u] of [[s1, 0, u0], [s0, 0, u1], [s0, 1, u1], [s1, 1, u0]]) {
          const h = (top ? levels[k + 1] - GAP / 2 : levels[k] + GAP / 2) + wave(k + top, from + at);
          g.positions.push(p[0] + t[0] * at, y + h, p[1] + t[1] * at);
          const n = Math.hypot(1, turn, nod);
          g.normals.push((out[0] + t[0] * turn) / n, nod / n, (out[1] + t[1] * turn) / n);
          g.uvs.push(u, top ? v1 : v0);
          // Dark under the band, where the rain runs down from its cornice, and at the foot.
          const run = grain(seed + 5, Math.floor((from + at) / 1.1));
          const dirt = Math.max(0, 1 - (BAND - h) / (0.4 + 1.3 * run)) * 0.45 + Math.max(0, 1 - (h - FOOT) / 0.8) * 0.22;
          for (const shift of [16, 8, 0]) g.tints.push(((kind.tint >> shift) & 255) * Math.min(1, tone * (1 - dirt)));
          g.tints.push(255 * (1 - 0.35 * dirt));
        }
        g.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        if (pair) {
          // The joint between the two is a wedge of mortar, wide at one end and closing towards the other.
          const at = lerp(s1, s0, (middle - u0) / (u1 - u0));
          const up = rng.chance(0.5) ? 1 : 0;
          const [wide, thin] = [levels[k + (up ? 0 : 1)], levels[k + up]].map((h, i) => y + h + wave(k + (i ? up : 1 - up), from + at));
          const first = mortar.positions.length / 3;
          for (const [d, h] of up ? [[GAP, wide], [-GAP, wide], [0, thin]] : [[-GAP, wide], [GAP, wide], [0, thin]]) {
            mortar.positions.push(p[0] + t[0] * (at + d) + out[0] * 0.003, h, p[1] + t[1] * (at + d) + out[1] * 0.003);
            mortar.normals.push(out[0], 0, out[1]);
            mortar.uvs.push(at + d, h);
            mortar.tints.push(255, 255, 255, 170);
          }
          mortar.indices.push(first, first + 1, first + 2);
        }
        s += long;
      }
    }
  }
  mb.emit(STONE, g);
  mb.emit('plaster', mortar, { color: JOINT });
}

/** One block of the stone texture or two neighbours, of about the right shape, in metres of the texture; middle: where two of them meet. */
function piece(rng, blocks, long, high) {
  let best = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const course = rng.int(0, STONES.joints.length - 1);
    const joints = STONES.joints[course];
    const first = rng.int(0, joints.length - 1);
    const end = first + blocks;
    const where = (n) => joints[n % joints.length] + STONES.tile * Math.floor(n / joints.length);
    const width = where(end) - joints[first];
    const height = joint(course + 1) - joint(course);
    const stretch = Math.abs(Math.log((width / height) * (high / long)));
    if (!best || stretch < best.stretch) best = { stretch, u0: joints[first] + STONES.edge, u1: joints[first] + width - STONES.edge, middle: where(first + 1), v0: joint(course) + STONES.edge, v1: joint(course + 1) - STONES.edge };
  }
  // Some the other way round.
  return rng.chance(0.5) ? best : { ...best, u0: best.u1, u1: best.u0 };
}

/** The limewashed band: a dark wet cornice at its foot, two fields with a small step between them. The battlements grow out of the upper one. */
function band(mb, line, y, key, lod) {
  const open = { closed: false };
  const parts = lod === 0
    ? [
        [6, [[0, BAND - 0.03, 0.4, 1, 7.4, 0.2], [0.1, BAND + 0.01, 0.6, 1, 7.4, 0.2], [0.11, BAND + 0.08, 0.9, 1, 7.4, 0.3], [0.035, BAND + 0.13, 0.8, 0.75]]],
        [1.8, [[0.035, BAND + 0.13, 0.85, 0.6, CLEAN], [0.035, BAND + 0.53, 1, 0.12]]],
        [6, [[0.035, BAND + 0.53, 1, 0.3, 7.4, 0.2], [0, BAND + 0.55, 0.8, 0.45]]],
        [1.8, [[0, BAND + 0.55, 0.95, 0.35, CLEAN], [0, SILL, 1, 0.1]]],
      ]
    : [[lod === 1 ? 5 : Infinity, [[0, BAND, 0.7, 0.9, 7.4, 0.2], [0.06, BAND, 0.85, 0.7, CLEAN], [0.04, SILL, 1, 0.25, 7.4, 0.2], [0, SILL, 0.9, 0.3]]]];
  for (const [column, profile] of parts) {
    skin(mb, 'temple_limewash', moulded(line, profile, { ...open, y }), { ...open, color: WASH, wander: lod ? 0 : 0.008, wear: limeWear(key, { column, patchy: column < 4 }) });
  }
}

/** Head of a merlon: upright sides, round shoulders, a slight point. */
const ARCH = [[1, 0], [1, 0.68], [0.66, 0.9], [0, 1], [-0.66, 0.9], [-1, 0.68], [-1, 0]];
const ARCH_FAR = [[1, 0], [0.97, 0.76], [0, 1], [-0.97, 0.76], [-1, 0]];
const MERLON = Object.freeze({ pitch: 0.71, gap: 0.06, thickness: 0.3 }); // measured: 0.52 to 0.92 m wide, 0.65 on average, gaps of 5 to 7 cm

/** Battlements, all of one form and nearly of one size, with narrow gaps. About every fifth carries a wheel in low relief on the outside. */
function battlements(mb, line, y, key, lod, seats) {
  const wear = limeWear(`${key}-heads`);
  const { pitch, gap, thickness } = MERLON;
  let n = 0;
  let wheel = 2;
  for (const { p, q, len, t, out } of pieces(line)) {
    const count = Math.round(len / pitch);
    const widths = range(count, (k) => 1 + 0.12 * (2 * grain(wear.seed, n + k) - 1));
    const unit = len / widths.reduce((a, b) => a + b, 0);
    let start = 0;
    for (const w of widths) {
      const noise = (salt) => grain(wear.seed + salt, n);
      const half = (unit * w - gap) / 2;
      const [cx, cz] = mix(p, q, (start + (unit * w) / 2) / len);
      start += unit * w;
      const tall = HEAD * (1 - 0.05 * noise(3));
      const dirt = 0.12 + 1.1 * noise(17) ** 5; // most are clean, a few nearly black
      const outline = (lod ? ARCH_FAR : ARCH).map(([a, b]) => [a * half, b * tall, 0.86 + 0.14 * b, Math.min(1, (0.8 - 0.35 * b) * dirt)]);
      const look = { color: WASH, wear, strip: n, uv: [noise(0) * 3, 2.13], per: 0.25 / HEAD };
      mb.push([-t[0], 0, out[0], cx, 0, 1, 0, y, -t[1], 0, out[1], cz]);
      if (seats.some(([x, z]) => Math.hypot(x - cx, z - cz) <= pitch * 0.53)) {
        if (lod === 0) mb.within([0.48, 0, 0, 0, 0, 0.48, 0, 0, 0, 0, 0.48, -0.16], () => roofLion(mb));
      } else if (lod) {
        // A card that is seen from both sides stands for the stone.
        plate(mb, 'temple_limewash', outline, -thickness / 2, look);
        plate(mb, 'temple_limewash', outline, -thickness / 2, { ...look, back: true });
      } else {
        plate(mb, 'temple_limewash', outline, 0, look);
        plate(mb, 'temple_limewash', outline, -thickness, { ...look, back: true });
        for (let e = 0; e + 1 < outline.length; e++) {
          const [[ax, ay], [bx, by]] = [outline[e], outline[e + 1]];
          const upright = e === 0 || e === outline.length - 2;
          mb.quad('temple_limewash', [ax, ay, 0], [ax, ay, -thickness], [bx, by, -thickness], [bx, by, 0], { color: upright ? 0x8d9094 : 0xc4ccd8, ao: upright ? 0.35 : 0.9, uvOrigin: [noise(0) * 3, 2.14] });
        }
        if (n === wheel) {
          wheelRelief(mb, half);
          wheel += 3 + Math.floor(5 * noise(29));
        }
      }
      mb.pop();
      n++;
    }
  }
}

/** Wheel with eight spokes on the face of a merlon, z = 0. Drawn in the colour of its shadows. */
function wheelRelief(mb, half) {
  const [r, cy] = [Math.min(0.235, half - 0.05), 0.42];
  const look = { color: 0xa4adb8, uvOrigin: [0.4, 2.15] };
  const at = (a, k) => [Math.cos(a) * r * k, cy + Math.sin(a) * r * k, 0.006];
  for (let k = 0; k < 8; k++) {
    const [a, b] = [(k * Math.PI) / 4, ((k + 1) * Math.PI) / 4];
    mb.quad('temple_limewash', at(a, 1), at(b, 1), at(b, 0.78), at(a, 0.78), look);
    if (k < 4) mb.quad('temple_limewash', ...[[-0.06, -1], [0.06, -1], [0.06, 1], [-0.06, 1]].map(([across, along]) => {
      const [c, s] = [Math.cos(a + 0.39), Math.sin(a + 0.39)];
      return [(c * along * 0.8 - s * across) * r, cy + (s * along * 0.8 + c * across) * r, 0.005];
    }).reverse(), look);
  }
}

/** Small plants that have taken root in the band, one every six or seven metres, and the dark stain below each. */
function growth(mb, line, y, key) {
  const rng = new Rng(key, 'growth');
  const leaves = { positions: [], normals: [], uvs: [], tints: [], indices: [] };
  for (const { p, len, t, out } of pieces(line)) {
    for (let s = rng.range(1, 8); s < len - 1; s += rng.range(2, 11)) {
      const foot = y + BAND + rng.pick([0.5, 0.52, 0.2, 0.12]);
      const [x, z] = [p[0] + t[0] * s + out[0] * 0.03, p[1] + t[1] * s + out[1] * 0.03];
      const size = rng.range(0.14, 0.3);
      const point = (across, up, proud) => [x - t[0] * across + out[0] * proud, up, z - t[1] * across + out[1] * proud];
      const run = Math.min(foot - y - BAND + 0.02, rng.range(0.15, 0.6));
      mb.face('temple_limewash', [point(-size * 0.12, foot - run, 0.011), point(size * 0.2, foot - run * 0.8, 0.011), point(size * 0.55, foot + 0.02, 0.011), point(-size * 0.6, foot + 0.03, 0.011)], { color: 0x7d8273, uvOrigin: [s, 2.14], ao: 0.9 });
      for (let k = 0; k < 6; k++) {
        // Blades that spread from one root, longest in the middle.
        const base = leaves.positions.length / 3;
        const a = (k - 2.5) * 0.5 + rng.range(-0.2, 0.2);
        const long = size * (1.15 - 0.3 * Math.abs(a)) * rng.range(0.75, 1.1);
        const [c, d] = [Math.cos(a), Math.sin(a)];
        for (const [across, up, tone] of [[-0.17, 0.35, 150], [0.17, 0.35, 170], [0, 1, 230], [0, 0, 120]]) {
          leaves.positions.push(...point((d * up + c * across) * long, foot - 0.03 + (c * up - d * across) * long, 0.012 + up * long * (0.3 + 0.12 * (k % 3))));
          leaves.normals.push(out[0] * 0.8, 0.6, out[1] * 0.8);
          leaves.uvs.push(across * 0.1, up * 0.3 + k);
          leaves.tints.push(tone, tone, tone * 0.9, 150 + 90 * up);
        }
        leaves.indices.push(base + 3, base + 1, base + 2, base + 3, base + 2, base);
      }
    }
  }
  if (leaves.indices.length) mb.emit('leaf', leaves, { color: 0x7f8c58 });
}
