// Low plants of yards, gardens and waste ground. They become part of the quarter in which they stand, therefore they are made
// of few triangles: detail 0 for what is seen from the street close by, detail 1 for everything else.

import { MeshBuilder } from '../shared/mesh_builder.js';
import { Rng } from '../shared/rng.js';
import { FAR_LEAVES, GOLDEN, TWIGS, add, airy, arc, core, cross, fan, foliage, inside, leafShape, mix, planar, shade, solidly, spray, stem, unit } from './foliage.js';
import { BARK, GREEN, SPECIES } from './species.js';

const TAU = Math.PI * 2;
const UP = [0, 1, 0];
const ROUND = () => 1;

/** Leaves in the dark of a shrub close the view through it, from farther away one lump. */
const shade0 = (mb, twig, c, r, color, detail) => (detail === 0 ? inside(mb, twig, c, r, shade(color, 0.8)) : core(mb, { c, r: r.map((v) => v * 0.78) }, ROUND, 1, shade(color, 0.85), airy(0.42)));

/** Leaves true to scale close to the eye, and few large tufts from farther away: see foliage(). */
const near = (detail, leaves, spread, length, width, size) => (detail === 0 ? { size: leaves, spread } : { length, width, size });

/** Papaya: one soft stem, a rosette of lobed leaves on long stalks, fruits below them. */
function papaya(mb, rng, detail) {
  const { height, crown, trunk } = SPECIES.papaya;
  const top = height - 0.75;
  const bend = [rng.range(-0.14, 0.14), rng.range(-0.14, 0.14)];
  const at = (t) => [bend[0] * t * t, top * t, bend[1] * t * t];
  stem(mb, detail === 0 ? [at(0), at(0.5), at(1)] : [at(0), at(1)], trunk, trunk * 0.62, [6, 3][detail], 0xc9c4a8);
  const head = at(1);
  const leaves = [11, 7][detail];
  for (let i = 0; i < leaves; i++) {
    const age = i / (leaves - 1);
    const a = i * GOLDEN + rng.range(-0.2, 0.2);
    const rise = 1.05 - 1.2 * age + rng.range(-0.1, 0.1);
    const l = (0.55 + 0.35 * age) * rng.range(0.85, 1.05) * (crown / 1.15);
    const out = [Math.cos(a), 0, Math.sin(a)];
    const foot = add(head, UP, -0.32 * age);
    const end = add(add(foot, out, Math.cos(rise) * l), UP, Math.sin(rise) * l);
    if (detail === 0) mb.tube('leaf', [foot, end], [0.012, 0.008], 3, { color: 0xb4b070 });
    const color = shade(rng.pick(GREEN.papaya), rng.range(0.88, 1.1), age > 0.9 ? 0.18 : 0);
    // Fingers, spread like a hand, tips hanging.
    const fingers = [6, 2][detail];
    for (let f = 0; f < fingers; f++) {
      const b = fingers === 2 ? f * 2.6 - 1.3 : -2.3 + (4.6 * f) / (fingers - 1);
      const dir = unit([Math.cos(a + b), -0.32 - 0.25 * age, Math.sin(a + b)]);
      const across = unit([-dir[2], 0, dir[0]]);
      const r = 0.37 * (1 - 0.12 * Math.abs(b)) * rng.range(0.92, 1.06);
      const w = [0.1, 0.2][detail];
      leafShape(mb, TWIGS.broad, end, dir, across, [[0, 0], [w, r * 0.62], [0, r * 1.05], [-w, r * 0.62]], { color, ao: 0.95 - 0.25 * age });
    }
  }
  if (detail > 0) return;
  for (let i = 0; i < 6; i++) {
    const a = i * GOLDEN;
    const s = rng.range(0.055, 0.08);
    const y = head[1] - 0.27 - 0.05 * i;
    mb.push([1, 0, 0, head[0] + Math.cos(a) * (trunk * 0.7 + s * 0.85), 0, 1, 0, y, 0, 0, 1, head[2] + Math.sin(a) * (trunk * 0.7 + s * 0.85)]);
    mb.lathe('leaf', [[0.008, -s * 1.75], [s, -s * 0.5], [0.01, s * 1.4]], 5, { color: i > 4 ? 0xd9a040 : 0x7f9a4a, smooth: true });
    mb.pop();
  }
}

