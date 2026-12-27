// What lies loose on the ground or has happened to it, as cut-out cards: a fringe of sand and one of gravel that thin out
// sideways, cracks open and sealed, crazed tarmac, drips of oil, places where paint has come off a kerb stone, the print of a
// foot, and leaves, petals, scraps of paper, plastic bags, straw, coconut husks, leaf plates and cow dung. The ground builder lays them a few
// millimetres above the surface, so that one kind of ground ends in another without a clean line.
//
// All strips run along u and repeat after 2 m. Everything is MODELLED; there is no print on the paper.

import { Rng } from '../shared/rng.js';
import { blade, leaf } from './draw.js';
import { blur, cells, clamp01, fbm, grain, noise, perId, smooth } from './fields.js';
import { rgb } from './surface.js';

const TAU = Math.PI * 2;

/** Single small things, four of which share one place on the sheet. */
const BITS = [['leaf', 'ball', 'cup', 'pouch'], ['leaf', 'scrap', 'pouch', 'twig']];

/**
 * Where things are, in metres of u and v.
 *   sand, gravel  strips: closed at v0, single grains at v1
 *   crack, seam   lines along u around the middle v, `half` wide at most. The seam is a crack that somebody has sealed
 *   things        cards of their own: middle (u, v), half size, and what they show, a `bit` one of several `shape`s; `craze` is
 *                 meant to be laid about four times as large as it is here; the arris of a `flake` runs along u through its middle;
 *                 a `foot` is a left one with its toes towards +u
 */
export const GRIT = Object.freeze({
  sand: Object.freeze({ v0: 0.02, v1: 0.47 }),
  gravel: Object.freeze({ v0: 0.52, v1: 0.86 }),
  crack: Object.freeze({ v: 0.975, half: 0.085 }),
  seam: Object.freeze({ v: 1.155, half: 0.07 }),
  things: Object.freeze([
    ['leaves', 'leaves', 'foot', 'petals', 'straw', 'paper', 'flake', 'chips'],
    ['craze', 'craze', 'bag', 'oil', 'oil', 'dung', 0, 1],
    ['husk', 'flake', 'plate', 'paper', 'wrapper', 'chips', 'petals', 'bag'],
  ].flatMap((row, j) => row.flatMap((what, i) => {
    const [u, v] = [0.125 + 0.25 * i, 1.36 + 0.24 * j];
    if (!(what in BITS)) return [Object.freeze({ what, u, v, half: 0.12 })];
    return BITS[what].map((shape, k) => Object.freeze({ what: 'bit', shape, u: u + (k % 2 ? 0.0625 : -0.0625), v: v + (k > 1 ? 0.06 : -0.06), half: 0.055 }));
  }))),
});

/** Mean colour of the soil (`earth`) and of the sand on these cards, so that one runs into the other. */
export const SOIL = 0x998c78;
const SAND = rgb(SOIL);

export const litterRecipes = {
  grit(s) {
    const { n, count, V, height } = s;
    s.alpha = new Float32Array(count);
    s.fill(SAND, 0.95);
    fringes(s);
    lines(s);
    const rng = new Rng('grit/things');
    const M = 1 / s.du;
    for (const { what, shape = what, u, v } of GRIT.things) DRAW[shape](s, rng, u * M, (v / V) * n, M);
    bleed(s);
    for (let i = 0; i < count; i++) if (s.alpha[i] < 0.02) height[i] = 0;
    return { occlusion: 0.35 };
  },
};

