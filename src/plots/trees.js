// The tall trees. Original geometry at the origin, foot at y = 0; three levels of detail, the last one without holes in it.

import { MeshBuilder } from '../shared/mesh_builder.js';
import { Rng } from '../shared/rng.js';
import { GOLDEN, TWIGS, add, arc, blade, clumps, cross, foliage, hull, lumps, mix, shade, spray, stem, unit } from './foliage.js';
import { BARK, GREEN, SPECIES } from './species.js';

const TAU = Math.PI * 2;
const UP = [0, 1, 0];

/** One lobe in place of some that lie close together. */
function around(lobes, k) {
  const lo = [0, 1, 2].map((i) => Math.min(...lobes.map(({ c, r }) => c[i] - r[i])));
  const hi = [0, 1, 2].map((i) => Math.max(...lobes.map(({ c, r }) => c[i] + r[i])));
  return { c: lo.map((v, i) => (v + hi[i]) / 2), r: lo.map((v, i) => ((hi[i] - v) / 2) * k) };
}

const largest = (lobes, n) => [...lobes].sort((p, q) => q.r[0] * q.r[1] - p.r[0] * p.r[1]).slice(0, n);

/**
 * The masses of a crown. Each hangs at the end of a limb, no two at the same height or of the same size: the first one is the top and
 * stands beside the trunk, the next ones hang around it, some low at the rim, others higher up. Towards +x the crown has been cut back
 * by `skew`; planting.js turns that side to the street. `open`: how far the masses keep apart, so that one sees limbs and sky between.
 * @returns {Array<import('./foliage.js').Lobe & {limb: boolean}>} `limb`: has a limb of its own from the fork, others branch off
 */
function masses(rng, { R, base, height, count, flat, top, skew, open, limbs, stretch }) {
  const high = height - base;
  const turn = rng.range(-0.35, 0.35);
  // Heights in turn, so that neighbours differ: 0 hangs down to the lowest leaves, 1 reaches up to the top.
  const levels = [0.05, 0.62, 0.3, 0, 0.72, 0.18, 0.5, 0.36, 0.1];
  const main = R * top;
  const [ry0, back] = [high * (0.4 - 0.1 * open), rng.range(2.2, 4.1)];
  const out = [{ c: [Math.cos(back) * R * (0.1 + 0.16 * skew), height - ry0, Math.sin(back) * R * (0.1 + 0.16 * skew)], r: [main, ry0, main * rng.range(0.82, 1.1)], limb: true }];
  for (let i = 0; i < count; i++) {
    const own = i < limbs - 1;
    // Limbs go round the trunk, with one wide gap; what branches off fills in between.
    const a = turn + (own ? 0.5 + (i / (limbs - 1)) * (TAU - 0.5) : Math.PI + i * GOLDEN) + rng.range(-0.3, 0.3);
    const cut = 1 - skew * Math.max(0, Math.cos(a)) ** 0.8;
    const size = R * (own ? rng.range(0.34, 0.5) : rng.range(0.26, 0.38)) * (1 - 0.16 * open) * (0.55 + 0.45 * cut);
    const level = levels[(i + (own ? 0 : 3)) % levels.length];
    const ry = Math.max(Math.min(size * flat, high * 0.36), high * 0.17) * rng.range(0.88, 1.12);
    const d = Math.max(0, R * cut * rng.range(0.92, 1.04) - size) * (own ? 1 : rng.range(0.55, 0.95));
    const dome = base + high * (1 - 0.3 * (d / R) ** 2);
    const y = base + ry + Math.max(0, dome - base - 2 * ry) * Math.min(1, level + rng.range(-0.06, 0.1));
    out.push({ c: [Math.cos(a) * d * stretch, y, (Math.sin(a) * d) / stretch], r: [size, ry, size * rng.range(0.82, 1.18)], limb: own });
  }
  return out;
}