/** The false stems of a clump of bananas: direction from the middle, foot and head, height, thickness at the foot. */
export function stemsOf(variant) {
  const rng = new Rng('banana stems', variant);
  return Array.from({ length: 4 }, (_, s) => {
    const a = s * GOLDEN + rng.range(-0.3, 0.3);
    const d = s === 0 ? 0.04 : rng.range(0.2, 0.34);
    const h = s === 0 ? 1.75 : rng.range(0.9, 1.65);
    return { a, h, foot: [Math.cos(a) * d, -0.05, Math.sin(a) * d], head: [Math.cos(a) * d * 1.45, h, Math.sin(a) * d * 1.45], r: 0.055 + 0.035 * h };
  });
}

/** A clump of bananas: false stems of rolled sheaths, large leaves torn by the wind. */
function banana(mb, rng, detail, variant) {
  for (const [stem, { a, h, foot, head, r }] of stemsOf(variant).entries()) {
    mb.tube('leaf', [foot, head], [r, r * 0.5], [6, 3][detail], { color: rng.pick([0xb6b974, 0xa8a864, 0xb59f6a]), ao: 0.85 });
    const leaves = [7, stem < 3 ? 4 : 0][detail];
    for (let i = 0; i < leaves; i++) {
      const age = i / (leaves - 1);
      const b = a + i * 2.55 + rng.range(-0.25, 0.25);
      const rise = 1.42 - 1.05 * age + rng.range(-0.08, 0.08);
      const l = (0.85 + 0.55 * h) * rng.range(0.85, 1.08);
      const out = [Math.cos(b), 0, Math.sin(b)];
      const n = [5, 2][detail];
      const rib = [add(head, UP, -0.1 * age)];
      for (let k = 1; k <= n; k++) {
        const angle = rise - (0.7 + 1.35 * age) * ((k - 0.5) / n) ** 1.6;
        rib.push(add(rib[k - 1], [out[0] * Math.cos(angle), Math.sin(angle), out[2] * Math.cos(angle)], l / n));
      }
      for (const p of rib) p[1] = Math.max(p[1], 0.12);
      if (rib.some((p, k) => k > 0 && Math.hypot(...add(p, rib[k - 1], -1)) < 0.02)) continue;
      const dry = age > 0.92 && rng.chance(0.6);
      const color = dry ? 0xc09a62 : shade(rng.pick(GREEN.banana), rng.range(0.9, 1.1), age * 0.08);
      bananaLeaf(mb, rng, detail, rib, [out[2], 0, -out[0]], 0.2 + 0.035 * h, dry ? 0.95 : 0.2 + 0.4 * age, color, 0.95 - 0.3 * age);
    }
  }
}

/** One leaf: halves to both sides of the rib in strips that hang differently where the wind has torn it. */
function bananaLeaf(mb, rng, detail, rib, side, width, droop, color, ao) {
  const n = rib.length - 1;
  const half = (t) => width * Math.min(1, 0.05 + 5 * Math.max(0, t - 0.1)) * Math.sqrt(Math.max(0, 1 - ((t - 0.42) / 0.6) ** 4));
  for (const s of [1, -1]) {
    let twist = 0;
    for (let k = 0; k < n; k++) {
      if (detail === 0 && rng.chance(0.6)) twist = rng.range(-0.24, 0.34);
      const [p, q] = [rib[k], rib[k + 1]];
      const along = unit(add(q, p, -1));
      const edge = (c, w) => add(add(add(c, side, s * w * Math.cos(droop + twist)), UP, -w * Math.sin(droop + twist)), along, w > 0.03 ? 0.14 * w : 0);
      const [w0, w1] = [half(k / n), half((k + 1) / n)];
      if (w0 < 0.03 && w1 < 0.03) continue;
      const corners = w1 < 0.03 ? [p, q, edge(p, w0)] : w0 < 0.03 ? [p, q, edge(q, w1)] : [p, q, edge(q, w1), edge(p, w0)];
      const nrm = cross(add(corners[1], corners[0], -1), add(corners[corners.length - 1], corners[0], -1));
      if (Math.hypot(...nrm) < 1e-7) continue;
      // The front is the upper side.
      if (nrm[1] < 0) corners.reverse();
      mb.face('leaf', corners, { color: k % 2 ? color : shade(color, 0.94), ao, uv: corners.map((c) => [TWIGS.broad.u + s * TWIGS.broad.solid * 0.4, c[1]]) });
    }
  }
}

