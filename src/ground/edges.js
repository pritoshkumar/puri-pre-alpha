// What happens where one kind of ground meets another, or a wall: kerb stones with real faces, the edge courses of plazas,
// platform fronts, sand that gathers in corners and creeps from bare soil over a road.
//
// How coplanar surfaces are avoided. Kerb stones are cut out of the raised surface, nothing lies on top of anything. Soil
// against a wall is a thin wedge: up to CREST high, and its free edge dives DIVE below the ground, so that it crosses the
// ground at an angle instead of lying in it. Sand on paved ground is a cut-out card a few millimetres above it (cards.js).
// Neither changes the height a person stands on by more than 2 cm.

import { strip, THINGS } from './cards.js';
import { insetOf, moveIn } from './outline.js';
import { drift, hash, soilTone, TAG } from './partition.js';
import { planar } from './sheets.js';

export const CREST = 0.018;
const DIVE = 0.004;
/** Faces end this far below the lower ground, so that no light shows under them. */
const FOOT = 0.03;

const local = [1, 1, 1];

/**
 * How raised ground ends. Widths and stone sizes are MODELLED on common Indian practice; see docs/references/ground.md.
 * @type {Record<string, {width: number, chamfer: number, face: string, top: string}>}
 */
const ENDS = {
  sidewalk: { width: 0.15, chamfer: 0.018, face: 'kerb', top: 'kerb' },
  median: { width: 0.15, chamfer: 0.018, face: 'kerb', top: 'kerb' },
  plaza: { width: 0.18, chamfer: 0.01, face: 'kerb', top: 'kerb' },
  platform: { width: 0.45, chamfer: 0.02, face: 'concrete', top: 'concrete' },
};
const EDGING = 0.1; // m: the plain cast edge at the back of a paved strip
const BARE = 0.8; // tint of stones without paint: the `kerb` texture shows them with some whitewash on
const STRIPE = 0.75; // m: length of the black and white fields on painted kerbs
const CHIP = { luck: 0.62, off: 0.003, top: 0.11 }; // share of the halves of painted fields that are chipped; m the card floats, and reaches back from the arris

/**
 * Kerb stones, edge courses and platform fronts of one raised surface.
 * @param {import('./sheets.js').Sheets} sheets
 * @param {import('./partition.js').Ground} ground
 * @param {import('./outline.js').Outline[]} outlines of its loops
 * @param {0 | 1 | 2} lod
 * @param {(them: object) => 'plain' | 'striped'} paint
 * @param {import('./dressing.js').Env['later']} [later] for the places where paint has come off
 * @returns {number[][]} what is left of the surface inside its kerb stones
 */