/**
 * A tree with a trunk that forks into limbs, and a crown of several lobes at their ends.
 * @param {object} o kind, fork height, number of `lobes` around the middle of the crown, `flat` how much they are pressed together,
 *   `top` size of the middle compared with the crown,
 *   `habit` of this variant: height and width compared with the species, and how lopsided it is,
 *   `billow` radii of the clumps of leaves, `gaps` share of them that is missing,
 *   `limbs` that part from the trunk, `open` see masses(),
 *   `slim` the trunk itself compared with what is solid, where ribs or hanging roots stand around it,
 *   `leaves` size of the leaves close to the eye, times those on the texture; `length`, `width` of tufts at the middle level
 */
function spreading(mb, rng, lod, { kind, habit: [tall, wide, skew] = [1, 1, 0], fork, lobes: count, flat = 0.75, twig, tufts, leaves, length, width, hang, bark = BARK[kind], colors = GREEN[kind], top = 0.5, stretch = 1, open = 0.5, limbs = 5, loose = 0.22, billow = [0.75, 1.5], gaps = 0.12, buttress = 0, slim = 1, stand = 0.6 }) {
  const { base } = SPECIES[kind];
  const trunk = SPECIES[kind].trunk * slim;
  const height = SPECIES[kind].height * tall;
  const R = SPECIES[kind].crown * wide;
  const lean = rng.range(0, TAU);
  const off = rng.range(0.02, 0.09) * fork;
  const foot = [0, -0.05, 0];
  const at = [Math.cos(lean) * off, fork, Math.sin(lean) * off];
  const lobes = masses(rng, { R, base, height, count, flat, top, skew, open, limbs, stretch });
  const seats = clumps(rng, lobes, { size: billow, apart: 0.56, missing: gaps, floor: base });
  const high = height - base;

  if (lod === 2) {
    stem(mb, [foot, [at[0], base + high * 0.3, at[2]]], trunk * 1.05, trunk * 0.8, 3, bark);
    hull(mb, { rng, lobes, clumps: seats, color: colors[0], floor: base });
    return lobes;
  }
  const sides = [10, 5][lod];
  const rise = [foot, [at[0] * 0.2 + rng.range(-0.05, 0.05), fork * 0.35, at[2] * 0.2 + rng.range(-0.05, 0.05)], [at[0] * 0.6, fork * 0.72, at[2] * 0.6], at];
  stem(mb, lod === 0 ? rise : [foot, at], trunk, trunk * 0.8, sides, bark, { foot: lod === 0 ? 0.05 + buttress : 0 });
  if (lod === 0 && buttress > 0) {
    // Roots that stand out like ribs at the foot of old trees.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + rng.range(-0.2, 0.2);
      const d = [Math.cos(a), 0, Math.sin(a)];
      stem(mb, [add(d, UP, 0), add([d[0] * trunk * 0.92, 0, d[2] * trunk * 0.92], UP, 0.5), [d[0] * trunk * 0.62, fork * 0.8, d[2] * trunk * 0.62]].map((p, k) => (k === 0 ? [d[0] * (trunk + buttress), -0.05, d[2] * (trunk + buttress)] : p)), trunk * 0.2, trunk * 0.3, 5, bark);
    }
  }
  const lines = [];
  for (const [i, lobe] of lobes.entries()) {
    const to = add(lobe.c, UP, -lobe.r[1] * 0.35);
    // Limbs part at the fork, one below the other; smaller ones branch off from the limb that comes nearest.
    let from = add(at, UP, -trunk * (0.3 + 0.5 * (i % 3)));
    let [thick, thin] = [trunk * (i === 0 ? 0.62 : 0.5), trunk * 0.16];
    if (!lobe.limb) {
      const near = lines.reduce((p, q) => (Math.hypot(...add(q[q.length - 1], to, -1)) < Math.hypot(...add(p[p.length - 1], to, -1)) ? q : p));
      from = near.length > 2 ? near[near.length - 2] : mix(near[0], near[1], 0.6);
      [thick, thin] = [trunk * 0.26, trunk * 0.1];
    }
    const start = unit([to[0] - from[0], Math.hypot(to[0] - from[0], to[2] - from[2]) * (lobe.limb ? 0.9 : 0.3) + 0.6, to[2] - from[2]]);
    const line = arc(from, start, to, lod === 0 ? 4 : 2);
    if (lobe.limb) lines.push(line);
    stem(mb, line, thick, thin, lod === 0 ? 6 : 3, bark);
    if (lod > 0) continue;
    for (let k = 0; k < 2; k++) {
      const a = rng.range(0, TAU);
      const end = [lobe.c[0] + Math.cos(a) * lobe.r[0] * 0.78, lobe.c[1] + rng.range(-0.55, 0.6) * lobe.r[1], lobe.c[2] + Math.sin(a) * lobe.r[2] * 0.78];
      const foot = line[2 + (k % 2)];
      stem(mb, arc(foot, unit(add(end, foot, -1)), end, 2, -0.08), trunk * 0.15, 0.012, 3, bark);
    }
  }
  const look = lod === 0 ? { size: leaves, spread: 0.4, core: 0, within: 460 } : { size: length * 1.15, length, width, core: 0.8 };
  foliage(mb, { rng, lobes: lod === 0 ? lobes : largest(lobes, 6), clumps: seats, count: tufts[lod], twig, colors, floor: base, hang, stand, loose, ...look });
  return lobes;
}