/** Sand and gravel: dense on one side, single grains on the other. */
function fringes(s) {
  const { n, U, V, height, alpha, rough } = s;
  const clump = fbm(n, 5, 7, 4, 'grit/clump', 0.55);
  const drift = fbm(n, 14, 22, 4, 'grit/drift', 0.62);
  const speck = grain(n, 'grit/speck');
  const fine = cells(n, 300, 300, U, V, 'grit/fine', 0.95);
  const fineTone = perId(fine.count, 'grit/fine-tone');
  const mid = cells(n, 120, 120, U, V, 'grit/mid', 0.95);
  const midTone = perId(mid.count, 'grit/mid-tone');
  const midKind = perId(mid.count, 'grit/mid-kind');
  const big = cells(n, 46, 46, U, V, 'grit/big', 0.95);
  const bigTone = perId(big.count, 'grit/big-tone');
  const bigKind = perId(big.count, 'grit/big-kind');
  const stones = [0x8d8475, 0x746b5e, 0xa39a88, 0x8a6a56, 0xaaa08b, 0x6b6660, 0x857c6e].map(rgb);
  const { sand, gravel } = GRIT;
  const soft = 0.7 * s.du;
  for (let y = 0, i = 0; y < n; y++) {
    let v = ((y + 0.5) / n) * V;
    if (v > V - 0.03) v -= V; // the closed side goes on below v = 0
    const inSand = v < 0.49;
    if (!inSand && v >= 0.885) {
      i += n;
      continue;
    }
    const band = inSand ? sand : gravel;
    const t = clamp01((v - band.v0) / (band.v1 - band.v0)); // 0 closed .. 1 open
    for (let x = 0; x < n; x++, i++) {
      const uneven = clump[i] * 0.75 + drift[i] * 0.5;
      if (inSand) {
        // Share of the ground that is covered: tongues and islands, then single grains.
        const cover = clamp01(1.12 - t * 1.6 + uneven * smooth(0, 0.3, t) * 1.45);
        const id = fine.id[i];
        const film = smooth(0.5, 0.72, cover + 0.12 * speck[i]);
        const grains = fineTone[id] < cover * 1.15 * (1 - t * 0.35) ? smooth(0.0036 + soft, 0.0036 - soft, fine.f1[i]) : 0;
        const m = mid.id[i];
        const pebble = midTone[m] < 0.02 + 0.1 * cover * (1 - t) + 0.05 * smooth(1, 0.5, t) ? smooth(0.0052 + soft, 0.0052 - soft, mid.f1[i]) : 0;
        alpha[i] = t >= 1 ? 0 : Math.max(film, grains, pebble);
        const k = 0.86 + 0.24 * fineTone[(id * 7 + 3) % fine.count] + 0.1 * speck[i] + 0.08 * drift[i];
        s.set(i, SAND, k);
        if (pebble > 0.3) s.mix(i, stones[Math.floor(midKind[m] * stones.length)], pebble * 0.85);
        height[i] = 0.0005 + 0.0012 * film + grains * 0.0012 + pebble * 0.003;
        rough[i] = 0.96;
        continue;
      }
      // Gravel in its own dust: stones of 8 to 30 mm between smaller ones.
      const cover = clamp01(1.05 - t * 1.5 + uneven * 0.9);
      let a = smooth(0.62, 0.84, cover + 0.1 * speck[i]) * 0.98;
      s.set(i, SAND, 0.78 + 0.16 * fineTone[fine.id[i]] + 0.08 * speck[i]);
      let h = a * 0.001;
      const place = (c, tone, kind, radius, share) => {
        const id = c.id[i];
        if (tone[id] > cover * share) return;
        // Broken, not round: longer one way than the other, with a flat top that slopes and steep sides.
        const turn = kind[(id * 5 + 1) % c.count] * TAU;
        const [p, q] = [c.dx[i] * Math.cos(turn) + c.dy[i] * Math.sin(turn), c.dy[i] * Math.cos(turn) - c.dx[i] * Math.sin(turn)];
        const r = radius * (0.6 + 0.4 * kind[(id * 3 + 2) % c.count]);
        const d = Math.max(Math.abs(p) * 0.8, Math.abs(q) * 1.12, Math.abs(p + q) * 0.68, Math.abs(p - 0.7 * q) * 0.86);
        const stone = smooth(r + soft, r - soft, d);
        if (stone <= 0) return;
        const z = 0.001 + r * (0.5 * smooth(1, 0.62, d / r) + 0.18 + (0.22 * p) / r);
        if (h > z) return;
        s.mix(i, stones[Math.floor(kind[id] * stones.length)], stone * 0.95);
        s.shade(i, 0.84 + 0.26 * tone[(id * 7 + 5) % c.count] + 0.06 * speck[i]);
        h = z;
        a = Math.max(a, stone);
      };
      place(fine, fineTone, fineTone, 0.0033, 0.8);
      place(mid, midTone, midKind, 0.0085, 0.75);
      place(big, bigTone, bigKind, 0.018, 0.42);
      alpha[i] = t >= 1 ? 0 : a;
      height[i] = h;
      rough[i] = 0.93;
    }
  }
}

/** Where the pieces of the crack begin and end, and how far each lies from the middle. A crack is never one line. */
const PIECES = [[-0.03, 0.66, 0.012], [0.58, 1.02, -0.02], [0.97, 1.36, 0.022], [1.3, 1.99, -0.008]];