export function buildKerbs(sheets, ground, outlines, lod, paint, later = []) {
  const end = ENDS[ground.kind];
  if (!end || !outlines.some((o) => o.has(TAG.DOWN))) return ground.loops;
  const { relief } = sheets;
  const tone = 0.86 + 0.14 * hash(Math.round(ground.loops[0][0]), Math.round(ground.loops[0][1]), 31);
  // The back of a paved strip towards the lots or the soil behind it is a plain cast edge, everywhere else there are kerb stones.
  const paved = ground.kind === 'sidewalk' || ground.kind === 'plaza';
  const isKerb = (them) => !paved || them.kind === 'roadway' || them.kind === 'plaza';
  const stones = lod < 2 ? insetOf(outlines, (o, i) => (o.tag(i) !== TAG.DOWN ? 0 : isKerb(o.beyond[i]) ? end.width : EDGING)) : null;
  (stones?.outlines ?? outlines).forEach((o, l) => {
    const widthAt = (i) => (stones ? stones.widths[l][i] : 0);
    const striped = (i) => lod === 0 && ground.kind !== 'platform' && isKerb(o.beyond[i]) && paint(o.beyond[i]) === 'striped';
    // The arris is taken off, except where thick paint covers it.
    const arris = Array.from({ length: o.count }, (_, i) => (lod === 0 && widthAt(i) > 0 && !striped(i) ? end.chamfer : 0));
    const slim = arris.some((w) => w > 0) ? moveIn(o, arris) : null;
    let along = 0;
    const chips = [];
    for (let i = 0; i < o.count; i++) {
      const width = widthAt(i);
      if (width === 0 && stones?.moved[l][i].gone) {
        const [from, to] = slim ? [slim[i].from, slim[i].to] : [[o.x(i), o.z(i)], [o.x(i + 1), o.z(i + 1)]];
        cornerStone(sheets, ground.lift, from, to, stones.moved[l][i].to, end.top, tone);
      }
      if (o.tag(i) !== TAG.DOWN) {
        along = 0;
        continue;
      }
      const them = o.beyond[i];
      const kerb = isKerb(them);
      const face = kerb ? end.face : 'concrete_road';
      const top = kerb ? end.top : 'concrete_road';
      const [ux, uz, len] = [o.ux[i], o.uz[i], o.len[i]];
      const [A, B] = [[o.x(i), o.z(i)], [o.x(i + 1), o.z(i + 1)]];
      const chamfer = slim ? arris[i] : 0;
      const [p1, q1] = chamfer > 0 ? [slim[i].from, slim[i].to] : [A, B];
      const [p2, q2] = width > 0 ? [stones.moved[l][i].from, stones.moved[l][i].to] : [A, B];
      const stops = relief.stops(...A, ...B);
      // Stones of one metre: what one looks like is decided for one to five of them at a time.
      const own = (k, salt) => hash(Math.round(A[0] * 4), Math.round(A[1] * 4) + k * 7919, salt);
      const paints = striped(i);
      if (paints) for (let k = Math.ceil(along / STRIPE + 1e-6); k * STRIPE < along + len - 1e-3; k++) stops.push((k * STRIPE - along) / len);
      else if (lod === 0 && kerb) for (let k = Math.ceil(along + 0.3); k < along + len - 0.3; k++) if (own(k, 32) < 0.36) stops.push((k - along) / len);
      stops.sort((a, b) => a - b);
      const at = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      for (let k = 0; k + 1 < stops.length; k++) {
        const [t0, t1] = [stops[k], stops[k + 1]];
        if (t1 - t0 < 1e-5) continue;
        const [e0, e1] = [at(A, B, t0), at(A, B, t1)];
        const [y0, y1] = [relief.at(...e0), relief.at(...e1)];
        const [u0, u1] = [along + len * t0, along + len * t1];
        const stone = Math.round(u0 * 2);
        const k0 = (lod === 0 ? tone * (0.8 + 0.2 * own(stone, 33)) : tone * 0.9) * BARE;
        let color = [k0, k0 * 0.985, k0 * 0.96];
        // Paint goes with the stretch, and single fields have lost theirs.
        const painted = paints && own(Math.floor(u0 / 9), 34) > 0.2 && own(stone, 35) > 0.12;
        if (painted) {
          const white = Math.floor((u0 + u1) / 2 / STRIPE) % 2 === 0;
          const worn = own(stone, 36);
          color = white ? [0.68 + 0.18 * worn, 0.67 + 0.175 * worn, 0.625 + 0.17 * worn] : [0.27 + 0.14 * worn, 0.265 + 0.135 * worn, 0.255 + 0.13 * worn];
          // Two chances in every field.
          if (width > CHIP.top) for (const [f, salt] of [[0.08, 39], [0.54, 41]]) if (own(stone, salt) < CHIP.luck) chips.push({ s: len * (t0 + (t1 - t0) * (f + 0.38 * own(stone, salt + 1))), k: own(stone, salt + 4), ux, uz, len, A, low: them.lift });
        }
        // Splashed with soil at the foot.
        const foot = [color[0] * 0.8, color[1] * 0.74, color[2] * 0.66];
        const h = ground.lift;
        const low = them.lift - FOOT;
        const v = low - h;
        // Seen from the road the end of the edge is on the left.
        sheets.quad(face, [e1[0], y1 + low, e1[1]], [e0[0], y0 + low, e0[1]], [e0[0], y0 + h - chamfer, e0[1]], [e1[0], y1 + h - chamfer, e1[1]],
          [uz, 0, -ux], [u1, v, u0, v, u0, -chamfer, u1, -chamfer], lod === 0 ? [foot, foot, color, color] : color, FACE_AO);
        if (width === 0) continue;
        const [j0, j1] = [at(p2, q2, t0), at(p2, q2, t1)];
        // Where the arris has been knocked off, the slope reaches further back; the stone stays as high as it is walked on.
        const back = chamfer > 0 && !painted && own(stone, 37) < 0.22 ? Math.min(0.7, (0.05 + 0.03 * own(stone, 38) - chamfer) / (width - chamfer)) : 0;
        const [i0, i1] = [[p1, q1, t0], [p1, q1, t1]].map(([p, q, t], n) => at(at(p, q, t), n === 0 ? j0 : j1, back));
        if (chamfer > 0) {
          sheets.quad(face, [e1[0], y1 + h - chamfer, e1[1]], [e0[0], y0 + h - chamfer, e0[1]], [i0[0], y0 + h, i0[1]], [i1[0], y1 + h, i1[1]],
            [uz * 0.707, 0.707, -ux * 0.707], [u1, -chamfer, u0, -chamfer, u0, 0, u1, 0], color, OPEN);
        }
        // u follows the stones along the edge; at mitred corners the inner line starts later than the outer one.
        const run = (p) => along + (p[0] - A[0]) * ux + (p[1] - A[1]) * uz;
        sheets.quad(top, [i1[0], y1 + h, i1[1]], [i0[0], y0 + h, i0[1]], [j0[0], relief.at(...j0) + h, j0[1]], [j1[0], relief.at(...j1) + h, j1[1]],
          UP, [run(i1), 0, run(i0), 0, run(j0), width, run(j1), width], color, OPEN);
      }
      along += len;
    }
    if (chips.length) later.push({ turn: 0, cost: chips.length * 4, draw: (share) => chips.forEach((c, n) => hash(n, chips.length, 42) < share && chipped(sheets, ground.lift, c)) });
  });
  return stones?.inner ?? ground.loops;
}

