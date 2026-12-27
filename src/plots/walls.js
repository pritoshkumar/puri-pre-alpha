// Draws walls, fences and posts of the layout, and says what of them is solid.
//
// Panels of grilles, bamboo and hedges are shapes of panels.js and shrubs.js that things.js puts in their places; everything
// that follows the line exactly is drawn here, at level 0 for close by and at level 1 for across the street and beyond. For
// what is left of the walls from afar see far.js. Distances along a line are counted from its start, heights from the ground.

import { prism } from '../shared/colliders.js';
import { placement } from '../shared/mesh_builder.js';
import { Rng } from '../shared/rng.js';
import { simplify } from './far.js';
import { BAMBOO, HEDGE, LEAF, PANELS, PANEL_HEIGHT } from './panels.js';
import { QUARTER } from './rules.js';
import { GREEN } from './species.js';
import { edgesOf, measure } from './strokes.js';
import { Side, age, weathered } from './wear.js';

const BED = 0.2; // m that everything goes down into the ground
const BARE = 0xbce2e6; // tint of bricks in the open, as in src/arch/skin.js
const SHEET = { width: 0.88, half: 0.004, height: [1.65, 2.05] };
const WIRE = { half: 0.05, height: 1.25, pitch: 2.6 };
/** Half thickness and height of what is solid; panels are stretched or pressed a little along the line to fit, never lower. */
const SOLID = Object.freeze({ bamboo: [0.04, 1.2], leaf: [0.03, 1.42], hedge: [0.23, 1.05] });

/** Half thickness of a run. */
export const halfOf = ({ kind, wall }) => (SOLID[kind] ? SOLID[kind][0] : kind === 'sheet' ? 0.02 : kind === 'wire' ? 0.03 : wall.half);

/** Straight pieces of a run, long ones divided where the ground is not level. */
function pieces(run, half, ground) {
  const { line } = run;
  const edge = edgesOf(line, half);
  const at = measure(line);
  const out = [];
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1], line[i]];
    const [a, b, c, d] = [edge.out[i - 1], edge.out[i], edge.in[i], edge.in[i - 1]];
    const len = at[i] - at[i - 1];
    if (len < 0.01) continue;
    const [g, h] = [ground(...p), ground(...q)];
    const n = Math.abs(g - h) > 0.1 ? Math.min(12, Math.ceil(Math.abs(g - h) / 0.1)) : 1;
    const mix = (u, v, t) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
    for (let k = 0; k < n; k++) {
      const [s, t] = [k / n, (k + 1) / n];
      out.push({
        p: mix(p, q, s), q: mix(p, q, t), a: mix(a, b, s), b: mix(a, b, t), c: mix(d, c, t), d: mix(d, c, s), s0: at[i - 1] + len * s, s1: at[i - 1] + len * t,
        g: n === 1 ? Math.min(g, h) : g + ((h - g) * (s + t)) / 2, first: i === 1 && k === 0, last: i === line.length - 1 && k === n - 1,
      });
    }
  }
  return out;
}

/** Everything solid of one run. */
export function solidsOf(run, ground, out) {
  const { kind, wall } = run;
  const tag = `plot:${kind}`;
  const h = SOLID[kind] ? SOLID[kind][1] : kind === 'sheet' ? sheetHeight(run) - 0.05 : kind === 'wire' ? 1.1 : wall.h;
  for (const s of pieces(run, halfOf(run), ground)) out.push(prism([s.a, s.b, s.c, s.d], s.g - BED, s.g + h, tag));
  if (kind === 'grille') for (const b of baysOf(run, ground)) {
    for (const p of b.panels) out.push(prism(strip(p, 0.03), p.g + wall.h - 0.02, p.g + wall.h + PANEL_HEIGHT, tag));
    for (const p of b.posts) out.push(prism(square(p, p.half, wall.half + 0.02), p.g - BED, p.g + p.h, tag));
  }
}

export function solidPost(post, ground, out) {
  const g = ground(post.x, post.z);
  out.push(prism(square(post, post.half, post.half), g - BED, g + post.h + (post.pole ? 0 : 0.06), 'plot:post'));
}