function neem(mb, rng, lod, variant) {
  spreading(mb, rng, lod, { kind: 'neem', habit: [[1.1, 0.86, 0.3], [0.86, 1.12, 0.5]][variant], fork: [2.1, 1.95][variant], open: 0.9, limbs: 5, lobes: 7, flat: 0.8, top: 0.44, twig: TWIGS.fine, tufts: [3230, 660], leaves: 0.86, length: 0.8, width: 0.38, hang: 0.55, loose: 0.3, billow: [0.6, 1.25], gaps: 0.16, stretch: rng.range(0.9, 1.1) });
}

function mango(mb, rng, lod, variant) {
  const colors = rng.chance(0.6) ? [...GREEN.mango, ...GREEN.mango, ...GREEN.mango, GREEN.young] : GREEN.mango;
  spreading(mb, rng, lod, { kind: 'mango', habit: [[0.87, 1.12, 0.28], [1.1, 0.86, 0.45]][variant], fork: [1.75, 1.9][variant], open: 0.5, limbs: 5, lobes: 7, flat: 0.86, twig: TWIGS.broad, tufts: [3390, 675], leaves: 0.95, length: 0.8, width: 0.38, hang: 0.7, loose: 0.2, billow: [0.75, 1.4], gaps: 0.08, colors, top: 0.52 });
}

function jackfruit(mb, rng, lod, variant) {
  const { trunk } = SPECIES.jackfruit;
  spreading(mb, rng, lod, { kind: 'jackfruit', habit: [[1.05, 0.88, 0.25], [0.84, 1.14, 0.45]][variant], fork: [2.1, 1.9][variant], open: 0.6, limbs: 4, lobes: 6, flat: 1.1, twig: TWIGS.broad, tufts: [3080, 585], leaves: 0.9, length: 0.66, width: 0.32, hang: 0.25, stand: 0.8, loose: 0.34, billow: [0.65, 1.25], gaps: 0.12, top: 0.52 });
  if (lod === 2) return;
  // Fruits grow on the trunk and on the thick branches.
  const n = lod === 0 ? 5 : 3;
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, TAU);
    const y = rng.range(1, 2.3);
    const s = rng.range(0.1, 0.17);
    mb.push([1, 0, 0, Math.cos(a) * (trunk * 0.9 + s * 0.8), 0, 1, 0, y, 0, 0, 1, Math.sin(a) * (trunk * 0.9 + s * 0.8)]);
    mb.lathe('leaf', [[0.01, -s * 1.7], [s * 0.7, -s * 1.2], [s, -s * 0.2], [s * 0.72, s * 0.8], [0.02, s * 1.35]], lod === 0 ? 7 : 4, { color: rng.pick([0xa9a24f, 0x93984a]), smooth: true, ao: 0.85 });
    mb.pop();
  }
}