/** Five round petals around a throat that lies deeper. */
function flower(mb, p, out, r, color) {
  const a = unit(cross(out, Math.abs(out[1]) > 0.8 ? [1, 0, 0] : UP));
  const b = unit(cross(a, out));
  const corners = Array.from({ length: 10 }, (_, i) => {
    const [t, k] = [(i / 10) * TAU, i % 2 ? r : r * 0.62];
    return add(add(add(p, a, Math.cos(t) * k), b, Math.sin(t) * k), out, i % 2 ? 0.024 : 0.018);
  });
  mb.emit('leaf', {
    positions: [...add(p, out, 0.004), ...corners.flat()], normals: [...out, ...corners.flatMap((q) => unit(add(out, add(q, p, -1), 3)))],
    uvs: [0, 0, ...corners.flatMap((_, i) => [0.004 * (i % 3), 0.02 * i])], indices: corners.flatMap((_, i) => [0, ((i + 1) % 10) + 1, i + 1]),
  }, { color, aos: [0.45, ...corners.map(() => 1)] });
}

/** Some flowers on the shells of lobes. */
function flowers(mb, rng, lobes, n, r, color, low = -0.1) {
  for (let i = 0; i < n; i++) {
    const lobe = rng.pick(lobes);
    const [a, e] = [rng.range(0, TAU), rng.range(low, 1)];
    const d = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
    flower(mb, lobe.c.map((v, k) => v + d[k] * lobe.r[k] * 1.08), d, r, color);
  }
}

function hibiscus(mb, rng, detail, variant) {
  const { height, crown } = SPECIES.hibiscus;
  const colors = GREEN.hibiscus;
  const lobes = Array.from({ length: 4 }, (_, i) => {
    const a = (i / 4) * TAU + rng.range(-0.4, 0.4);
    const s = crown * rng.range(0.42, 0.6);
    return { c: [Math.cos(a) * crown * 0.38, rng.range(0.55, 1.15), Math.sin(a) * crown * 0.38], r: [s, s * 1.15, s] };
  });
  lobes.push({ c: [0, height - 0.5, 0], r: [crown * 0.5, 0.48, crown * 0.5] });
  shade0(mb, TWIGS.broad, [0, height * 0.47, 0], [crown * 0.62, height * 0.4, crown * 0.62], colors[0], detail);
  foliage(mb, { rng, lobes, count: [340, 34][detail], twig: TWIGS.broad, ...near(detail, 0.62, 0.42, 0.7, 0.32, 1.4), colors, floor: 0.06, hang: 0.1, stand: [0.4, 0.6][detail], loose: 0.3, core: 0 });
  flowers(mb, rng, lobes, [9, 0][detail], 0.062, [0xd8283a, 0xf2ece0, 0xe88a9c][variant]);
}

/** Yellow oleander ("kaniara"), the tall shrub of temple gardens and courtyards: many stems, narrow leaves, yellow bells. */
function kaniara(mb, rng, detail) {
  const { height, base, crown } = SPECIES.kaniara;
  const lobes = Array.from({ length: 6 }, (_, i) => {
    const t = i / 5;
    const a = i * GOLDEN + rng.range(-0.3, 0.3);
    const s = crown * rng.range(0.42, 0.58);
    const ry = s * rng.range(1, 1.3);
    return { c: [Math.cos(a) * (crown - s) * (1 - 0.6 * t), Math.min(height - ry, base + ry + (height - base - 2 * ry) * t), Math.sin(a) * (crown - s) * (1 - 0.6 * t)], r: [s, ry, s] };
  });
  if (detail === 0) for (const [i, { c }] of lobes.entries()) stem(mb, arc([Math.cos(i * GOLDEN) * 0.05, 0, Math.sin(i * GOLDEN) * 0.05], UP, [c[0], c[1], c[2]], 1), 0.042, 0.016, 3, 0xb5aa94);
  else stem(mb, [[0, 0, 0], [0, 1.2, 0]], 0.07, 0.05, 3, 0xb5aa94);
  shade0(mb, TWIGS.broad, [0, base + 1, 0], [crown * 0.72, 0.85, crown * 0.72], GREEN.kaniara[0], detail);
  shade0(mb, TWIGS.broad, [0, height - 1.15, 0], [crown * 0.6, 0.85, crown * 0.6], GREEN.kaniara[0], detail);
  foliage(mb, { rng, lobes, count: [470, 42][detail], twig: TWIGS.broad, ...near(detail, 0.72, 0.42, 1, 0.42, 2), colors: GREEN.kaniara, floor: base, hang: 0.25, stand: [0.5, 0.8][detail], loose: 0.3, core: 0 });
  flowers(mb, rng, lobes, [9, 0][detail], 0.045, 0xe8c040, -0.2);
}