/** Rectangle around a post: `along` its yaw, `deep` across. */
function square({ x, z, yaw }, along, deep) {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  return [[-along, -deep], [along, -deep], [along, deep], [-along, deep]].map(([u, v]) => [x + c * u + s * v, z - s * u + c * v]);
}
const strip = ({ x, z, yaw, length }, deep) => square({ x, z, yaw }, length / 2, deep);

function sheetHeight(run) {
  const [lo, hi] = SHEET.height;
  return new Rng('sheet', run.id).range(lo, hi);
}

const bays = new WeakMap();
/** Posts and panels on top of a low wall: panels have fixed lengths, the posts between them take what is left. */
function baysOf(run, ground) {
  let out = bays.get(run);
  if (out) return out;
  out = [];
  for (const { p, q, g } of pieces(run, run.wall.half, ground)) {
    const [dx, dz] = [q[0] - p[0], q[1] - p[1]];
    const length = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dz, dx);
    const at = (s) => ({ x: p[0] + (dx * s) / length, z: p[1] + (dz * s) / length, yaw, g });
    const h = run.wall.h + PANEL_HEIGHT + 0.05;
    let best = null;
    for (const size of PANELS) {
      const n = Math.floor((length - 0.18) / (size + 0.18));
      if (n < 1) continue;
      const post = (length - n * size) / (n + 1);
      const off = Math.abs(post - 0.24);
      if (!best || off < best.off) best = { size, n, post, off };
    }
    if (!best) {
      // Too short for a panel: masonry up to the same height.
      out.push({ panels: [], posts: [{ ...at(length / 2), half: length / 2, h }] });
      continue;
    }
    const { size, n, post } = best;
    const panels = Array.from({ length: n }, (_, k) => ({ ...at(post * (k + 1) + size * (k + 0.5)), length: size }));
    const posts = Array.from({ length: n + 1 }, (_, k) => ({ ...at(post * (k + 0.5) + size * k), half: post / 2, h }));
    out.push({ panels, posts });
  }
  bays.set(run, out);
  return out;
}

const PANELLED = Object.freeze({ bamboo: BAMBOO, leaf: LEAF, hedge: HEDGE });
/** How many panels stand on a straight piece, and how far they are stretched. */
function panelsOn({ p, q }, kind) {
  const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const each = PANELLED[kind].length;
  const n = Math.max(1, Math.round(length / each));
  return { n, stretch: length / n / each };
}

/** The panels of a run, with their places. @returns {Array<{name: string, x: number, y: number, z: number, yaw: number, stretch?: number, tint: number, high: number}>} */
export function panelsOf(run, ground) {
  const { kind, wall } = run;
  const out = [];
  if (kind === 'grille') {
    for (const b of baysOf(run, ground)) for (const p of b.panels) out.push({ name: `panel_${run.panel}_${Math.round(p.length * 100)}`, x: p.x, y: p.g + wall.h - 0.01, z: p.z, yaw: p.yaw, tint: run.panel === 'jali' ? wall.trim : run.steel, high: wall.h + PANEL_HEIGHT });
    return out;
  }
  const what = PANELLED[kind];
  if (!what) return out;
  const rng = new Rng('panels', run.id, Math.round(run.line[0][0] * 10));
  for (const piece of pieces(run, 0.05, ground)) {
    const { p, q, g } = piece;
    const [dx, dz] = [q[0] - p[0], q[1] - p[1]];
    const { n, stretch } = panelsOn(piece, kind);
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) / n;
      const turned = rng.chance(0.5);
      out.push({ name: `${kind}_${rng.int(0, what.variants - 1)}`, x: p[0] + dx * s, y: g - (kind === 'hedge' ? 0.02 : 0.03), z: p[1] + dz * s, yaw: Math.atan2(-dz, dx) + (turned ? Math.PI : 0), stretch, tint: what.tints[rng.int(0, what.tints.length - 1)], high: SOLID[kind][1] });
    }
  }
  return out;
}

/** A vertical strip from p to q seen from the side `n` of its direction: 1 for (dz, -dx), -1 for the other. */
function face(mb, material, p, q, side, y0, y1, u0, u1, v0, v1, color, lo, hi) {
  const [a, b, ua, ub] = side > 0 ? [q, p, -u1, -u0] : [p, q, u0, u1];
  mb.face(material, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], { color, aos: [lo, lo, hi, hi], uv: [[ua, v0], [ub, v0], [ub, v1], [ua, v1]] });
}