/** A crack in pieces, with short branches and sand in part of it; and one that was sealed with bitumen. Both run along u. */
function lines(s) {
  const { n, V, alpha, height, rough } = s;
  const M = 1 / s.du;
  const bend = noise(n, 5, 1, 'grit/bend');
  const bend2 = noise(n, 17, 1, 'grit/bend2');
  const bend3 = noise(n, 61, 1, 'grit/bend3');
  const wide = noise(n, 9, 1, 'grit/wide');
  const fill = noise(n, 13, 1, 'grit/fill');
  const dark = rgb(0x37322b);
  const sandy = rgb(0x7f705a);
  const mark = (x, y, a, color, h, r = 0.92, k = 1) => {
    const i = (((Math.round(y) % n) + n) % n) * n + (((Math.round(x) % n) + n) % n);
    if (a <= alpha[i]) return;
    alpha[i] = a;
    s.set(i, color, k);
    height[i] = h;
    rough[i] = r;
  };
  const rng = new Rng('grit/branches');
  for (const [from, to, off] of PIECES) {
    const middle = (x) => {
      const q = ((x % n) + n) % n;
      return GRIT.crack.v + off + 0.034 * bend[q] + 0.014 * bend2[q] + 0.006 * bend3[q];
    };
    const [x0, x1] = [Math.round(from * M), Math.round(to * M)];
    for (let x = x0; x <= x1; x++) {
      const q = ((x % n) + n) % n;
      const y = (middle(x) / V) * n;
      const thin = smooth(0, 0.16, Math.min(x - x0, x1 - x) * s.du); // runs out at both ends
      const r = (0.0009 + (0.0019 + 0.0044 * smooth(-0.4, 0.8, wide[q])) * thin) * M;
      for (let p = Math.floor(y - r - 1); p <= y + r + 1; p++) mark(x, p, clamp01(r + 0.7 - Math.abs(p + 0.5 - y)), fill[q] > 0.25 ? sandy : dark, -0.002);
    }
    for (let k = Math.round((to - from) * 9); k > 0; k--) {
      let x = x0 + (0.1 + 0.8 * rng.float()) * (x1 - x0);
      let y = (middle(Math.floor(x)) / V) * n;
      let a = (rng.chance(0.5) ? 1 : -1) * rng.range(0.5, 1.2) + (rng.chance(0.5) ? 0 : Math.PI);
      const length = rng.range(0.03, 0.11) * M;
      for (let d = 0; d < length; d += 0.6) {
        if (Math.abs((y / n) * V - GRIT.crack.v) > GRIT.crack.half - 0.004) break;
        const r = 0.0021 * M * (1 - (0.75 * d) / length);
        for (let p = -Math.ceil(r); p <= Math.ceil(r); p++) mark(x + p * Math.sin(a), y - p * Math.cos(a), clamp01(r + 0.75 - Math.abs(p)), dark, -0.002);
        a += rng.range(-0.22, 0.22);
        x += Math.cos(a) * 0.6;
        y += Math.sin(a) * 0.6;
      }
    }
  }
  // Bitumen, poured from a can and pulled along with a squeegee: a band of uneven width with lobes, splashes beside it, and
  // here and there too little of it. It shines more than the road.
  const tar = rgb(0x312f2c);
  const lobe = fbm(n, 34, 30, 4, 'grit/lobe', 0.72);
  const skin = fbm(n, 9, 40, 3, 'grit/skin', 0.55);
  for (let x = 0; x < n; x++) {
    const y = ((GRIT.seam.v + 0.02 * bend[(x + (n >> 1)) % n] + 0.008 * bend2[x]) / V) * n;
    const half = 0.013 + 0.018 * smooth(-0.6, 0.7, wide[(x + (n >> 2)) % n]) + 0.006 * bend2[(x + (n >> 3)) % n];
    const most = Math.ceil((GRIT.seam.half - 0.03) * M);
    for (let p = Math.floor(y) - most; p <= y + most; p++) {
      const i = (((p % n) + n) % n) * n + x;
      const d = half + 0.024 * lobe[i] - Math.abs(p + 0.5 - y) * s.du; // m inside its edge
      if (d < -s.du) continue;
      mark(x, p, clamp01(0.5 + d / s.du), tar, 0.0022 * smooth(-0.002, 0.009, d) + 0.0006 * skin[i], 0.4 + 0.22 * smooth(0, 0.5, skin[i]) + 0.2 * smooth(0.008, 0, d), 0.94 + 0.3 * smooth(0.1, 0.6, skin[i]));
    }
  }
}