/** Bougainvillea behind a wall: it climbs up and falls over the top towards -z, where the street is. */
function bougainvillea(mb, rng, detail, variant) {
  const { crown, base } = SPECIES.bougainvillea;
  const bright = [[0xbf3c7e, 0xd4589a, 0xa52f6e, 0xc94b8c], [0xc9593f, 0xd77b56, 0xb54a3c, 0xcf6a4c], [0xa6429a, 0xbd60ae, 0x8f378a, 0xb350a4]][variant];
  // Seen from the street: a mass on top of the wall, tongues hanging down on both sides of it.
  const lobes = [
    { c: [rng.range(-0.3, 0.3), 2.25, 0.25], r: [crown * 0.72, 0.5, 0.62] },
    { c: [-crown * 0.55, 2.0, 0.05], r: [0.62, 0.42, 0.5] },
    { c: [crown * 0.52, 2.08, 0.1], r: [0.66, 0.46, 0.5] },
    { c: [rng.range(-0.6, 0.6), 1.72, -0.28], r: [0.5, 0.52, 0.2] },
    { c: [rng.range(-1, 1), 1.6, -0.24], r: [0.34, 0.44, 0.16] },
  ];
  stem(mb, [[0.1, 0, 0.55], [0, 1, 0.5], [0, 2.2, 0.2]], 0.035, 0.014, 3, BARK.bougainvillea);
  shade0(mb, TWIGS.broad, [0, 2.12, 0.12], [crown * [0.72, 0.8][detail], 0.36, 0.42], GREEN.bougainvillea[0], detail);
  if (detail > 0) {
    foliage(mb, { rng, lobes, count: 48, twig: TWIGS.broad, ...near(detail, 0, 0, 0.66, 0.32, 1.3), colors: [...bright, ...GREEN.bougainvillea.slice(0, 2)], floor: base, hang: 0.55, stand: 0.6, loose: 0.35, core: 0 });
    return;
  }
  // Leaves inside, and around them sprays of bracts of 3 to 4 cm: many small ones, so that no patch of one colour is wider than a hand.
  foliage(mb, { rng, lobes: lobes.map(({ c, r }) => ({ c, r: r.map((v) => v * 0.9) })), count: 112, twig: TWIGS.broad, size: 0.55, spread: 0.42, colors: GREEN.bougainvillea, floor: base, hang: 0.4, stand: 0.45, loose: 0.3, core: 0 });
  foliage(mb, { rng, lobes, count: 268, twig: TWIGS.fine, size: 0.6, spread: 0.3, colors: bright, floor: base, hang: 0.5, stand: 0.7, loose: 0.34, core: 0 });
  foliage(mb, { rng, lobes, count: 150, twig: TWIGS.broad, size: 0.3, spread: 0.44, colors: bright, floor: base, hang: 0.4, stand: 0.8, loose: 0.38, core: 0 });
  // Long shoots stand out from it, with bracts along them that get fewer towards the tip.
  for (let i = 0; i < 7; i++) {
    const a = rng.range(-1, 1);
    const p = [a * crown * 0.72, rng.range(2, 2.4), rng.range(-0.1, 0.4)];
    const d = unit([a * 0.8 + rng.range(-0.3, 0.3), rng.range(0.15, 0.8), rng.range(-0.8, 0.5)]);
    const l = rng.range(0.45, 0.85);
    const points = [p, add(add(p, d, l * 0.55), UP, 0.05), add(add(p, d, l), UP, -0.12)];
    spray(mb, TWIGS.broad, points, [0.008, 0.007, 0.004], unit(cross(d, UP)), { color: 0xa8946c, fold: 0 });
    for (let k = 0; k < 9; k++) {
      const t = (k + 0.4) / 9;
      const foot = t < 0.5 ? mix(points[0], points[1], 2 * t) : mix(points[1], points[2], 2 * t - 1);
      const run = unit(add(add(points[2], points[0], -1).map((v) => v / l), [rng.range(-1, 1), rng.range(-0.8, 0.8), rng.range(-1, 1)]));
      const across = cross(run, Math.abs(run[1]) > 0.9 ? [1, 0, 0] : UP);
      tuft(mb, k % 3 ? TWIGS.fine : TWIGS.broad, foot, add(foot, run, 0.2), unit(across), { size: (k % 3 ? 0.5 : 0.3) * (1 - 0.3 * t), spread: 0.3 }, rng.pick(bright), 0.95, rng);
    }
  }
}

