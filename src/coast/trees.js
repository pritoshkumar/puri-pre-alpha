// Plant prototypes: original procedural geometry, at the origin, base at y = 0. Sizes are typical published dimensions
// (docs/references/coast_evidence.json) reduced to young or wind-pruned coastal trees; they describe a species, not any real tree.
//
// Foliage cards: UVs are metres, u = 0 is the midrib of a twig or frond, v runs along it from its base. The `leaf` and
// `frond` textures therefore have to be opaque along u = 0; solid leaflets keep u = 0 everywhere and never get cut out.

import { VARIANTS, protoName } from '../shared/tree_models.js';
import { MeshBuilder, Rng } from './shared.js';

const GREEN = { coconut: [0x9aa860, 0x7f9550, 0xb3a866], casuarina: [0x7d8a5c, 0x6f7f56, 0x8a9468], broadleaf: [0x8fa557, 0x7a9450, 0xa3ad62], cashew: [0x93a653, 0xa4ad5c, 0x83984e] };

/**
 * Dimensions at scale 1. `crownBase` is the lowest foliage, `crown` the crown radius, `trunk` the collision radius. Of the kinds that
 * have models of the town (src/shared/tree_models.js) it is what the lowest and the widest of these reach; a test compares them.
 */
export const SPECIES = Object.freeze({
  casuarina: { height: 11, crownBase: 2.35, crown: 2.4, trunk: 0.16, scale: [0.6, 1.15], src: 'CAS-DIM' },
  coconut: { height: 14, crownBase: 5.05, crown: 5.65, trunk: 0.2, scale: [0.75, 1.15], src: 'COC-DIM' },
  cashew: { height: 6.45, crownBase: 1.54, crown: 3.76, trunk: 0.18, scale: [0.95, 1.15], src: 'CSH-DIM' },
  broadleaf: { height: 9.2, crownBase: 2.2, crown: 5.11, trunk: 0.22, scale: [0.8, 1.2], src: 'NEEM-DIM' },
});

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A strip of width 2w along `points`, folded down on both sides of its midrib by `droop`. */
function blade(mb, material, points, widths, side, droop, opts) {
  let v = 0;
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1], points[i]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    for (const k of [-1, 1]) {
      const edge = (c, w) => add(add(c, side, k * w), [0, -1, 0], droop * w);
      const [pe, qe] = [edge(p, widths[i - 1]), edge(q, widths[i])];
      const corners = k > 0 ? [p, q, qe, pe] : [p, pe, qe, q];
      const uv = k > 0 ? [[0, v], [0, v + l], [widths[i], v + l], [widths[i - 1], v]] : [[0, v], [-widths[i - 1], v], [-widths[i], v + l], [0, v + l]];
      // A pointed end makes one corner coincide with the midrib.
      const keep = corners.map((c, n) => !corners.slice(0, n).some((d) => Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2]) < 1e-6));
      mb.face(material, corners.filter((_, n) => keep[n]), { ...opts, uv: uv.filter((_, n) => keep[n]) });
    }
    v += l;
  }
}

function casuarina(mb, rng, lod) {
  const { height, crownBase, crown } = SPECIES.casuarina;
  const top = height * 0.96;
  const bend = [rng.range(-0.5, 0.5), rng.range(-0.5, 0.5)];
  const at = (t) => [bend[0] * t * t, top * t, bend[1] * t * t];
  const rings = [8, 4, 2][lod];
  mb.tube('bark', Array.from({ length: rings + 1 }, (_, i) => at(i / rings)), Array.from({ length: rings + 1 }, (_, i) => 0.15 * (1 - 0.93 * (i / rings))), [8, 5, 3][lod], { color: 0xc9bcae });
  if (lod === 2) {
    // Three crossed narrow silhouettes.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI + 0.3;
      const r = crown * 0.8;
      blade(mb, 'frond', [at(0.24), at(0.5), at(1)], [r * 0.65, r, 0.12], [Math.cos(a), 0, Math.sin(a)], 0.12, { color: GREEN.casuarina[i], ao: 0.85 });
    }
    return;
  }
  const branches = [44, 24][lod];
  for (let i = 0; i < branches; i++) {
    const t = 0.28 + 0.7 * ((i + rng.float()) / branches);
    const root = at(t);
    const turn = i * 2.39996 + rng.range(-0.4, 0.4);
    const reach = Math.max(0.35, crown * [0.86, 0.72][lod] * (1 - ((t - 0.28) / 0.72) ** 1.4) * rng.range(0.65, 1));
    const out = [Math.cos(turn), 0, Math.sin(turn)];
    const tip = add(add(root, out, reach), [0, 1, 0], reach * rng.range(0.35, 0.75));
    const ao = 0.72 + 0.28 * t;
    if (lod === 0) mb.tube('bark', [root, add(add(root, add(tip, root, -1), 0.55), [0, -1, 0], reach * 0.05), tip], [0.028 + 0.02 * (1 - t), 0.018, 0.006], 3, { color: 0xb5a595 });
    const tufts = lod === 0 ? 9 : 3;
    for (let k = 0; k < tufts; k++) {
      const u = 0.3 + 0.7 * ((k + 0.6) / tufts);
      const base = add(root, add(tip, root, -1), u);
      const a = turn + rng.range(-1.3, 1.3);
      const l = rng.range(0.5, 0.85) * (lod === 0 ? 1 : 1.7) * (1.15 - 0.65 * t);
      const dir = [Math.cos(a), 0, Math.sin(a)];
      // Needle-like twigs arch out and hang.
      const points = [base, add(add(base, dir, l * 0.45), [0, 1, 0], l * 0.12), add(add(base, dir, l * 0.8), [0, -1, 0], l * 0.42)];
      for (const p of points) p[1] = Math.max(p[1], crownBase);
      const w = l * [0.34, 0.5][lod];
      blade(mb, 'frond', points, [w * 0.5, w, w * 0.35], [-dir[2], 0, dir[0]], 0.35, { color: GREEN.casuarina[(i + k) % 3], ao: ao * (0.75 + 0.25 * u) });
    }
  }
}