/** Paint that has come off around the arris of a kerb: one card, half of it on the top and half on the face. */
function chipped(sheets, lift, { s, k, ux, uz, len, A, low }) {
  const { relief } = sheets;
  const { u, v, half } = THINGS.flake[k < 0.5 ? 0 : 1];
  const [s0, s1] = [Math.max(0, s - half), Math.min(len, s + half)];
  if (s1 - s0 < 0.08) return;
  const way = (k * 4) % 1 < 0.5 ? 1 : -1;
  const down = Math.min(half, lift - low - 0.02);
  // Seen from above the ground lies on the left of an edge, the lower side on its right.
  const at = (d, aside, y) => {
    const [x, z] = [A[0] + ux * d - uz * aside, A[1] + uz * d + ux * aside];
    return [x, relief.at(A[0] + ux * d, A[1] + uz * d) + lift + y, z];
  };
  const uvOf = (d, w) => [u + (d - s) * way, v + w];
  const { off, top } = CHIP;
  const tone = 0.86 + 0.14 * k;
  const color = [tone, tone, tone];
  const [front0, front1] = [at(s0, -off, off), at(s1, -off, off)];
  sheets.quad('grit', front1, front0, at(s0, top, off), at(s1, top, off), UP, [...uvOf(s1, 0), ...uvOf(s0, 0), ...uvOf(s0, top), ...uvOf(s1, top)], color, OPEN);
  sheets.quad('grit', at(s1, -off, off - down), at(s0, -off, off - down), front0, front1, [uz, 0, -ux], [...uvOf(s1, -down), ...uvOf(s0, -down), ...uvOf(s0, 0), ...uvOf(s1, 0)], color, OPEN);
}