/** Rough bushes of waste ground: small leaves, gaps. */
function bush(mb, rng, detail, variant) {
  const { height, crown } = SPECIES.bush;
  const flat = [1, 0.75, 1.15, 0.6][variant];
  const lobes = Array.from({ length: 5 }, (_, i) => {
    const a = (i / 5) * TAU + rng.range(-0.6, 0.6);
    const s = crown * rng.range(0.3, 0.55);
    return { c: [Math.cos(a) * crown * 0.5, s * flat + rng.range(0.02, 0.35) * height, Math.sin(a) * crown * 0.5], r: [s, s * flat, s] };
  });
  const colors = [GREEN.bush, GREEN.hibiscus, GREEN.weeds, [...GREEN.bush, 0xb0a070]][variant];
  const twig = variant % 2 ? TWIGS.broad : TWIGS.fine;
  shade0(mb, twig, [0, height * 0.34 * flat, 0], [crown * 0.55, height * 0.3 * flat, crown * 0.55], colors[0], detail);
  foliage(mb, { rng, lobes, count: [250, 20][detail], twig, ...near(detail, 0.52, 0.42, 0.72, 0.32, 1.45), colors, floor: 0.03, hang: 0, stand: [0.45, 0.6][detail], loose: 0.4, core: 0 });
}

/** Crown flower (Calotropis, "arakha"): upright grey-green stems with pairs of thick oval leaves. */
function arakha(mb, rng, detail) {
  const { height, crown } = SPECIES.arakha;
  const stems = [6, 3][detail];
  for (let s = 0; s < stems; s++) {
    const a = s * GOLDEN + rng.range(-0.3, 0.3);
    const h = height * rng.range(0.6, 1);
    const d = crown * rng.range(0.25, 0.75);
    const line = arc([Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04], UP, [Math.cos(a) * d, h, Math.sin(a) * d], [2, 1][detail]);
    stem(mb, line, [0.016, 0.02][detail], 0.008, 3, 0xc4c2aa);
    const pairs = [5, 2][detail];
    for (let k = 0; k < pairs; k++) {
      const t = (0.22 + 0.78 * ((k + 0.7) / pairs)) * (line.length - 1);
      const j = Math.min(line.length - 2, Math.floor(t));
      const p = mix(line[j], line[j + 1], t - j);
      const b = a + k * 1.57;
      for (const w of [0, Math.PI]) {
        const dir = unit([Math.cos(b + w), rng.range(0.35, 0.9), Math.sin(b + w)]);
        const l = rng.range(0.14, 0.2) * [1.15, 1.9][detail];
        leafShape(mb, TWIGS.broad, p, dir, unit([-dir[2], 0, dir[0]]), [[0, 0], [l * 0.32, l * 0.5], [0, l], [-l * 0.32, l * 0.5]], { color: shade(rng.pick(GREEN.arakha), rng.range(0.88, 1.08)), ao: 0.72 + 0.28 * (p[1] / height) });
      }
    }
  }
}