/** Level strip between the edges a-b (out) and d-c (in), seen from above or from below. */
function deck(mb, material, a, b, c, d, y, u0, u1, color, up = true, ao = 1) {
  const w = Math.hypot(a[0] - d[0], a[1] - d[1]);
  const corners = [[d[0], y, d[1]], [c[0], y, c[1]], [b[0], y, b[1]], [a[0], y, a[1]]];
  const uv = [[u0, 0], [u1, 0], [u1, w], [u0, w]];
  if (!up) {
    corners.reverse();
    uv.reverse();
  }
  level(mb, material, corners, uv, { color, ao }, up ? 1 : -1);
}

/** A level face with four corners. Where a sharp corner of a wall was cut short, one may point inwards: it is divided from there. */
function level(mb, material, corners, uv, look, side) {
  const inwards = corners.findIndex((q, i) => {
    const [p, r] = [corners[(i + 3) % 4], corners[(i + 1) % 4]];
    return ((q[2] - p[2]) * (r[0] - q[0]) - (q[0] - p[0]) * (r[2] - q[2])) * side < 0;
  });
  if (inwards >= 0) for (const list of [corners, uv]) list.push(...list.splice(0, (inwards + 2) % 4));
  mb.face(material, corners, { ...look, uv });
}

const dim = (color, k) => (Math.round((color >> 16) * k) << 16) | (Math.round(((color >> 8) & 255) * k) << 8) | Math.round((color & 255) * k);

function masonry(mb, run, lod, ground) {
  const { wall, kind, front } = run;
  const { material, color, half, h, coping, band } = wall;
  const rng = new Rng('masonry', run.id, Math.round(run.line[0][0] * 10), Math.round(run.line[0][1] * 10));
  const shift = rng.range(0, 3);
  // Behind the houses nobody sees a coping from far away.
  const cap = kind === 'stub' || (lod === 1 && !front) ? 'none' : coping;
  const thick = { flat: 0.055, round: 0.07, bricks: 0.075, none: 0 }[cap];
  const trim = cap !== 'bricks' ? wall.trim : material === 'brick' ? color : BARE;
  const top = h - thick;
  const all = pieces(run, half, ground);
  const wide = cap === 'none' ? null : pieces(run, half + (cap === 'bricks' ? 0.02 : 0.035), ground);
  all.forEach((s, i) => {
    const { g, s0, s1 } = s;
    const [u0, u1] = [s0 + shift, s1 + shift];
    for (const side of [1, -1]) {
      const [p, q] = side > 0 ? [s.a, s.b] : [s.d, s.c];
      if (lod === 0 && side > 0 && front && h > 0.7) {
        // The piers divide the face into bays; each has its own weather.
        const bays = 1 + pierCount(run.kind, wall, s1 - s0);
        for (let k = 0; k < bays; k++) {
          const at = (t) => [q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t];
          const dice = rng.fork(`bay${i}/${k}`);
          age(mb, dice, new Side(at(k / bays), at((k + 1) / bays), g, dice), wall, top, BED, run);
        }
      }
      else if (lod === 0 && front && h > 0.7) {
        face(mb, material, p, q, side, g - BED, g + 0.38, u0, u1, -BED, 0.38, color, 0.45, 0.9);
        face(mb, material, p, q, side, g + 0.38, g + top, u0, u1, 0.38, top, color, 0.9, 1);
      } else if (band && side > 0 && front) {
        face(mb, material, p, q, side, g - BED, g + band.h, u0, u1, -BED, band.h, band.color, 0.6, 0.9);
        face(mb, material, p, q, side, g + band.h, g + top, u0, u1, band.h, top, color, 0.9, 1);
      } else face(mb, material, p, q, side, g - BED, g + top, u0, u1, -BED, top, color, 0.6, 1);
    }
    if (!wide) deck(mb, material, s.a, s.b, s.c, s.d, g + top, u0, u1, dim(color, 0.82));
    else {
      const w = wide[i];
      const skin = cap === 'bricks' ? 'brick' : material === 'brick' || material === 'laterite' ? 'concrete' : 'plaster_stained';
      const [y0, y1] = [g + top, g + h];
      if (cap === 'round') {
        for (const side of [1, -1]) {
          const [p, q] = side > 0 ? [w.a, w.b] : [w.d, w.c];
          const [a, b, ua, ub] = side > 0 ? [q, p, -u1, -u0] : [p, q, u0, u1];
          const [ra, rb] = side > 0 ? [s.q, s.p] : [s.p, s.q];
          mb.face(skin, [[a[0], y0, a[1]], [b[0], y0, b[1]], [rb[0], y1, rb[1]], [ra[0], y1, ra[1]]], { color: trim, uv: [[ua, 2.2], [ub, 2.2], [ub, 2.35], [ua, 2.35]] });
        }
      } else {
        for (const side of [1, -1]) {
          const [p, q] = side > 0 ? [w.a, w.b] : [w.d, w.c];
          face(mb, skin, p, q, side, y0, y1, u0, u1, 2.2, 2.2 + thick, trim, 0.85, 1);
        }
        deck(mb, skin, w.a, w.b, w.c, w.d, y1, u0, u1, dim(trim, 0.86));
      }
      if (lod === 0 && front && h > 1.55) deck(mb, skin, w.a, w.b, w.c, w.d, y0, u0, u1, dim(trim, 0.7), false, 0.72);
    }
    for (const [on, p, q] of [[s.first && open(run.start), s.a, s.d], [s.last && open(run.end), s.c, s.b]]) {
      if (on) face(mb, material, p, q, -1, g - BED, g + top, 0, 2 * half, -BED, top, color, 0.6, 1);
    }
    if (lod === 0) piers(mb, s, wall, top, shift, kind, front ? rng.fork(`piers${i}`) : null);
  });
}