/** A short edge without a kerb of its own that has vanished between the kerb stones on both sides: the stone there is whole. */
function cornerStone(sheets, lift, from, to, tip, material, k) {
  const at = ([x, z]) => [x, sheets.relief.at(x, z) + lift, z];
  sheets.triangle(material, at(to), at(from), at(tip), UP, [0.1, 0, 0, 0, 0, 0.1], [k, k, k], [1, 1, 1]);
}

const UP = [0, 1, 0];
const OPEN = [1, 1, 1, 1];
const FACE_AO = [0.62, 0.62, 1, 1];

/**
 * What gathers along an edge: a thin wedge of soil, or a card with sand that thins out (cards.js).
 * @typedef {object} Trim
 * @property {'sand' | null} card
 * @property {string} [material]  wedges only: material, tint, and whether it is coloured like the soil at the place
 * @property {boolean} [soil]
 * @property {number} [crest]     wedges only: height at the edge
 * @property {number} [back]      wedges only: reach beyond the edge, for strips that lie across a border
 * @property {number} min         narrowest and widest reach into the surface
 * @property {number} max
 * @property {number} grain       size of its irregularities in metres, 0 for a straight strip
 * @property {number} ao          ambient visibility at the edge
 */

const earthUv = planar();
/** Contact with a wall: the same picture as the ground beside it, so that only the shape and the shade show. */
const contact = (mat) => ({ card: null, material: mat, soil: mat === 'earth', crest: CREST * 0.9, back: 0, min: 0.42, max: 0.42, grain: 0, ao: 0.55 });
const CONTACT = { earth: contact('earth'), grass: contact('grass'), sand_dry: contact('sand_dry'), sand_wet: contact('sand_wet'), rail_ballast: contact('rail_ballast') };
const BANK = { ...contact('earth'), crest: CREST * 0.8, min: 0.2, max: 0.2, ao: 0.7 };
const LAWN = { card: null, material: 'grass', soil: false, crest: CREST, back: 0.25, min: 0.05, max: 0.3, grain: 0.8, ao: 1 };
const AT_WALL = { card: 'sand', min: 0.1, max: 0.55, grain: 1.3, ao: 0.6 };
const AT_KERB = { card: 'sand', min: 0.1, max: 0.75, grain: 1.7, ao: 0.75 };
const AT_JOINT = { card: 'sand', min: 0.05, max: 0.42, grain: 1.2, ao: 1 };
const AT_SOIL = { card: 'sand', min: 0.3, max: 1.05, grain: 2.1, ao: 1 };

/**
 * Which trim lies along an edge of a surface.
 * @param {{kind: string, mat: string, paved: boolean}} own
 * @param {{mat: string} | null} them the neighbour, where it is known
 */
function trimFor(own, tag, them) {
  const { kind, mat, paved } = own;
  if (kind === 'water') return null;
  if (tag === TAG.WALL) return paved ? AT_WALL : (CONTACT[mat] ?? null);
  if (tag === TAG.UP) return paved ? AT_KERB : mat === 'earth' ? BANK : null;
  if (tag !== TAG.FLUSH) return null;
  if (kind === 'grass') return LAWN;
  if (!paved || (kind === 'roadway' && them?.kind === 'roadway' && them.mat === mat)) return null; // traffic keeps it clean
  return them && (them.mat === 'earth' || them.mat === 'grass' || them.mat === 'sand_dry') ? AT_SOIL : AT_JOINT;
}

/**
 * Loose material along the edges of one surface. Only for level 0: from 90 m away none of it is as high as a pixel.
 * @param {import('./sheets.js').Sheets} sheets
 * @param {{kind: string, mat: string, lift: number, paved: boolean}} own
 * @param {import('./outline.js').Outline[]} outlines
 * @param {{limit?: (x: number, z: number) => number, soft?: (x: number, z: number) => number, done?: (x: number, z: number) => boolean}} [place]
 *   limit: widest reach allowed at a place (drains stay visible); soft: 0..1 how much of the neighbour is bare soil there;
 *   done: somebody else sees to an edge at the same height here
 */