/** Single things. (x, y) is the middle of the card in samples, M samples per metre. */
const DRAW = {
  leaves(s, rng, x, y, M) {
    const browns = [0x8a6a42, 0x6d4f33, 0xa5854f, 0x7c7043, 0x9b7a4a].map(rgb);
    for (let k = 0, few = rng.int(2, 5); k < few; k++) {
      const length = rng.range(0.05, 0.1) * M;
      const a = rng.float() * TAU;
      const [cx, cy] = [x + rng.range(-0.055, 0.055) * M, y + rng.range(-0.055, 0.055) * M];
      const color = rng.pick(browns);
      leaf(s, cx - (Math.cos(a) * length) / 2, cy - (Math.sin(a) * length) / 2, a, length, length * rng.range(0.34, 0.5), {
        z: 0.002 + 0.002 * k, lift: rng.range(-0.002, 0.004), color, vein: color.map((c) => c * 1.5), rough: 0.75, tip: rng.range(0.36, 0.6), curl: rng.range(-0.16, 0.16),
      });
    }
  },

  /** Marigold petals from a garland. */
  petals(s, rng, x, y, M) {
    const colors = [0xd98a1e, 0xe0a63a, 0xc96f1c, 0xb98a4a].map(rgb);
    for (let k = 0; k < 46; k++) {
      const [d, a] = [0.095 * Math.sqrt(rng.float()) * rng.float(), rng.float() * TAU];
      const length = rng.range(0.012, 0.024) * M;
      leaf(s, x + Math.cos(a) * d * M, y + Math.sin(a) * d * M, rng.float() * TAU, length, length * 0.55, { z: 0.001 + 0.0002 * k, color: rng.pick(colors), rough: 0.8, tip: 0.65, thick: 0.0008 });
    }
  },

  straw(s, rng, x, y, M) {
    const colors = [0x9c8354, 0x84704a, 0xb8a26c, 0x6b5838].map(rgb);
    const way = rng.float() * TAU;
    for (let k = 0; k < 17; k++) {
      const a = way + rng.gaussian(0, 0.7);
      const l = rng.range(0.018, 0.06) * M;
      const near = () => Math.max(-0.05, Math.min(0.05, rng.gaussian(0, 0.028))) * M;
      const [cx, cy] = [x + near(), y + near()];
      const [dx, dy] = [Math.cos(a) * l, Math.sin(a) * l];
      blade(s, cx - dx, cy - dy, cx + dx, cy + dy, 0.0017 * M, 0.0011 * M, 0.001 + 0.0004 * k, 0.001 + 0.0005 * k, rng.pick(colors), { cover: true, thick: 0.0012, rough: 0.8 });
    }
  },

  /** A crumpled sheet, grey with age. */
  paper(s, rng, x, y, M) {
    scrap(s, rng, x, y, rng.range(0.06, 0.082) * M, 0.058 * M, rgb(0xb9b09b), 0.24, 0.85);
    scrap(s, rng, x - 0.078 * M, y + 0.078 * M, 0.024 * M, 0.018 * M, rgb(0xada48f), 0.2, 0.85);
  },

  /** Pouches and wrappers in faded colours. */
  wrapper(s, rng, x, y, M) {
    const colors = [0x6d8c9c, 0x9c564b, 0xb49a55, 0x9aa3a6, 0x74906f].map(rgb);
    for (let k = 0; k < 3; k++) {
      const [cx, cy] = [x + rng.range(-0.065, 0.065) * M, y + rng.range(-0.065, 0.065) * M];
      scrap(s, rng, cx, cy, rng.range(0.022, 0.042) * M, rng.range(0.016, 0.03) * M, colors[(k * 2 + rng.int(0, 1)) % colors.length], 0.22, 0.5);
    }
  },

  /** A thin carrier bag, blown about and trodden flat: milky, blue or pink once. */
  bag(s, rng, x, y, M) {
    const color = rgb(x > s.n / 2 ? 0x8b9dab : 0xb4b5b1);
    const a = rng.float() * TAU;
    for (const side of [-1, 1]) scrap(s, rng, x + (Math.cos(a) * 0.06 + side * Math.sin(a) * 0.03) * M, y + (Math.sin(a) * 0.06 - side * Math.cos(a) * 0.03) * M, 0.03 * M, 0.012 * M, color, 0.2, 0.42); // its handles
    scrap(s, rng, x, y, 0.078 * M, 0.056 * M, color, 0.17, 0.42, { corners: 23, creases: 14, depth: 0.075 });
  },

  /** What a cow leaves behind: a flat cake in folds, dry at its edge. */
  dung(s, rng, x, y, M) {
    const { n, alpha, height, rough } = s;
    const [wet, dry] = [rgb(0x463c2d), rgb(0x6c5f48)];
    const [R, p, q] = [0.098, rng.float() * TAU, rng.float() * TAU];
    const far = Math.ceil(1.15 * R * M);
    for (let py = -far; py <= far; py++) {
      for (let px = -far; px <= far; px++) {
        const a = Math.atan2(py, px);
        const d = (Math.hypot(px, py) * s.du) / (R * (0.92 + 0.07 * Math.cos(2 * a + p) + 0.045 * Math.sin(5 * a + q) + 0.02 * Math.sin(11 * a + p)));
        const cover = clamp01(0.5 + ((1 - d) * R) / s.du);
        if (cover <= 0.02) continue;
        const i = ((((Math.round(y) + py) % n) + n) % n) * n + ((((Math.round(x) + px) % n) + n) % n);
        const fold = 0.5 + 0.5 * Math.sin(19 * d + 1.6 * Math.sin(2 * a + q) + 0.7 * Math.sin(7 * a));
        alpha[i] = cover;
        s.set(i, wet, 0.86 + 0.26 * fold);
        s.mix(i, dry, smooth(0.55, 0.98, d) * 0.85);
        height[i] = 0.017 * Math.sqrt(clamp01(1 - d * d)) + 0.0035 * fold * smooth(1, 0.8, d);
        rough[i] = 0.94;
      }
    }
  },

  // Small things of their own, on cards of a quarter of the size.

  leaf(s, rng, x, y, M) {
    const color = rgb(rng.pick([0x8a6a42, 0x77623a, 0xa5854f, 0x7c7043]));
    const length = rng.range(0.075, 0.095) * M;
    const a = rng.float() * TAU;
    leaf(s, x - (Math.cos(a) * length) / 2, y - (Math.sin(a) * length) / 2, a, length, length * rng.range(0.38, 0.5), { z: 0.002, lift: 0.004, color, vein: color.map((c) => c * 1.5), rough: 0.75, tip: 0.45, curl: rng.range(-0.16, 0.16) });
  },

  /** A sheet that somebody has crumpled and thrown away, trodden half flat. */
  ball(s, rng, x, y, M) {
    scrap(s, rng, x, y, 0.036 * M, 0.029 * M, rgb(0xaaa292), 0.16, 0.85, { corners: 13, creases: 11, depth: 0.09 });
  },

  /** A paper cup under a wheel: narrower at its foot, tea dried in it. */
  cup(s, rng, x, y, M) {
    const { n, alpha, height, rough } = s;
    const [paper, rim, tea] = [rgb(0xb6ae9f), rgb(0xc6bfb0), rgb(0x7d6547)];
    const a = rng.float() * TAU;
    const [c, d] = [Math.cos(a), Math.sin(a)];
    const far = Math.ceil(0.054 * M);
    for (let py = -far; py <= far; py++) {
      for (let px = -far; px <= far; px++) {
        const [p, q] = [(px * c + py * d) * s.du, (py * c - px * d) * s.du]; // from its foot to its rim, and across
        const half = 0.0225 + 0.17 * (p + 0.04) + 0.0012 * Math.sin(p * 190);
        const e = Math.min(half - Math.abs(q), 0.04 + 0.0025 * Math.cos(q * 60) - Math.abs(p));
        const cover = clamp01(0.5 + e / s.du);
        if (cover <= 0.02) continue;
        const i = ((((Math.round(y) + py) % n) + n) % n) * n + ((((Math.round(x) + px) % n) + n) % n);
        const crease = Math.abs(q - 0.008 - 0.12 * p) < 0.0016 ? 0.72 : 1;
        alpha[i] = cover;
        s.set(i, p > 0.0355 ? rim : paper, crease * (0.93 + 0.09 * Math.sin(q * 90 + 1)));
        s.mix(i, tea, 0.75 * smooth(0.004, -0.004, Math.hypot(p - 0.016, q + 0.006) - 0.013));
        height[i] = 0.003 + (p > 0.0355 ? 0.002 : 0) + 0.0014 * Math.cos(q * 70);
        rough[i] = 0.7;
      }
    }
  },

  /** A small pouch of snacks or tobacco, faded. */
  pouch(s, rng, x, y, M) {
    scrap(s, rng, x, y, 0.036 * M, 0.021 * M, rgb(rng.pick([0x85604f, 0x6f8794, 0xa08a54])), 0.08, 0.45, { corners: 9, creases: 4, depth: 0.1 });
  },

  /** Torn from a newspaper, grey with age. */
  scrap(s, rng, x, y, M) {
    scrap(s, rng, x, y, 0.041 * M, 0.03 * M, rgb(0xa9a294), 0.24, 0.88);
  },

  twig(s, rng, x, y, M) {
    const a = rng.float() * TAU;
    const color = rgb(0x5f4c35);
    const [dx, dy] = [Math.cos(a) * 0.045 * M, Math.sin(a) * 0.045 * M];
    blade(s, x - dx, y - dy, x + dx, y + dy, 0.0026 * M, 0.0016 * M, 0.002, 0.003, color, { cover: true, thick: 0.003, rough: 0.9 });
    blade(s, x, y, x + dx * 0.5 - dy * 0.45, y + dy * 0.5 + dx * 0.45, 0.0018 * M, 0.001 * M, 0.002, 0.003, color, { cover: true, thick: 0.002, rough: 0.9 });
  },

  /** Where an engine has stood and dripped, day after day: one blot of many, and splashes around it. */
  oil(s, rng, x, y, M) {
    const { n, alpha, height, rough } = s;
    const [fresh, old] = [rgb(0x332f2a), rgb(0x4c463d)]; // the older the greyer: dust sticks to it
    const drops = [[0, 0, 0.028]];
    const near = (wide) => Math.max(-0.095, Math.min(0.095, rng.gaussian(0, wide)));
    for (let k = 0; k < 13; k++) drops.push([near(0.02), near(0.02), rng.range(0.01, 0.026)]);
    for (let k = 0; k < 34; k++) drops.push([near(0.045), near(0.045), 0.0025 + 0.008 * rng.float() ** 2]);
    for (const [dx, dy, r] of drops) {
      const [cx, cy, q] = [x + dx * M, y + dy * M, r * M];
      for (let py = Math.floor(cy - q - 1); py <= cy + q + 1; py++) {
        for (let px = Math.floor(cx - q - 1); px <= cx + q + 1; px++) {
          const a = clamp01(q + 0.5 - Math.hypot(px + 0.5 - cx, py + 0.5 - cy));
          const i = (((py % n) + n) % n) * n + (((px % n) + n) % n);
          if (a <= alpha[i]) continue;
          alpha[i] = a;
          s.set(i, fresh);
          s.mix(i, old, clamp01(Math.hypot(px - x, py - y) / (0.085 * M)));
          height[i] = 0.0002;
          rough[i] = 0.6;
        }
      }
    }
  },

  /** Paint that has come off a kerb stone: bare concrete, most of it along the arris in the middle, single flakes beside it. */
  flake(s, rng, x, y, M) {
    const { n, alpha, height, rough } = s;
    const [bare, sooty] = [rgb(0x8b8477), rgb(0x635c50)];
    const near = (wide) => Math.max(-0.085, Math.min(0.085, rng.gaussian(0, wide)));
    const spots = [];
    for (let k = 0; k < 11; k++) spots.push([rng.range(-0.085, 0.085), near(0.02), rng.range(0.012, 0.03)]);
    for (let k = 0; k < 24; k++) spots.push([rng.range(-0.1, 0.1), near(0.055), 0.003 + 0.017 * rng.float() ** 2]);
    for (const [dx, dy, r] of spots) {
      const [cx, cy, q] = [x + dx * M, y + dy * M, r * M];
      const [p1, p2] = [rng.float() * TAU, rng.float() * TAU];
      const far = q * 1.45 + 1;
      for (let py = Math.floor(cy - far); py <= cy + far; py++) {
        for (let px = Math.floor(cx - far); px <= cx + far; px++) {
          const w = Math.atan2(py + 0.5 - cy, px + 0.5 - cx);
          const edge = q * (1 + 0.24 * Math.sin(3 * w + p1) + 0.14 * Math.sin(7 * w + p2)) - Math.hypot(px + 0.5 - cx, py + 0.5 - cy);
          const a = clamp01(0.5 + edge);
          const i = (((py % n) + n) % n) * n + (((px % n) + n) % n);
          if (a <= alpha[i]) continue;
          alpha[i] = a;
          s.set(i, bare, 0.88 + 0.2 * rng.float());
          s.mix(i, sooty, 0.55 * smooth(3, 0, edge)); // dirt sits where the paint ends
          height[i] = -0.0006 * smooth(0, 2, edge);
          rough[i] = 0.92;
        }
      }
    }
  },

  /** Where a bare left foot has stepped into damp sand: heel, arch, ball and toes, and the low rim that was squeezed out. */
  foot(s, rng, x, y, M) {
    const { n, alpha, height, rough } = s;
    const [pressed, around] = [rgb(0x8a7552), rgb(0xa08a66)]; // around it: as `sand_wet`
    const pads = [[-0.072, 0, 0.032, 0.027], [-0.022, -0.013, 0.05, 0.019], [0.036, -0.002, 0.032, 0.041], [0.092, 0.025, 0.016, 0.013],
      [0.098, 0.004, 0.011, 0.0085], [0.092, -0.012, 0.01, 0.008], [0.083, -0.026, 0.0095, 0.0075], [0.071, -0.038, 0.009, 0.007]];
    const RIM = 0.008; // m
    for (let py = Math.floor(-0.06 * M); py <= 0.06 * M; py++) {
      for (let px = Math.floor(-0.118 * M); px <= 0.118 * M; px++) {
        let inside = -1; // m from the edge of the print, less than 0 outside
        for (const [a, b, p, q] of pads) inside = Math.max(inside, (1 - Math.hypot((px * s.du - a) / p, (py * s.du - b) / q)) * Math.min(p, q));
        const cover = clamp01((inside + RIM) / s.du + 0.5);
        if (cover <= 0.02) continue;
        const i = ((((Math.round(y) + py) % n) + n) % n) * n + ((((Math.round(x) + px) % n) + n) % n);
        alpha[i] = cover;
        s.set(i, around, 0.97 + 0.06 * rng.float());
        s.mix(i, pressed, smooth(-0.002, 0.004, inside));
        height[i] = 0.003 * smooth(-RIM, -0.002, inside) - 0.011 * smooth(-0.004, 0.013, inside);
        rough[i] = 0.7;
      }
    }
  },

  /** Crumbs of brick, mortar and stone. */
  chips(s, rng, x, y, M) {
    const colors = [0x94553c, 0x8b8376, 0xa49a88, 0x7e4632, 0x6f695f].map(rgb);
    for (let k = 0; k < 24; k++) {
      const [d, a] = [0.095 * Math.sqrt(rng.float()), rng.float() * TAU];
      const r = (0.004 + 0.012 * rng.float() ** 3) * M;
      scrap(s, rng, x + Math.cos(a) * d * M, y + Math.sin(a) * d * M, r * rng.range(1, 1.7), r, rng.pick(colors), 0.3, 0.93);
    }
  },

  /** Tarmac that wheels have worked loose: a net of cracks that ends in single ones, and a few stones gone from it. */
  craze(s, rng, x, y, M) {
    const { n, alpha, height, rough } = s;
    const [dark, sandy, bed] = [rgb(0x35312a), rgb(0x75684f), rgb(0x5d5343)];
    const R = 0.114;
    const EACH = 0.034;
    const side = Math.ceil((2 * R) / EACH) + 2;
    const sites = Array.from({ length: side * side }, (_, k) => [((k % side) - side / 2 + rng.range(0.08, 0.92)) * EACH, (Math.floor(k / side) - side / 2 + rng.range(0.08, 0.92)) * EACH * 1.15]);
    const lobes = Array.from({ length: 4 }, (_, k) => [rng.range(0.05, 0.17), rng.float() * TAU, k + 1]);
    const luck = Array.from({ length: 4096 }, () => rng.float());
    const gone = sites.map(([p, q]) => Math.hypot(p, q) < 0.075 && rng.chance(0.07));
    const reach = Math.ceil(R * M);
    for (let py = -reach; py <= reach; py++) {
      for (let px = -reach; px <= reach; px++) {
        const [a, b] = [px * s.du, py * s.du];
        const turn = Math.atan2(b, a);
        const out = Math.hypot(a, b) / (R * lobes.reduce((sum, [size, at, k]) => sum - size * (0.5 + 0.5 * Math.cos(k * turn + at)), 1));
        if (out > 1) continue;
        let d1 = 9;
        let d2 = 9;
        let i1 = 0;
        let i2 = 0;
        const [col, row] = [Math.floor(a / EACH + side / 2), Math.floor(b / EACH / 1.15 + side / 2)];
        for (let r = Math.max(0, row - 1); r <= Math.min(side - 1, row + 1); r++) {
          for (let c = Math.max(0, col - 1); c <= Math.min(side - 1, col + 1); c++) {
            const site = sites[r * side + c];
            const d = (site[0] - a) * (site[0] - a) + (site[1] - b) * (site[1] - b);
            if (d < d1) {
              d2 = d1;
              i2 = i1;
              d1 = d;
              i1 = r * side + c;
            } else if (d < d2) {
              d2 = d;
              i2 = r * side + c;
            }
          }
        }
        const i = ((((Math.round(y) + py) % n) + n) % n) * n + ((((Math.round(x) + px) % n) + n) % n);
        const edge = (d2 - d1) / (2 * Math.hypot(sites[i1][0] - sites[i2][0], sites[i1][1] - sites[i2][1]));
        const pair = luck[(Math.min(i1, i2) * 61 + Math.max(i1, i2) * 7) & 4095];
        if (gone[i1]) {
          alpha[i] = clamp01(0.5 + (edge - 0.001) / s.du);
          s.set(i, bed, 0.8 + 0.4 * luck[(px * 57 + py * 131) & 4095]);
          height[i] = -0.004 * smooth(0, 0.006, edge);
          rough[i] = 0.95;
          continue;
        }
        if (pair > 1.75 - 1.5 * out) continue;
        const cover = clamp01((0.0008 + 0.0011 * luck[(i1 * 13 + i2) & 4095]) * (1.2 - 0.6 * out) * M + 0.55 - edge * M);
        if (cover <= alpha[i]) continue;
        alpha[i] = cover;
        s.set(i, pair < 0.2 ? sandy : dark);
        height[i] = -0.0015;
        rough[i] = 0.93;
      }
    }
  },

  /** A green coconut that has been drunk: half of it lying open, and pieces of its husk, gone brown. */
  husk(s, rng, x, y, M) {
    const { n, alpha, height, rough } = s;
    const [skin, dry, fibre, deep] = [0x86703f, 0x6b5232, 0xa98b5c, 0x4d3b27].map(rgb);
    const [ox, oy, R] = [rng.range(-0.045, -0.035), rng.range(-0.04, 0.04), rng.range(0.056, 0.064)];
    const oval = rng.float() * TAU;
    const far = Math.ceil(R * 1.15 * M);
    for (let py = -far; py <= far; py++) {
      for (let px = -far; px <= far; px++) {
        const a = Math.atan2(py, px);
        const d = (Math.hypot(px, py) * s.du) / (R * (1 + 0.07 * Math.cos(2 * a + oval) + 0.018 * Math.sin(11 * a) + 0.012 * Math.sin(23 * a)));
        const cover = clamp01(0.5 + ((1 - d) * R) / s.du);
        if (cover <= 0.02) continue;
        const i = ((((Math.round(y + oy * M) + py) % n) + n) % n) * n + ((((Math.round(x + ox * M) + px) % n) + n) % n);
        const strand = 0.5 + 0.5 * Math.sin(41 * a + 7 * Math.sin(9 * d)) * Math.sin(67 * a + 3);
        alpha[i] = Math.max(alpha[i], cover);
        // Skin, a thick layer of fibres, the shell, and the hollow with a little dirt in it.
        s.set(i, d > 0.93 ? skin : fibre, d > 0.93 ? 0.85 : 0.72 + 0.4 * strand);
        s.mix(i, dry, 0.5 * smooth(0.72, 0.6, d));
        s.mix(i, deep, smooth(0.6, 0.5, d));
        height[i] = 0.004 + 0.02 * smooth(1.02, 0.85, d) - 0.022 * smooth(0.6, 0.3, d) + 0.0008 * strand;
        rough[i] = 0.92;
      }
    }
    for (let k = 0; k < 2; k++) {
      const [length, width] = [rng.range(0.03, 0.044), rng.range(0.016, 0.022)];
      const a = rng.float() * TAU;
      const [cx, cy] = [rng.range(0.052, 0.062), (k - 0.5) * 0.095 + rng.range(-0.012, 0.012)];
      const inside = rng.chance(0.6);
      const bend = rng.range(0.25, 0.55);
      const reach = Math.ceil((length + width) * M);
      for (let py = -reach; py <= reach; py++) {
        for (let px = -reach; px <= reach; px++) {
          const p = (px * Math.cos(a) + py * Math.sin(a)) * s.du;
          const q = (py * Math.cos(a) - px * Math.sin(a)) * s.du - bend * (p * p) / length;
          const half = width * Math.sqrt(clamp01(1 - (p / length) ** 2));
          const frayed = 0.0022 * Math.sin(p * 900 + 5 * Math.sin(q * 700)) * smooth(0.5, 1, Math.abs(p) / length);
          const e = half - Math.abs(q) + frayed;
          if (Math.abs(p) > length || e < -s.du) continue;
          const i = ((((Math.round(y + cy * M) + py) % n) + n) % n) * n + ((((Math.round(x + cx * M) + px) % n) + n) % n);
          const cover = clamp01(0.5 + e / s.du);
          const round = Math.sqrt(clamp01(e / width));
          const z = 0.003 + (inside ? 0.014 * (1 - round) + 0.004 : 0.017 * round);
          if (cover <= 0.45 && alpha[i] > cover) continue;
          if (alpha[i] > 0.45 && height[i] > z) continue;
          alpha[i] = Math.max(alpha[i], cover);
          const line = 0.5 + 0.5 * Math.sin(q * 5200 + 2.2 * Math.sin(p * 260) + k);
          if (inside) s.set(i, fibre, 0.7 + 0.4 * line);
          else s.set(i, skin, 0.82 + 0.22 * line);
          s.mix(i, inside ? deep : dry, inside ? 0.45 * round : 0.7 * smooth(0.35, 0.9, Math.abs(p) / length));
          height[i] = z + (inside ? 0.0006 * line : 0);
          rough[i] = inside ? 0.95 : 0.7;
        }
      }
    }
    for (let k = 0; k < 26; k++) {
      const [cx, cy, a, l] = [x + rng.gaussian(0, 0.04) * M, y + rng.gaussian(0, 0.04) * M, rng.float() * TAU, rng.range(0.008, 0.024) * M];
      blade(s, cx, cy, cx + Math.cos(a) * l, cy + Math.sin(a) * l, 0.0012 * M, 0.0009 * M, 0.001, 0.0014, rng.pick([fibre, dry]), { cover: true, thick: 0.0008, rough: 0.9 });
    }
  },

  /** A plate stitched from sal leaves, used once: food is served on them everywhere in the town. */
  plate(s, rng, x, y, M) {
    const greens = [0x74693d, 0x82734a, 0x66603a, 0x8c7a4d].map(rgb);
    const count = 7;
    for (let ring = 0; ring < 2; ring++) {
      for (let k = 0; k < count - ring * 2; k++) {
        const a = ((k + ring * 0.5) / (count - ring * 2)) * TAU + rng.range(-0.12, 0.12);
        const length = (ring === 0 ? 0.088 : 0.062) * M * rng.range(0.94, 1.04);
        const color = rng.pick(greens);
        leaf(s, x + Math.cos(a) * 0.012 * M, y + Math.sin(a) * 0.012 * M, a, length, length * 0.92, { z: 0.001 + 0.0025 * ring, lift: 0.006, color, vein: color.map((c) => c * 1.45), rough: 0.72, tip: 0.62, thick: 0.0012 });
      }
    }
    leaf(s, x - 0.035 * M, y + 0.02 * M, -0.5, 0.075 * M, 0.06 * M, { z: 0.007, color: greens[3], vein: greens[3].map((c) => c * 1.4), rough: 0.72, tip: 0.5 });
  },
};