function peepal(mb, rng, lod) {
  spreading(mb, rng, lod, { kind: 'peepal', habit: [1, 1, 0.35], fork: 2.3, open: 0.85, limbs: 5, lobes: 8, flat: 0.8, twig: TWIGS.broad, tufts: [3080, 660], leaves: 1.02, length: 1, width: 0.5, hang: 0.6, loose: 0.32, billow: [0.8, 1.6], gaps: 0.2, buttress: 0.16, top: 0.46 });
}

function banyan(mb, rng, lod) {
  const slim = 0.96;
  const { base } = SPECIES.banyan;
  const trunk = SPECIES.banyan.trunk * slim;
  const lobes = spreading(mb, rng, lod, { kind: 'banyan', habit: [1, 1, 0.25], fork: 2.2, open: 0.6, limbs: 5, lobes: 8, flat: 0.62, twig: TWIGS.broad, tufts: [2430, 565], leaves: 1.08, length: 1.06, width: 0.52, hang: 0.3, loose: 0.28, billow: [0.9, 1.7], gaps: 0.14, buttress: 0.12, slim, top: 0.5 });
  if (lod === 2) return;
  // Hanging roots: those near the trunk have reached the ground and thickened, the others end in tufts.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rng.range(-0.3, 0.3);
    const d = trunk * rng.range(0.76, 0.94);
    const r = rng.range(0.035, 0.1);
    stem(mb, [[Math.cos(a) * d, -0.05, Math.sin(a) * d], [Math.cos(a) * d * 1.02, 1.5, Math.sin(a) * d * 1.02], [Math.cos(a) * d * 0.7, 3.1, Math.sin(a) * d * 0.7]], r, r * 0.8, lod === 0 ? 5 : 3, BARK.banyan);
  }
  if (lod > 0) return;
  for (const lobe of lobes.slice(1)) for (let k = 0; k < 6; k++) {
    const t = rng.range(0.35, 0.95);
    const [x, z] = [lobe.c[0] * t + rng.range(-0.5, 0.5), lobe.c[2] * t + rng.range(-0.5, 0.5)];
    const [y1, y0] = [lobe.c[1] - lobe.r[1] * 0.2, Math.max(2.3, base - rng.range(-0.2, 0.55))];
    stem(mb, [[x, y0, z], [x + rng.range(-0.08, 0.08), (y0 + y1) / 2, z + rng.range(-0.08, 0.08)], [x, y1, z]], 0.012, 0.02, 3, 0xa58d72);
  }
}

/** The slender mast tree of drives and institutions: branches hang close along the trunk. */
function ashoka(mb, rng, lod) {
  const { height, base, crown, trunk } = SPECIES.ashoka;
  stem(mb, [[0, -0.05, 0], [0, base + 0.8, 0], [0, height * 0.96, 0]], trunk, 0.03, [7, 4, 3][lod], BARK.ashoka, { foot: 0.02 });
  if (lod === 2) {
    lumps(mb, { rng, rough: 0.08, color: GREEN.ashoka[0], lobes: [0.18, 0.46, 0.74].map((t) => ({ c: [0, base + (height - base) * t, 0], r: [crown * (1 - 0.62 * t), (height - base) * 0.27, crown * (1 - 0.62 * t)] })) });
    return;
  }
  const n = [520, 120][lod];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const y = base + 0.55 + (height - base - 0.45) * t;
    const R = crown * (t < 0.15 ? 0.7 + 2 * t : 1 - 0.86 * ((t - 0.15) / 0.85) ** 1.25) * rng.range(0.8, 1.08);
    const a = i * GOLDEN + rng.range(-0.3, 0.3);
    const out = [Math.cos(a), 0.12, Math.sin(a)];
    const l = rng.range(0.7, 1) * [1, 1.7][lod];
    const p = [out[0] * R * 0.62, y, out[2] * R * 0.62];
    const q = [out[0] * R, Math.max(base, y - l), out[2] * R];
    const side = [-out[2], 0, out[0]];
    const w = [0.3, 0.5][lod];
    spray(mb, TWIGS.broad, [p, q], [w, w * 0.7], side.map((v) => -v), { color: shade(rng.pick(GREEN.ashoka), rng.range(0.85, 1.1)), ao: 0.62 + 0.34 * t, fold: 0.45, out, bend: 0.55, size: [0.95, 1.6][lod], v: rng.range(0, 2) });
  }
}