/** Goat's-foot vine (Ipomoea pes-caprae): runners flat on the sand with pairs of upright, notched leaves. */
function vine(mb, rng, lod) {
  const runners = [8, 6, 3][lod];
  for (let i = 0; i < runners; i++) {
    let a = (i / runners) * Math.PI * 2 + rng.range(-0.3, 0.3);
    let p = [0, 0.02, 0];
    const points = [p];
    for (let k = 0; k < 4; k++) {
      a += rng.range(-0.45, 0.45);
      p = add(p, [Math.cos(a), 0, Math.sin(a)], rng.range(0.22, 0.4));
      points.push(p);
    }
    if (lod === 0) mb.tube('bark', points, 0.006, 3, { color: 0xb08a72 });
    const leaves = [10, 5, 2][lod];
    for (let k = 0; k < leaves; k++) {
      const u = ((k + 0.7) / leaves) * 3.999;
      const j = Math.floor(u);
      const c = add(points[j], add(points[j + 1], points[j], -1), u - j);
      const b = a + (k % 2 ? 1.3 : -1.3) + rng.range(-0.4, 0.4);
      const l = 0.1 * [1, 1.9, 4][lod]; // published leaf length 7.5-12 cm
      const dir = [Math.cos(b), 0, Math.sin(b)];
      const side = [-dir[2], 0, dir[0]];
      const base = add(add(c, dir, 0.02), [0, 1, 0], rng.range(0.02, 0.06));
      blade(mb, 'leaf', [base, add(add(base, dir, l * 0.6), [0, 1, 0], l * 0.35), add(add(base, dir, l), [0, 1, 0], l * 0.4)], [l * 0.2, l * 0.55, l * 0.42], side, -0.25, { color: [0x9db45a, 0x8aa650][k % 2], ao: 0.85 });
    }
  }
}

/** Spinifex littoreus: a stiff grey-green tuft, 40-80 cm high. */
function spinifex(mb, rng, lod) {
  const blades = [64, 22, 7][lod];
  for (let i = 0; i < blades; i++) {
    const a = i * 2.39996;
    const lean = 0.25 + 0.95 * Math.sqrt((i + 0.5) / blades);
    const l = rng.range(0.42, 0.68);
    const dir = [Math.cos(a), 0, Math.sin(a)];
    const foot = [dir[0] * 0.1 * lean, 0, dir[2] * 0.1 * lean];
    const w = [0.006, 0.014, 0.05][lod];
    const mid = add(add(foot, dir, Math.sin(lean) * l * 0.5), [0, 1, 0], Math.cos(lean) * l * 0.55);
    const tip = add(add(foot, dir, Math.sin(lean) * l), [0, 1, 0], Math.max(0.05, Math.cos(lean) * l * 0.92));
    const side = [-dir[2], 0, dir[0]];
    const edge = (p, s) => add(p, side, s);
    const opts = { color: [0xc2c394, 0xaeb787, 0xccc79a][i % 3], ao: 0.85 };
    mb.face('frond', [edge(foot, -w), edge(foot, w), edge(mid, w), edge(mid, -w)], { ...opts, uv: [[0, 0], [0, 0], [0, l / 2], [0, l / 2]] });
    mb.face('frond', [edge(mid, -w), edge(mid, w), tip], { ...opts, uv: [[0, l / 2], [0, l / 2], [0, l]] });
  }
}

const BUILDERS = { casuarina, vine, spinifex };

/** `prototypes[name](lod) -> MeshPart[]`, as docs/ARCHITECTURE.md section 4 asks for. */
export const prototypes = Object.freeze(Object.fromEntries(Object.entries(BUILDERS).flatMap(([kind, build]) =>
  Array.from({ length: VARIANTS }, (_, variant) => [protoName(kind, variant), (lod) => {
    const mb = new MeshBuilder();
    build(mb, new Rng('plant', kind, variant), lod);
    return mb.build();
  }]))));