/** Does one see the end of a run? At the border of a tile perhaps: the wall need not go on where a house or steps follow. */
const open = (end) => end !== 'house' && end !== 'post';

const pierCount = (kind, { pitch, h }, length) => (!pitch || kind === 'stub' || h < 0.9 ? 0 : Math.max(0, Math.floor((length - 0.5) / pitch)));

/** Brick piers that stiffen a thin wall, four centimetres proud of it. @param {Rng | null} rng weather on the street side */
function piers(mb, s, wall, top, shift, kind, rng) {
  const { material, color, half } = wall;
  const length = s.s1 - s.s0;
  const n = pierCount(kind, wall, length);
  for (let k = 0; k < n; k++) {
    const t = (k + 1) / (n + 1);
    const [dx, dz] = [(s.q[0] - s.p[0]) / length, (s.q[1] - s.p[1]) / length];
    const [mx, mz] = [s.p[0] + dx * length * t, s.p[1] + dz * length * t];
    for (const side of [1, -1]) {
      const [nx, nz] = [dz * side, -dx * side];
      const at = (u, v) => [mx + dx * u + nx * v, mz + dz * u + nz * v];
      const [w, r] = [0.12, half + 0.042];
      const [a, b, c, d] = [at(-w, half), at(-w, r), at(w, r), at(w, half)];
      const u = shift + s.s0 + length * t;
      const foot = rng && side > 0 && wall.band ? wall.band : null;
      const cheek = (p, q, u0, u1, lo) => {
        if (foot) face(mb, material, p, q, side, s.g - BED, s.g + foot.h, u0, u1, -BED, foot.h, foot.color, lo, 0.9);
        const from = foot ? foot.h : -BED;
        face(mb, material, p, q, side, s.g + from, s.g + top, u0, u1, from, top, color, foot ? 0.9 : lo, 1);
      };
      if (rng && side > 0) weathered(mb, rng, new Side(c, b, s.g, rng), wall, top, BED);
      else cheek(b, c, u - w, u + w, 0.6);
      cheek(a, b, u - w - 0.05, u - w, 0.7);
      cheek(c, d, u + w, u + w + 0.05, 0.7);
    }
  }
}