/**
 * Drumstick (Moringa): a thin pale stem that forks low, or one that was cut back once and has sprouted again; few brittle limbs,
 * light feathery leaves in clouds along them with sky in between, long pods.
 */
function drumstick(mb, rng, lod, variant) {
  const { height, base, crown, trunk } = SPECIES.drumstick;
  const fork = [2, 2.2][variant];
  const lean = rng.range(0, TAU);
  const at = (t) => [Math.cos(lean) * 0.12 * t * t, -0.05 + (fork + 0.05) * t, Math.sin(lean) * 0.12 * t * t];
  if (lod < 2) stem(mb, lod === 0 ? [at(0), at(0.5), at(1)] : [at(0), at(1)], trunk, trunk * 0.84, [7, 4][lod], BARK.drumstick, { foot: lod === 0 ? 0.02 : 0 });
  const limbs = [4, 5][variant];
  const turn = rng.range(0, TAU);
  const lobes = [];
  const ends = [];
  for (let i = 0; i < limbs; i++) {
    const a = turn + (i / limbs) * TAU + rng.range(-0.4, 0.4);
    // Some limbs rise to the top, others end half way and stand out farther.
    const t = (0.15 + i * 0.618) % 1;
    const d = crown * ([0.92, 1][variant] - 0.6 * t) * rng.range(0.8, 1.1);
    const end = [at(1)[0] + Math.cos(a) * d, height * [0.6 + 0.4 * t, 0.58 + 0.52 * t][variant], at(1)[2] + Math.sin(a) * d];
    const line = arc(add(at(1), UP, -0.08 - 0.1 * (i % 3)), unit([Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5]), end, [4, 2, 1][lod]);
    if (lod < 2) stem(mb, line, trunk * 0.56, 0.012, [5, 3][lod], BARK.drumstick);
    ends.push(end);
    for (const [s, r] of [[[0.56, 0.3], [0.8, 0.44], [1, 0.4]], [[0.66, 0.26], [0.86, 0.36], [1, 0.38]]][variant]) {
      const k = s * (line.length - 1);
      const j = Math.min(line.length - 2, Math.floor(k));
      const p = mix(line[j], line[j + 1], k - j);
      const q = r * rng.range(0.85, 1.2);
      const off = rng.range(0, TAU);
      lobes.push({ c: [p[0] + Math.cos(off) * q * 0.45, Math.max(base + q * 0.7, p[1]), p[2] + Math.sin(off) * q * 0.45], r: [q, q * 0.72, q] });
    }
  }
  if (lod === 2) {
    // From afar one cloud for each limb, and a line from the ground into the highest of them.
    const highest = ends.reduce((p, q) => (q[1] > p[1] ? q : p));
    stem(mb, [at(0), at(1), highest], trunk, trunk * 0.5, 3, BARK.drumstick);
    lumps(mb, { rng, rough: 0.2, lobes: ends.slice(0, 4).map((_, i) => around(lobes.slice(i * 3, i * 3 + 3), 1)).map(({ c, r }) => ({ c, r: r.map((v) => v + 0.24) })), color: shade(GREEN.drumstick[0], 0.92) });
    return;
  }
  const look = lod === 0 ? { size: 0.62, spread: 0.26 } : { size: 1.1, length: 0.74, width: 0.21 };
  foliage(mb, { rng, lobes, count: [1250, 260][lod], twig: TWIGS.fine, colors: GREEN.drumstick, floor: base, hang: 1.05, stand: 0.95, loose: 0.65, core: 0, ...look });
  const pods = lod === 0 ? 18 : 5;
  for (let i = 0; i < pods; i++) {
    const e = rng.pick(lobes).c;
    const p = [e[0] + rng.range(-0.35, 0.35), Math.max(base + 0.5, e[1] - rng.range(0, 0.25)), e[2] + rng.range(-0.35, 0.35)];
    const l = rng.range(0.28, 0.45);
    mb.tube('leaf', [p, [p[0] + rng.range(-0.04, 0.04), p[1] - l, p[2] + rng.range(-0.04, 0.04)]], [0.009, 0.005], 3, { color: 0x8d9a58 });
  }
}