export function buildTrims(sheets, own, outlines, { limit = () => Infinity, soft = () => 1, done = () => false } = {}) {
  const { relief } = sheets;
  const place = { limit, soft };
  for (const o of outlines) {
    let kinds = null;
    for (let i = 0; i < o.count; i++) {
      const tag = o.tag(i);
      if (tag !== TAG.WALL && tag !== TAG.UP && tag !== TAG.FLUSH) continue;
      if (tag === TAG.FLUSH && done(o.x(i), o.z(i)) && done(o.x(i + 1), o.z(i + 1))) continue;
      const trim = trimFor(own, tag, o.beyond?.[i] ?? null);
      if (trim) (kinds ??= new Array(o.count).fill(null))[i] = trim;
    }
    if (!kinds) continue;
    const stops = kinds.map((w, i) => (w && o.len[i] >= 0.02 ? stations(relief, w, o, i, sheets.ease) : null));
    const starts = [];
    let run = hash(Math.round(o.x(0) * 10), Math.round(o.z(0) * 10), 172) * 2;
    for (let i = 0; i < o.count; i++) {
      starts.push(run);
      run += o.len[i];
    }
    stops.forEach((mine, i) => {
      if (!mine) return;
      const before = (i + o.count - 1) % o.count;
      const after = (i + 1) % o.count;
      // The same trim on both sides of a corner is mitred.
      const from = joint(o, before, stops[before] && kinds[before] === kinds[i] ? stops[before] : null, mine, 1);
      const to = joint(o, i, mine, stops[after] && kinds[after] === kinds[i] ? stops[after] : null, 0);
      if (kinds[i].card) fringeAlong(sheets, own.lift, kinds[i], o, i, mine, from, to, place, starts[i]);
      else wedgeAlong(sheets, relief, own.lift, kinds[i], o, i, mine, from, to);
    });
  }
}

const STEP = { card: 2.2, wedge: 0.9 }; // m between the points of a ragged strip
const MERGE = 0.12; // m

/** Where the points of a strip lie along edge i, as parameters 0..1. */
function stations(relief, w, o, i, ease) {
  const len = o.len[i];
  const parts = w.grain > 0 ? Math.max(1, Math.round(len / ((w.card ? STEP.card : STEP.wedge) * ease))) : 1;
  const even = [];
  for (let k = 0; k <= parts; k++) even.push(k / parts);
  if (relief.flat) return even;
  const all = [...relief.stops(o.x(i), o.z(i), o.x(i + 1), o.z(i + 1)), ...even].sort((a, b) => a - b);
  const out = [0];
  for (const t of all) if ((t - out.at(-1)) * len > MERGE && (1 - t) * len > MERGE) out.push(t);
  out.push(1);
  return out;
}

/**
 * How a strip turns the corner between edge e and the next one: displacement per metre inwards, and how far it may reach
 * inwards and backwards before its line would pass the neighbouring point and the strip fold over.
 * @param {number[] | null} p stations of edge e, null when the strip does not continue there
 * @param {number[] | null} q the same for the next edge
 */
function joint(o, e, p, q, own) {
  const f = (e + 1) % o.count;
  const d = o.corner(e, p ? 1 : 0, q ? 1 : 0, own, [0, 0]);
  let [inner, outer] = [Infinity, Infinity];
  const check = (room, along) => {
    if (along > 1e-6) inner = Math.min(inner, room / along);
    else if (along < -1e-6) outer = Math.min(outer, -room / along);
  };
  const share = (stops, part) => part * (stops.length === 2 ? 0.45 : 0.9);
  if (p) check(share(p, 1 - p.at(-2)) * o.len[e], -(d[0] * o.ux[e] + d[1] * o.uz[e]));
  if (q) check(share(q, q[1]) * o.len[f], d[0] * o.ux[f] + d[1] * o.uz[f]);
  return { d, inner, outer };
}