/**
 * One tuft from its foot to its tip: a fan of leaves true to scale, or from farther away a plain triangle with `width` to either side.
 * `lit`: from where it takes its light, if not from above.
 */
function tuft(mb, twig, foot, tip, side, { size, spread = 0, width = 0, lit = null }, color, ao, rng) {
  const l = Math.hypot(tip[0] - foot[0], tip[1] - foot[1], tip[2] - foot[2]);
  const v = rng.range(0, 2);
  const half = rng.chance(0.5) ? 1 : -1;
  const plain = () => ({ corners: [add(foot, side, -width), tip, add(foot, side, width)], uvs: [twig.u + half * 0.05, v - width / size, twig.u + half * Math.min(twig.half * 1.1, 0.05 + l / size), v, twig.u + half * 0.05, v + width / size] });
  const { corners, uvs } = spread ? fan(twig, foot, unit(add(tip, foot, -1)), side, { size, spread, v, half, lean: rng.chance(0.5) ? 1 : -1 }) : plain();
  const nrm = unit(cross(add(corners[1], corners[0], -1), add(corners[2], corners[0], -1)));
  const flip = lit ? nrm[0] * lit[0] + nrm[1] * lit[1] + nrm[2] * lit[2] < 0 : nrm[1] < 0;
  const face = flip ? nrm.map((k) => -k) : nrm;
  // Pieces of a hedge are squeezed to the length of their run: no part of the normal may look against the face, then it stays in front.
  const n = lit ? unit(lit.map((v, i) => ((v + 0.35 * face[i]) * face[i] < 0 ? 0 : v + 0.35 * face[i]))) : unit(add(face, UP, 0.8));
  mb.emit(twig.material, { positions: corners.flat(), normals: [...n, ...n, ...n], uvs, indices: flip ? [0, 2, 1] : [0, 1, 2] }, { color, aos: (spread ? [ao * 0.65, ao, ao] : [ao * 0.7, ao, ao * 0.7]).map(airy) });
}

/** Weeds at the foot of walls and in corners: low rosettes and seedlings. */
function weeds(mb, rng, detail, variant) {
  const { crown } = SPECIES.weeds;
  const plants = [11, 3][detail];
  for (let i = 0; i < plants; i++) {
    const a = i * GOLDEN;
    const d = crown * Math.sqrt((i + 0.4) / plants) * 0.85;
    const foot = [Math.cos(a) * d, 0, Math.sin(a) * d * [1, 0.55, 1, 0.4][variant]];
    const h = rng.range(0.1, 0.36) * (1 - 0.4 * (i / plants));
    const n = [5, 3][detail];
    for (let k = 0; k < n; k++) {
      const b = a * 3 + (k / n) * TAU + rng.range(-0.3, 0.3);
      const out = unit([Math.cos(b), rng.range(0.8, 2.2), Math.sin(b)]);
      tuft(mb, variant % 2 ? TWIGS.fine : TWIGS.broad, foot, add(foot, out, h * 1.25), [Math.sin(b), 0, -Math.cos(b)], detail === 0 ? { size: 0.2 + h * 1.25, spread: 0.32 } : { size: 0.9, width: h * 0.8 }, shade(rng.pick(GREEN.weeds), rng.range(0.85, 1.1)), 0.9, rng);
    }
  }
}

/** Tufts of tall grass, half dry. */
function grass(mb, rng, detail) {
  const { height, crown } = SPECIES.grass;
  const blades = [42, 8][detail];
  for (let i = 0; i < blades; i++) {
    const a = i * GOLDEN;
    const d = crown * 0.42 * Math.sqrt((i + 0.5) / blades);
    const lean = 0.12 + 0.75 * ((i + 0.5) / blades) + rng.range(-0.1, 0.1);
    const h = height * rng.range(0.55, 1.05);
    const dir = [Math.cos(a), 0, Math.sin(a)];
    const w = [0.011, 0.05][detail];
    const foot = [dir[0] * d, 0, dir[2] * d];
    const tip = add(add(foot, UP, h * (1 - 0.18 * lean)), dir, h * 0.9 * lean);
    const corners = [add(foot, [dir[2], 0, -dir[0]], w), tip, add(foot, [dir[2], 0, -dir[0]], -w)];
    if (cross(add(corners[1], corners[0], -1), add(corners[2], corners[0], -1))[1] < 0) corners.reverse();
    mb.face('frond', corners, { color: shade(rng.pick(GREEN.grass), rng.range(0.85, 1.12)), aos: corners.map((c) => (c === tip ? 1 : 0.65)), uv: corners.map((c) => (c === tip ? [0, h] : [0, 0])) });
  }
}