/** A small flat thing with an uneven outline, creased a few times; `depth`: how much light a crease makes. Half sizes in samples. */
function scrap(s, rng, x, y, hx, hy, color, uneven, roughness, { corners: count = 11, creases: folds = 3, depth = 0.11 } = {}) {
  const { n, alpha, height, rough } = s;
  const angle = rng.float() * TAU;
  const [c, d] = [Math.cos(angle), Math.sin(angle)];
  const corners = Array.from({ length: count }, () => 1 - uneven * rng.float() * 2);
  const creases = Array.from({ length: folds }, () => [rng.float() * TAU, rng.range(-0.4, 0.4), depth * rng.range(0.55, 1.45)].flatMap((v, k) => (k === 0 ? [Math.cos(v), Math.sin(v)] : [v])));
  const top = 0.0015 + 0.12 * Math.min(hx, hy) * s.du;
  const reach = Math.hypot(hx, hy) + 1;
  for (let py = Math.floor(y - reach); py <= y + reach; py++) {
    for (let px = Math.floor(x - reach); px <= x + reach; px++) {
      const [qx, qy] = [px + 0.5 - x, py + 0.5 - y];
      const [a, b] = [(qx * c + qy * d) / hx, (-qx * d + qy * c) / hy];
      const at = ((Math.atan2(b, a) / TAU + 1) % 1) * corners.length;
      const k = Math.floor(at);
      const [p, q] = [corners[k % corners.length], corners[(k + 1) % corners.length]];
      const e = (p + (q - p) * (at - k) - Math.max(Math.abs(a), Math.abs(b), (Math.abs(a) + Math.abs(b)) * 0.72)) * Math.min(hx, hy) + 0.5;
      if (e <= 0) continue;
      const i = (((py % n) + n) % n) * n + (((px % n) + n) % n);
      let shade = 0.96;
      let z = top;
      for (const [fx, fy, from, k2] of creases) {
        const side = a * fx + b * fy - from;
        shade += side > 0 ? k2 : -k2;
        z -= top * 0.25 * Math.abs(side);
      }
      z = Math.max(0.0004, z);
      if (alpha[i] > 0.5 && height[i] > z) continue;
      alpha[i] = Math.max(alpha[i], Math.min(1, e));
      s.set(i, color, shade);
      height[i] = z;
      rough[i] = roughness;
    }
  }
}

/** Transparent samples take the colour of what lies next to them, so that no foreign colour creeps in at the edges. */
function bleed(s) {
  const { n, count, alpha } = s;
  const radius = Math.max(2, n >> 7);
  const weight = blur(alpha, n, radius, 2);
  for (const channel of [s.r, s.g, s.b]) {
    const masked = new Float32Array(count);
    for (let i = 0; i < count; i++) masked[i] = channel[i] * alpha[i];
    const spread = blur(masked, n, radius, 2);
    for (let i = 0; i < count; i++) {
      if (alpha[i] >= 0.999 || weight[i] < 0.004) continue;
      const near = spread[i] / weight[i];
      channel[i] = near + (channel[i] - near) * alpha[i];
    }
  }
}