/** Fences and hedges from farther away: one long screen instead of many panels. */
const SCREEN = Object.freeze({ bamboo: ['wood', 0x9f8f66, 0.02], leaf: ['roof_thatch', 0xa08a5e, 0.02], hedge: ['leaf', GREEN.hedge[0], 0.22] });
function screens(mb, run, ground) {
  const [material, color, half] = SCREEN[run.kind];
  const h = SOLID[run.kind][1];
  for (const s of pieces(run, half, ground)) {
    const l = s.s1 - s.s0;
    for (const side of [1, -1]) {
      const [p, q] = side > 0 ? [s.b, s.a] : [s.d, s.c];
      const corners = [[p[0], s.g, p[1]], [q[0], s.g, q[1]], [q[0], s.g + h, q[1]], [p[0], s.g + h, p[1]]];
      // The twigs of a hedge run along it.
      mb.face(material, corners, { color, aos: [0.5, 0.5, 1, 1], uv: run.kind === 'hedge' ? [[-0.4, s.s0], [-0.4, s.s0 + l], [0.4, s.s0 + l], [0.4, s.s0]] : undefined });
    }
    if (run.kind === 'hedge') level(mb, material, [[s.d[0], s.g + h, s.d[1]], [s.c[0], s.g + h, s.c[1]], [s.b[0], s.g + h, s.b[1]], [s.a[0], s.g + h, s.a[1]]], [[-0.3, s.s0], [-0.3, s.s0 + l], [0.3, s.s0 + l], [0.3, s.s0]], { color }, 1);
  }
}

function sheets(mb, run, lod, ground) {
  const rng = new Rng('sheets', run.id);
  const h = sheetHeight(run);
  for (const s of pieces(run, SHEET.half, ground)) {
    const length = s.s1 - s.s0;
    const n = lod === 0 ? Math.max(1, Math.round(length / SHEET.width)) : Math.max(1, Math.round(length / 4));
    for (let k = 0; k < n; k++) {
      const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      const [t0, t1] = [k / n, (k + 1) / n];
      const color = rng.weighted([[0xb9b4ac, 4], [0x8f8a86, 2], [0xa8654a, 2.4], [0x6f8fa8, 1], [0x7d9a86, 0.7]]);
      const top = h + (lod === 0 ? rng.range(-0.05, 0.04) : 0);
      const u = rng.range(0, 1.5);
      for (const side of [1, -1]) {
        const [p, q] = side > 0 ? [mix(s.a, s.b, t0), mix(s.a, s.b, t1)] : [mix(s.d, s.c, t0), mix(s.d, s.c, t1)];
        face(mb, 'metal_sheet', p, q, side, s.g - 0.03, s.g + top, u, u + length / n, 0, top, color, lod === 0 ? 0.6 : 0.75, 1);
      }
    }
    if (lod > 0) continue;
    for (let d = 0; d <= Math.ceil(length / 2.4); d++) {
      const t = length > 0.2 ? Math.min(length - 0.06, d * 2.4 + 0.1) / length : 0.5;
      const [x, z] = [s.p[0] + (s.q[0] - s.p[0]) * t, s.p[1] + (s.q[1] - s.p[1]) * t];
      const [nx, nz] = [(s.d[0] - s.a[0]) / (2 * SHEET.half), (s.d[1] - s.a[1]) / (2 * SHEET.half)];
      mb.cylinder('bark', x + nx * 0.05, z + nz * 0.05, s.g - BED, s.g + h + 0.12, 0.04, 0.035, 5, { color: 0xc9b896, caps: 'none' });
    }
  }
}

function wires(mb, run, lod, ground) {
  const rng = new Rng('wires', run.id);
  const stone = rng.chance(0.55);
  for (const s of pieces(run, WIRE.half, ground)) {
    const length = s.s1 - s.s0;
    const n = Math.max(1, Math.round(length / WIRE.pitch));
    const spots = Array.from({ length: n + 1 }, (_, k) => [s.p[0] + ((s.q[0] - s.p[0]) * k) / n, s.p[1] + ((s.q[1] - s.p[1]) * k) / n]);
    const yaw = Math.atan2(-(s.q[1] - s.p[1]), s.q[0] - s.p[0]);
    spots.forEach(([x, z], k) => {
      if (k === n && !s.last) return;
      const r = stone ? 0.055 : 0.042;
      mb.within(placement(x, s.g, z, yaw), () => mb.box(stone ? 'concrete' : 'wood', -r, -BED, -r, r, WIRE.height + rng.range(-0.04, 0.1), r, { color: stone ? 0xd8d2c6 : 0xb9a58a, faces: lod === 0 ? 'xXYzZ' : 'xXzZ' }));
    });
    if (lod > 0) continue;
    for (let k = 0; k < n; k++) for (const h of [0.35, 0.72, 1.08]) {
      const [p, q] = [spots[k], spots[k + 1]];
      const sag = rng.range(0.01, 0.05);
      mb.cable([[p[0], s.g + h, p[1]], [(p[0] + q[0]) / 2, s.g + h - sag, (p[1] + q[1]) / 2], [q[0], s.g + h, q[1]]], 0.0028, { color: 0x8d8078 });
    }
  }
}