/**
 * One metre of a clipped hedge, half a metre deep. Close to the eye a dark body stands behind two layers of twigs, which the shears
 * have cut to a plane: where both have a gap one looks into the dark. Short shoots have grown out of it since.
 */
function hedge(mb, rng, detail, variant) {
  const h = [1.12, 1.1, 1.13][variant];
  const [z, top] = [0.21, h - 0.05];
  if (detail > 0) {
    // The body shows the twig as a whole: nearly closed, with leaves on it.
    const v = rng.range(0, 1);
    const side = (corners, ao) => mb.face('leaf', corners, { color: shade(GREEN.hedge[1], 0.95), aos: ao.map(airy), uv: [[-0.4, v], [-0.4, v + 1], [0.4, v + 1], [0.4, v]] });
    side([[-0.5, 0.02, z], [0.5, 0.02, z], [0.5, top, z], [-0.5, top, z]], [0.4, 0.4, 0.85, 0.85]);
    side([[0.5, 0.02, -z], [-0.5, 0.02, -z], [-0.5, top, -z], [0.5, top, -z]], [0.4, 0.4, 0.85, 0.85]);
    side([[-0.5, top, z], [0.5, top, z], [0.5, top, -z], [-0.5, top, -z]], [0.9, 0.9, 0.9, 0.9]);
  } else clipped(mb, rng, z, top);
  const n = [24, 5][detail];
  const l = [0.27, 0.6][detail];
  for (let i = 0; i < n; i++) {
    // Around the section: up one flank, over the top, down the other. Close to the eye half of them break the upper edge.
    const s = detail === 0 && i % 2 ? h + rng.range(0, 0.5) : rng.float() * (2 * h + 0.5);
    const x = -0.5 + (i + rng.float()) / n;
    const [p, out] = s < h ? [[x, Math.max(0.16, s), -z], [0, 0.1, -1]] : s < h + 0.5 ? [[x, top, s - h - 0.25], [0, 1, 0]] : [[x, Math.max(0.16, 2 * h + 0.5 - s), z], [0, 0.1, 1]];
    const run = unit(add(add([rng.range(-1, 1), rng.range(-0.3, 0.6), 0], out, 0.35), UP, 0.1));
    const across = cross(run, out);
    if (Math.hypot(...across) < 0.2) continue;
    const foot = add(p, run, -l * 0.35);
    const tip = add(add(p, run, l * 0.6), out, 0.03);
    if (tip[1] < 0.03 || foot[1] < 0.03) continue;
    tuft(mb, TWIGS.broad, foot, tip, unit(across), detail === 0 ? { size: rng.range(0.34, 0.46), spread: 0.32, lit: unit([rng.range(-0.3, 0.3), 0.3 + out[1], out[2] || rng.range(-0.8, 0.8)]) } : { size: 1.1, width: l * 0.42 }, shade(rng.pick(GREEN.hedge), rng.range(...[[0.84, 1], [0.88, 1.14]][detail])), 0.62 + 0.38 * (p[1] / h), rng);
  }
}