/**
 * Coconut palm: a tall one, nearly straight, and a lower one that leans. A thin stem that is swollen at the foot, some 28 feathered
 * fronds from the upright spear in the middle to those that hang along the stem, nuts below them.
 */
function coconut(mb, rng, lod, variant) {
  const top = [11.8, 9.6][variant];
  const lean = [1, 2.1][variant];
  const curve = [1.9, 1.8][variant];
  const dir = rng.range(0, TAU);
  const wave = rng.range(0.08, 0.18) * (rng.chance(0.5) ? 1 : -1);
  const at = (t) => {
    const d = lean * t ** curve;
    const w = wave * Math.min(1, 2.2 * t) * Math.sin(t * Math.PI * 1.7);
    return [Math.cos(dir) * d - Math.sin(dir) * w, top * t, Math.sin(dir) * d + Math.cos(dir) * w];
  };
  const rings = [12, 6, 2][lod];
  const line = Array.from({ length: rings + 1 }, (_, i) => at(i / rings));
  mb.tube('bark', line, line.map((_, i) => (i === 0 && lod === 0 ? 0.24 : 0.158 - 0.056 * (i / rings))), [9, 5, 3][lod], { color: BARK.coconut, ao: 0.95 });
  const head = at(1);
  const size = [1, 0.94][variant];
  const fronds = [28, 26, 21][lod];
  const droop = rng.range(0, TAU);
  for (let i = 0; i < fronds; i++) {
    const age = i / (fronds - 1); // 0 = youngest, upright; 1 = oldest, hanging
    const turn = droop + i * GOLDEN + rng.range(-0.2, 0.2);
    const rise = 1.42 - 2.2 * age ** 0.86 + rng.range(-0.12, 0.12);
    const l = rng.range(4.1, 4.8) * size * (0.72 + 0.28 * Math.min(1, age * 4)) * (age > 0.8 ? 0.9 : 1);
    palmFrond(mb, rng, lod, { head: add(head, UP, 0.16 - 0.42 * age), turn, rise, length: l, sag: 0.75 + 0.75 * age, dead: age > 0.93 && rng.chance(0.75), age });
  }
  if (lod === 2) return;
  // Bunches of nuts under the crown.
  const bunches = lod === 0 ? 4 : 2;
  for (let b = 0; b < bunches; b++) {
    const a = rng.range(0, TAU);
    const color = rng.pick([0x9aa550, 0x8b9a48, 0xb7a050, 0x9d7a45]);
    const c = [head[0] + Math.cos(a) * 0.3, head[1] - 0.38, head[2] + Math.sin(a) * 0.3];
    for (let k = 0; k < (lod === 0 ? 5 : 2); k++) {
      const p = [c[0] + rng.range(-0.16, 0.16), c[1] + rng.range(-0.2, 0.1), c[2] + rng.range(-0.16, 0.16)];
      const r = lod === 0 ? 0.115 : 0.17;
      mb.push([r, 0, 0, p[0], 0, r * 1.18, 0, p[1], 0, 0, r, p[2]]);
      mb.lathe('leaf', [[0.05, -1], [0.85, -0.5], [0.95, 0.25], [0.05, 1]], lod === 0 ? 5 : 4, { color, smooth: true, ao: 0.7 });
      mb.pop();
    }
  }
}