function pillar(mb, post, lod, g, { along, deep, h, wall, gate }) {
  const { material, color, trim } = wall;
  const skin = material === 'concrete' ? 'plaster_stained' : material;
  mb.within(placement(post.x, g, post.z, post.yaw), () => {
    const ring = [[-along, -deep], [along, -deep], [along, deep], [-along, deep]];
    mb.walls(skin, ring, -BED, h, { color, aoBottom: 0.5, aoTop: 1 });
    if (lod === 1) {
      mb.cap('plaster', [ring], h, { color: trim });
      return;
    }
    const o = 0.035;
    const t = gate ? 0.07 : 0.05;
    const cap = [[-along - o, -deep - o], [along + o, -deep - o], [along + o, deep + o], [-along - o, deep + o]];
    mb.walls(skin === 'brick' || skin === 'laterite' ? 'concrete' : 'plaster', cap, h, h + t, { color: trim, ao: 0.95 });
    if (h > 1.3) mb.cap('plaster', [cap], h, { color: dim(trim, 0.7), up: false, ao: 0.72 });
    if (gate) {
      // A low pyramid sheds the rain.
      const tip = [0, h + t + 0.07, 0];
      for (let i = 0; i < 4; i++) {
        const [p, q] = [cap[i], cap[(i + 1) % 4]];
        mb.face('plaster', [[q[0], h + t, q[1]], [p[0], h + t, p[1]], tip], { color: trim });
      }
    } else mb.cap('plaster', [cap], h + t, { color: trim });
  });
}

/** @param {import('../shared/mesh_builder.js').MeshBuilder} mb @param {import('./layout.js').Run} exact @param {0 | 1} lod */
export function drawRun(mb, exact, lod, ground) {
  const { kind } = exact;
  const run = lod === 0 || kind === 'grille' ? exact : { ...exact, line: simplify(exact.line, QUARTER.straight) };
  if (kind === 'sheet') sheets(mb, run, lod, ground);
  else if (kind === 'wire') wires(mb, run, lod, ground);
  else if (kind === 'wall' || kind === 'stub') masonry(mb, run, lod, ground);
  else if (kind === 'grille') {
    masonry(mb, run, lod, ground);
    for (const b of baysOf(run, ground)) for (const p of b.posts) pillar(mb, p, lod, p.g, { along: p.half, deep: run.wall.half + 0.02, h: p.h - 0.05, wall: run.wall, gate: false });
  } else if (lod === 1) screens(mb, run, ground);
}

/** @param {import('./layout.js').Post} post */
export function drawPost(mb, post, lod, ground) {
  const g = ground(post.x, post.z);
  const { pole, half: r } = post;
  if (pole) {
    mb.within(placement(post.x, g, post.z, post.yaw), () => mb.box(pole.material, -r, -BED, -r, r, post.h, r, { color: pole.color, faces: lod === 0 ? 'xXYzZ' : 'xXzZ' }));
    return;
  }
  pillar(mb, post, lod, g, { along: post.half, deep: post.half, h: post.h, wall: post.wall, gate: true });
  if (lod > 0 || !post.plate) return;
  // A plate for a name, left blank: the names of the people who live here are nobody's business.
  mb.within(placement(post.x, g, post.z, post.yaw), () => mb.box('plaster', -0.095, post.h - 0.42, -post.half - 0.012, 0.095, post.h - 0.28, -post.half, { faces: 'xXyYZ', color: post.plate }));
}