/** The clipped faces of a metre of hedge: leaves of 4 to 6 cm to both sides of twigs that lean this way and that. */
function clipped(mb, rng, z, top) {
  const { u } = TWIGS.broad;
  const s = 0.48;
  const reach = 0.42;
  const w = reach * s;
  // Light falls on leaves that look in all directions, not on a plane.
  const sheet = (corners, normals, uvs, color, aos) => mb.emit('leaf', { positions: corners.flat(), normals: normals.flatMap(unit), uvs: uvs.flat(), indices: [0, 1, 2, 0, 2, 3] }, { color, aos: aos.map(airy) });
  const color = (light) => shade(GREEN.hedge[0], light * rng.range(0.95, 1.05));
  for (const k of [1, -1]) {
    // [middle of the strip, its left and right edge compared with the reach of the leaves, layer]
    const strips = [[-0.34, -1, 1, 0], [0, -1, 1, 0], [0.34, -1, 1, 0], [-0.5, 0, 1, 1], [-0.17, -1, 1, 1], [0.17, -1, 1, 1], [0.5, -1, 0, 1]];
    for (const [x, l, r, front] of strips) {
      const v = rng.range(0, 2);
      const lean = l * r < 0 ? rng.range(-0.1, 0.1) : 0;
      const depth = z - 0.045 + 0.035 * front;
      const [low, high] = [depth + rng.range(-0.008, 0.008), depth + rng.range(-0.008, 0.012)];
      const end = top + rng.range(-0.025, 0.02);
      const at = (e, y, d) => [(x + e * w + (y < 0.1 ? -lean : lean)) * k, y, d * k];
      const n = (e, y) => [(e * 0.25 + rng.range(-0.12, 0.12)) * k, y, k];
      const dark = 0.66 + 0.34 * front;
      sheet([at(l, 0.01, low), at(r, 0.01, low), at(r, end, high), at(l, end, high)], [n(l, 0.1), n(r, 0.1), n(r, 0.3), n(l, 0.3)], [[u + l * reach, v], [u + r * reach, v], [u + r * reach, v + end / s], [u + l * reach, v + end / s]], color(0.86), [0.4 * dark, 0.4 * dark, dark, dark]);
    }
  }
  // The top: twigs across it, their leaves to both sides.
  for (const [x, front] of [[-0.31, 0], [0.02, 0], [0.35, 0], [-0.14, 1], [0.18, 1]]) {
    const v = rng.range(0, 2);
    const y = top - 0.02 + 0.03 * front;
    const [d, turn] = [z + 0.015 * front, rng.range(-0.06, 0.06)];
    const n = (e, f) => [e * 0.25, 1, f * 0.55];
    sheet([[x - w + turn, y, d], [x + w + turn, y, d], [x + w - turn, y, -d], [x - w - turn, y, -d]], [n(-1, 1), n(1, 1), n(1, -1), n(-1, -1)], [[u - reach, v], [u + reach, v], [u + reach, v + (2 * d) / s], [u - reach, v + (2 * d) / s]], color(1), [0.8, 0.8, 0.8, 0.8].map((q) => q + 0.2 * front));
  }
  // The dark inside.
  const [d, y] = [z - 0.085, top - 0.06];
  const dark = (corners, aos) => mb.face(FAR_LEAVES.material, corners, { color: solidly(shade(GREEN.hedge[1], 0.66)), aos: aos.map(airy), uv: corners.map(planar) });
  for (const k of [1, -1]) {
    dark([[-0.5 * k, 0, d * k], [0.5 * k, 0, d * k], [0.5 * k, y, d * k], [-0.5 * k, y, d * k]], [0.3, 0.3, 0.45, 0.45]);
    dark([[0.5 * k, 0, d * k], [0.5 * k, 0, -d * k], [0.5 * k, y, -d * k], [0.5 * k, y, d * k]], [0.3, 0.3, 0.45, 0.45]);
  }
  dark([[-0.5, y, d], [0.5, y, d], [0.5, y, -d], [-0.5, y, -d]], [0.5, 0.5, 0.5, 0.5]);
}

const BUILDERS = { papaya, banana, kaniara, hibiscus, bougainvillea, bush, arakha, weeds, grass };

const make = (kind, build, variant) => (detail) => {
  const mb = new MeshBuilder();
  build(mb, new Rng('plot-plant', kind, variant), detail, variant);
  return mb.build();
};

/** Low plants by name. @type {Record<string, (detail: 0 | 1) => import('../shared/mesh_builder.js').MeshPart[]>} */
export const shrubs = Object.fromEntries([
  ...Object.entries(BUILDERS).flatMap(([kind, build]) => Array.from({ length: SPECIES[kind].variants }, (_, v) => [`${kind}_${v}`, make(kind, build, v)])),
  ...[0, 1, 2].map((v) => [`hedge_${v}`, make('hedge', hedge, v)]),
]);