/** Leaflets of a frond: pairs of them at the levels 0 and 1, width at the foot in metres (at level 1 several in one). */
const LEAFLETS = Object.freeze({ pairs: [33, 10], width: [0.075, 0.27] });

function palmFrond(mb, rng, lod, { head, turn, rise, length, sag, dead, age }) {
  const out = [Math.cos(turn), 0, Math.sin(turn)];
  const side = [out[2], 0, -out[0]];
  const n = [7, 4, 2][lod];
  const points = [head];
  for (let k = 1; k <= n; k++) {
    const angle = Math.max(-1.5, rise - sag * ((k - 0.5) / n) ** 1.3 * (dead ? 1.6 : 1));
    points.push(add(points[k - 1], [out[0] * Math.cos(angle), Math.sin(angle), out[2] * Math.cos(angle)], length / n));
  }
  const color = dead ? 0xa58457 : shade(rng.pick(GREEN.coconut), rng.range(0.86, 1.08) * (1 - 0.1 * age), 0.05 * age);
  const ao = 1 - 0.42 * age;
  if (lod === 2) {
    // Leaflets hang to both sides: from any side a band is seen, never an edge.
    const roll = Math.sin(turn * 7) > 0 ? 1 : -1;
    blade(mb, points[0], mix(points[1], points[2], 0.05), points[2], unit([side[0], 0.8 * roll, side[2]]), 0.25, color, ao);
    return;
  }
  if (lod === 0) mb.tube('frond', points, points.map((_, k) => 0.034 - 0.027 * (k / n)), 3, { color: dead ? 0xa08055 : 0xa9a866, ao });
  const pairs = LEAFLETS.pairs[lod];
  const width = LEAFLETS.width[lod];
  // The stalk is bare near the stem; at the middle level it is the first finger on either side.
  const bare = 0.17;
  for (let m = 0; m < pairs; m++) {
    const u = bare + (0.985 - bare) * ((m + 0.5) / pairs);
    const k = Math.min(n - 1, Math.floor(u * n));
    const p = mix(points[k], points[k + 1], u * n - k);
    const along = unit(add(points[k + 1], points[k], -1));
    const l = 0.84 * Math.sin(Math.PI * (0.14 + 0.78 * u)) + 0.08;
    for (const s of [-1, 1]) {
      const hang = dead ? 1.2 : 0.24 + 0.62 * age + rng.range(-0.1, 0.1);
      const tip = add(add(add(p, side, s * l * (dead ? 0.35 : 0.9 - 0.3 * age)), along, l * rng.range(0.34, 0.52)), UP, -l * hang);
      const corners = [add(p, along, -width / 2), add(p, along, width / 2), tip];
      const nrm = cross(add(corners[1], corners[0], -1), add(corners[2], corners[0], -1));
      const uv = [[0, 0], [0, 0.06], [0, l]];
      if (nrm[1] < 0) {
        corners.reverse();
        uv.reverse();
      }
      mb.face('frond', corners, { color, ao, uv });
    }
  }
  if (lod === 1) spray(mb, TWIGS.palm, [points[0], points[2], points[4]], [0.06, 0.05, 0], side, { color: dead ? 0xa08055 : 0xa9a866, ao, fold: 0.4, size: 9 });
}

const BUILDERS = { neem, mango, jackfruit, peepal, banyan, ashoka, drumstick, coconut };

/**
 * Prototypes of all trees that are drawn as copies, by name.
 * @type {Record<string, (lod: 0 | 1 | 2) => import('../shared/mesh_builder.js').MeshPart[]>}
 */
export const trees = Object.fromEntries(Object.entries(BUILDERS).flatMap(([kind, build]) => Array.from({ length: SPECIES[kind].variants }, (_, variant) => {
  const make = (lod) => {
    const mb = new MeshBuilder();
    build(mb, new Rng('plot-plant', kind, variant), lod, variant);
    return mb.build();
  };
  /** Strength of the wind, as in src/world/modules.js. */
  make.sway = 1;
  return [`plot/${kind}_${variant}`, make];
})));