function fringeAlong(sheets, lift, w, o, i, stops, from, to, { limit, soft }, start) {
  const [ax, az, ux, uz, len] = [o.x(i), o.z(i), o.ux[i], o.uz[i], o.len[i]];
  const middle = { d: [-uz, ux], inner: Infinity };
  strip(sheets, lift, w.card, stops.map((t) => {
    const [x, z] = [ax + ux * len * t, az + uz * len * t];
    const { d: [dx, dz], inner } = t === 0 ? from : t === 1 ? to : middle;
    const k = shape(x, z, w.grain);
    // Beside a paved lot there is less sand than beside open soil.
    const s = w === AT_SOIL ? soft(x, z) : 1;
    const [min, max] = s < 1 ? [AT_JOINT.min + (w.min - AT_JOINT.min) * s, AT_JOINT.max + (w.max - AT_JOINT.max) * s] : [w.min, w.max];
    return { x, z, dx, dz, reach: Math.min(inner, Math.max(0.02, Math.min(limit(x, z), min + (max - min) * k))), u: start + len * t, ao: w.ao };
  }));
}

function wedgeAlong(sheets, relief, lift, w, o, i, stops, from, to) {
  const [ax, az, ux, uz, len] = [o.x(i), o.z(i), o.ux[i], o.uz[i], o.len[i]];
  const middle = { d: [-uz, ux], inner: Infinity, outer: Infinity };
  const sheet = sheets.sheet(w.material);
  const rows = w.back > 0 ? 3 : 2;
  sheet.reserve(stops.length * rows, (stops.length - 1) * (rows - 1) * 6);
  const base = sheet.count;
  const tilt = w.crest / Math.max(0.12, (w.min + w.max) / 2);
  local.fill(1);
  for (const t of stops) {
    const x = ax + ux * len * t;
    const z = az + uz * len * t;
    const { d: [mx, mz], inner, outer } = t === 0 ? from : t === 1 ? to : middle;
    const k = w.grain > 0 ? shape(x, z, w.grain) : 0.5;
    const reach = Math.min(inner, Math.max(0.015, w.min + (w.max - w.min) * k));
    // Where there is little of it the crest sinks into the ground as well, and the strip breaks off.
    const crest = w.grain > 0 ? (w.crest + DIVE) * Math.min(1, 0.6 + 2.4 * k) * (0.6 + 0.4 * k) - DIVE : w.crest;
    if (w.soil) soilTone(x, z, local);
    const put = (d, y, ao, slant) => {
      const px = x + mx * d;
      const pz = z + mz * d;
      sheet.vertex(px, relief.at(px, pz) + lift + y, pz, -uz * slant, 1, ux * slant, earthUv[0] * px + earthUv[1] * pz, earthUv[3] * px + earthUv[4] * pz, local[0], local[1], local[2], ao);
    };
    if (rows === 3) put(-Math.min(outer, w.back * (0.6 + 0.4 * k)), -DIVE, 1, -tilt * 0.5);
    put(0, crest, w.ao, rows === 3 ? 0 : tilt);
    put(reach, -DIVE, 1, tilt);
  }
  for (let k = 0; k + 1 < stops.length; k++) {
    for (let row = 0; row + 1 < rows; row++) {
      const p = base + k * rows + row;
      const q = p + rows;
      // Next to a sharp corner only one of the diagonals lies inside the quad.
      if (sheet.isUp(q, p + 1, q + 1)) {
        if (sheet.isUp(p, p + 1, q)) sheet.triangle(p, p + 1, q);
        sheet.triangle(q, p + 1, q + 1);
      } else {
        if (sheet.isUp(p, p + 1, q + 1)) sheet.triangle(p, p + 1, q + 1);
        if (sheet.isUp(p, q + 1, q)) sheet.triangle(p, q + 1, q);
      }
    }
  }
}

/** 0..1, ragged at three scales, zero over part of the length. */
export function shape(x, z, size) {
  const v = 0.62 * drift(x, z, size * 3.4, 2) + 0.5 * drift(x, z, size, 1) + 0.42 * drift(x, z, size * 0.32, 6) - 0.42;
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}
