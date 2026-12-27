// Plazas, and the paved bands of the corridor around the temple wall.
//
// The Shree Mandira Parikrama corridor lies north, west and south of the outer wall in nine bands. Their names and design
// widths are published (see docs/references/ground.md). The official page itself could not be opened, so what the bands are
// paved with is MODELLED here: colours, courses and separating lines only make each band readable as what it is.
//
// The forecourt has small stones and hardly any pattern: greyish pink, and grey where feet have worn it, most of all on the
// ways to the gates. Its colour follows photographs, its wear is MODELLED.

import { drawLot } from './dressing.js';
import { Outline } from './outline.js';
import { drift, hash } from './partition.js';
import { courses, extent, looseLeg, slices, uvAcross, uvAlong } from './streets.js';
import { split } from './regions.js';
import { bits, litter } from './strew.js';

const has = (region) => region.length > 0;

/** Design widths in metres from the wall outwards. */
const CORRIDOR_STRIPS = Object.freeze([
  ['green_buffer', 7], ['inner_pradakshina', 10], ['landscape', 14], ['outer_pradakshina', 8], ['public_convenience', 10],
  ['service_lane', 4.5], ['shuttle_emergency_lane', 4.5], ['mixed_traffic_lane', 7.5], ['shaded_footpath', 7],
]);

/** Look of the bands. `every`: distance of the cross courses, `edge`: width of the border courses. All MODELLED. */
const BANDS = {
  inner_pradakshina: { field: [1, 1, 1], course: [0.8, 0.77, 0.75], every: 6, edge: 0.5, walked: 1 },
  outer_pradakshina: { field: [0.95, 0.94, 0.92], course: [0.72, 0.7, 0.69], every: 4.5, edge: 0.4, walked: 0.8 },
  public_convenience: { field: [0.86, 0.88, 0.89], course: [0.7, 0.7, 0.7], every: 9, edge: 0, walked: 0.4 },
  service_lane: { field: [0.72, 0.73, 0.74], course: [0.6, 0.6, 0.6], every: 0, edge: 0, walked: 0.3 },
  shuttle_emergency_lane: { field: [0.95, 0.8, 0.74], course: [0.8, 0.62, 0.55], every: 0, edge: 0, walked: 0.3 },
  mixed_traffic_lane: { field: [0.82, 0.83, 0.84], course: [0.68, 0.68, 0.68], every: 0, edge: 0, walked: 0.3 },
  shaded_footpath: { field: [1, 0.96, 0.89], course: [0.84, 0.72, 0.66], every: 5, edge: 0.4, walked: 0.7 },
};
const GREEN = new Set(['green_buffer', 'landscape']);
const LINE = 0.09; // m: half the width of the flush kerb line between two paved bands
const SLABS = 1.9; // the corridor has slabs larger than those of the forecourt by this factor
/** Stone where many feet go: darker, and grey instead of pink. */
const WORN = [0.81, 0.83, 0.85];
const BAY = { stone_paving: [8.4, 0.31], paver: [9, 0.3] }; // m: how much of a court is laid in one go, and the course around it
const PATCH = 2.8; // m: at level 0 wear and dirt change over this distance
const PER_BIT = { court: 14, corridor: 45 }; // m2 for one thing that lies about; the corridor is swept more often

/**
 * @typedef {object} Corridor
 * @property {Array<[number, number]>} wall outline of the outer wall of the temple
 * @property {[number, number]} open direction of the side without a corridor
 * @property {ReadonlyArray<readonly [string, number]>} strips name and width of the bands from the wall outwards
 * @property {Array<[number, number]>} [gates] middle of the gates in that wall
 */

/**
 * The corridor as buildGround() wants it, from data/world/landmarks.json.
 * @returns {Corridor | null}
 */
export function corridorOf(landmarks) {
  const precinct = landmarks?.find((l) => l.id === 'jagannath-precinct');
  if (!precinct?.rings) return null;
  // The corridor lies on three sides. The fourth faces east, towards the Lion Gate and Grand Road.
  const gates = landmarks.filter(({ kind, x, z }) => kind === 'gate' && Math.hypot(x - precinct.x, z - precinct.z) < 200).map(({ x, z }) => [x, z]);
  return { wall: precinct.rings[0], open: [1, 0], strips: CORRIDOR_STRIPS, gates };
}

const sectorsOf = new WeakMap();

/**
 * Sectors around the wall: one per side and a few narrow ones round every corner, each with a frame whose t is the distance
 * from the wall. `limits` are half planes a*x + b*z + c >= 0.
 */
function sectors(corridor) {
  let list = sectorsOf.get(corridor);
  if (list) return list;
  const { wall, open } = corridor;
  const n = wall.length;
  const sides = wall.map((a, i) => {
    const b = wall[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ux, uz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    return { a, b, len, ux, uz, nx: uz, nz: -ux };
  });
  const best = Math.max(...sides.map((s) => (s.nx * open[0] + s.nz * open[1]) * s.len));
  for (const s of sides) s.open = (s.nx * open[0] + s.nz * open[1]) * s.len === best;
  const gate = sides.find((s) => s.open);
  const plane = (a, b, [x, z]) => [a, b, -(a * x + b * z)];
  const inside = plane(-gate.nx, -gate.nz, gate.a); // not beyond the line of the open side
  // t of a leg points to the right of its direction; outwards is to the left of a wall edge, so run against it.
  const leg = (nx, nz, [x, z]) => ({ ox: x, oz: z, ux: nz, uz: -nx, s0: 0, len: Infinity, s: [nz, -nx, -(nz * x - nx * z)], t: [nx, nz, -(nx * x + nz * z)] });
  list = [];
  sides.forEach((s, i) => {
    if (s.open) return;
    const [before, after] = [sides[(i + n - 1) % n], sides[(i + 1) % n]];
    const limits = [inside, plane(s.nx, s.nz, s.a)];
    if (!before.open) limits.push(plane(s.ux, s.uz, s.a));
    if (!after.open) limits.push(plane(-s.ux, -s.uz, s.b));
    list.push({ leg: leg(s.nx, s.nz, s.b), scale: 1, limits });
    if (after.open) return;
    const turn = Math.atan2(s.nx * after.nz - s.nz * after.nx, s.nx * after.nx + s.nz * after.nz);
    if (turn <= 1e-3) return;
    const parts = Math.ceil(turn / 0.11);
    const dir = (k) => {
      const [c, q] = [Math.cos((turn * k) / parts), Math.sin((turn * k) / parts)];
      return [s.nx * c - s.nz * q, s.nx * q + s.nz * c];
    };
    for (let k = 0; k < parts; k++) {
      const [p, q, m] = [dir(k), dir(k + 1), dir(k + 0.5)];
      list.push({ leg: leg(m[0], m[1], s.b), scale: Math.cos(turn / parts / 2), limits: [inside, plane(-p[1], p[0], s.b), plane(q[1], -q[0], s.b)] });
    }
  });
  sectorsOf.set(corridor, list);
  return list;
}

const waysOf = new WeakMap();

/** Where people walk outside the wall: straight out from every gate, and along the side without a corridor. [ax, az, bx, bz, half width] */
function ways(corridor) {
  let list = waysOf.get(corridor);
  if (list) return list;
  list = [];
  const { wall, open, gates = [] } = corridor;
  wall.forEach(([ax, az], i) => {
    const [bx, bz] = wall[(i + 1) % wall.length];
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const [nx, nz] = [(bz - az) / len, -(bx - ax) / len];
    for (const [x, z] of gates) {
      const along = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / len;
      const off = (x - ax) * nx + (z - az) * nz;
      if (along > 0 && along < len && Math.abs(off) < 12) list.push([x, z, x + nx * 75, z + nz * 75, 5]);
    }
    if (nx * open[0] + nz * open[1] > 0.7 && len > 20) list.push([ax + nx * 15, az + nz * 15, bx + nx * 15, bz + nz * 15, 4]);
  });
  waysOf.set(corridor, list);
  return list;
}

/**
 * How stone wears: grey on the ways of the many, in patches elsewhere, and a little different from bay to bay.
 * @param {Corridor | null} corridor
 * @param {number} much 0..1
 * @returns {(x: number, z: number, out: number[]) => void} a field, see Finish in sheets.js
 */
function trodden(corridor, much) {
  const list = corridor ? ways(corridor) : [];
  return (x, z, out) => {
    const patch = drift(x, z, 9, 247) + 0.6 * drift(x, z, 3.1, 248) - 0.62;
    let way = 0;
    for (const [ax, az, bx, bz, half] of list) {
      const [dx, dz] = [bx - ax, bz - az];
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      const d = Math.hypot(ax + dx * t - x, az + dz * t - z) + 5 * patch;
      way = Math.max(way, Math.min(1, (half * 2 - d) / half) * (1 - 0.5 * t));
    }
    const k = much * Math.min(1, Math.max(0, 1.5 * patch, 0.85 * way));
    const tone = 0.97 + 0.03 * drift(x, z, 21, 249);
    for (let i = 0; i < 3; i++) out[i] = tone * (1 - (1 - WORN[i]) * k);
  };
}

/** Cut a region into cells for a field that changes from place to place. Only close by. */
function patches(loops, leg, draw) {
  for (const row of along(loops, leg.s)) for (const part of along(row, leg.t)) draw(part);
}

function along(loops, form) {
  const [lo, hi] = extent(loops, form);
  const cuts = [];
  for (let k = Math.floor(lo / PATCH) + 1; k * PATCH < hi; k++) if (k * PATCH - lo > 0.4 && hi - k * PATCH > 0.4) cuts.push(k * PATCH);
  return slices(loops, form, cuts).filter(has);
}

const larger = (uv, factor) => uv.map((v) => v / factor);

/** Part of a region inside all half planes; the rest goes to `outside`. */
function within(loops, limits, outside) {
  let rest = loops;
  for (const [a, b, c] of limits) {
    if (!has(rest)) break;
    const [pos, neg] = split(rest, a, b, c);
    if (has(neg)) outside.push(neg);
    rest = pos;
  }
  return rest;
}

/**
 * @param {import('./dressing.js').Env} env
 * @param {import('./partition.js').Ground} ground
 * @param {number[][]} loops the plaza inside its edge stones
 * @param {Corridor | null} corridor
 * @param {import('./fronts.js').Fronts} fronts
 */
export function buildPlaza(env, ground, loops, corridor, fronts) {
  if (!has(loops)) return;
  const { sheets, lod } = env;
  let open = [loops];
  if (corridor && ground.surface.src === 'derived' && reaches(loops, corridor)) {
    for (const sector of sectors(corridor)) {
      const next = [];
      for (const part of open) {
        const inside = within(part, sector.limits, next);
        if (has(inside)) bands(env, ground, inside, sector, corridor);
      }
      open = next;
    }
  }
  // The mapped strips beside Grand Road are lots like the ground behind them. The forecourt is paved in one go.
  if (ground.mat !== 'stone_paving' && ground.mat !== 'paver') {
    open = open.flatMap((part) => fronts.claim(part, (lot, own, leg) => drawLot(env, lot, own, leg, fronts), (zone) => zone.type === 'grand'));
  }
  const angle = corridor ? wallAngle(loops, corridor.wall, ground.surface.angle) : ground.surface.angle;
  const leg = looseLeg(angle ?? 0);
  for (const part of open) {
    court(sheets, ground, part, leg, corridor, lod);
    if (lod > 0 || !has(part)) continue;
    bits(env, part, PER_BIT.court, leg);
    litter(env, part, part.map((l) => new Outline(l, null)), 60, 'street', leg);
  }
}

const SLAB = Object.freeze({ clean: [0.79, 0.765, 0.725], walked: [0.8, 0.78, 0.75] });

/** Old cement in patches of a few metres, some of them trodden dark. */
function trampled(x, z, out) {
  const k = Math.min(1, Math.max(0, 2.2 * (0.6 * drift(x, z, 7, 251) + 0.4 * drift(x, z, 2.3, 252) - 0.36)));
  const tone = 0.93 + 0.1 * drift(x, z, 26, 253);
  for (let i = 0; i < 3; i++) out[i] = tone * (1 - (1 - SLAB.walked[i]) * k);
}

/** A platform of the railway: cement along its longest edge. What stands on it and the line along its edge: src/landmarks. */
export function buildPlatform({ sheets, lod }, ground, loops) {
  if (!has(loops)) return;
  let [longest, angle] = [0, 0];
  for (const l of loops) {
    for (let i = 0, j = l.length - 3; i < l.length; j = i, i += 3) {
      const [dx, dz] = [l[i] - l[j], l[i + 1] - l[j + 1]];
      if (Math.hypot(dx, dz) > longest) [longest, angle] = [Math.hypot(dx, dz), Math.atan2(dz, dx)];
    }
  }
  const leg = looseLeg(angle);
  const finish = { ...tint(SLAB.clean, lod === 0 ? 1 : 0.92), field: lod === 0 ? trampled : null };
  if (lod > 0) sheets.region(ground.mat, loops, ground.lift, uvAlong(leg), finish);
  else patches(loops, leg, (part) => sheets.region(ground.mat, part, ground.lift, uvAlong(leg), finish));
}

/** Does the region come within the corridor's width of the wall at all? */
function reaches(loops, { wall, strips }) {
  const width = strips.reduce((sum, [, w]) => sum + w, 0) + 5;
  const xs = wall.map((p) => p[0]);
  const zs = wall.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs) - width, Math.max(...xs) + width, Math.min(...zs) - width, Math.max(...zs) + width];
  return loops.some((l) => {
    for (let i = 0; i < l.length; i += 3) if (l[i] > x0 && l[i] < x1 && l[i + 1] > z0 && l[i + 1] < z1) return true;
    return false;
  });
}

/** Paving near the temple follows the nearest side of its wall. */
function wallAngle(loops, wall, fallback) {
  const [x, z] = [loops[0][0], loops[0][1]];
  let least = 300;
  let angle = fallback;
  wall.forEach((a, i) => {
    const b = wall[(i + 1) % wall.length];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
    if (d < least) [least, angle] = [d, Math.atan2(dz, dx)];
  });
  return angle;
}

const tint = ([r, g, b], k = 1) => ({ r: r * k, g: g * k, b: b * k });

function bands(env, ground, loops, { leg, scale }, corridor) {
  const { sheets, lod } = env;
  const { strips } = corridor;
  const cuts = [];
  const between = []; // what lies below each cut
  let reach = 0;
  strips.forEach(([id, width], k) => {
    reach += width;
    const next = strips[k + 1]?.[0];
    if (!next) return;
    const at = reach * scale;
    if (GREEN.has(id) || GREEN.has(next)) {
      cuts.push(at);
      between.push(id);
    } else {
      cuts.push(at - LINE, at + LINE);
      between.push(id, 'line');
    }
  });
  between.push(strips.at(-1)[0]);
  slices(loops, leg.t, cuts).forEach((part, i) => {
    if (!has(part)) return;
    const id = between[i];
    if (id === 'line') {
      sheets.region('kerb', part, ground.lift, uvAlong(leg, 0, 0.125 - cuts[i - 1]), { r: 0.97, g: 0.95, b: 0.9 });
      return;
    }
    const look = BANDS[id] ?? BANDS.public_convenience;
    const lo = i === 0 ? 0 : cuts[i - 1];
    const hi = i < cuts.length ? cuts[i] : lo + strips.at(-1)[1];
    laid(sheets, ground, part, leg, look, lo, hi, i, trodden(corridor, look.walked), lod);
    if (lod === 0) bits(env, part, PER_BIT.corridor, leg);
  });
}

/** One paved band: border courses along it, cross courses at regular distances, fields in between. */
function laid(sheets, ground, loops, leg, look, lo, hi, salt, field, lod) {
  const { mat, lift } = ground;
  const size = mat === 'stone_paving' ? SLABS : 1;
  let inner = loops;
  if (look.edge > 0) {
    const [a, middle, b] = slices(loops, leg.t, [lo + look.edge, hi - look.edge]);
    for (const course of [a, b]) if (has(course)) sheets.region(mat, course, lift, larger(uvAcross(leg, 0.4), size), tint(look.course));
    inner = middle;
  }
  if (!has(inner)) return;
  if (look.every === 0 || lod === 2) { // from 240 m away nobody sees the cross courses
    const finish = { ...tint(look.field, look.every === 0 ? 0.97 : 0.94), field };
    const uv = larger(uvAlong(leg), size);
    if (lod === 0) patches(inner, leg, (part) => sheets.region(mat, part, lift, uv, finish));
    else sheets.region(mat, inner, lift, uv, finish);
    return;
  }
  courses(inner, leg.s, look.every, 0.36, (part, k, isCourse) => {
    if (isCourse) {
      sheets.region(mat, part, lift, larger(uvAcross(leg, 0.2), size), tint(look.course));
      return;
    }
    const uv = larger(uvAlong(leg, 3 * hash(k, salt, 91), 3 * hash(k, salt, 92)), size);
    const finish = { ...tint(look.field, lod === 0 ? 0.95 + 0.05 * hash(k, salt, 93) : 0.95), field };
    if (lod === 0) patches(part, leg, (cell) => sheets.region(mat, cell, lift, uv, finish));
    else sheets.region(mat, part, lift, uv, finish);
  });
}

/** An open court: bays of flags, each with a course around it that only shows when one looks for it. */
function court(sheets, ground, loops, leg, corridor, lod) {
  const { mat, lift } = ground;
  if (!BAY[mat] || lod === 2) {
    sheets.region(mat, loops, lift, uvAlong(leg), tint([1, 1, 1], 0.93));
    return;
  }
  const [size, width] = BAY[mat];
  const course = tint(mat === 'stone_paving' ? [0.86, 0.85, 0.85] : [0.74, 0.66, 0.62]);
  const field = trodden(corridor, 1);
  courses(loops, leg.s, size, width, (row, i, isRow) => {
    if (isRow) sheets.region(mat, row, lift, uvAcross(leg, 0.3), course);
    else {
      courses(row, leg.t, size, width, (part, j, isColumn) => {
        if (isColumn) {
          sheets.region(mat, part, lift, uvAlong(leg, 0.3), course);
          return;
        }
        const uv = uvAlong(leg, 3 * hash(i, j, 94), 3 * hash(i, j, 95));
        if (lod === 0) patches(part, leg, (cell) => sheets.region(mat, cell, lift, uv, { ...tint([1, 1, 1], 0.95 + 0.05 * hash(i, j, 96)), field }));
        else sheets.region(mat, part, lift, uv, tint([1, 1, 1], 0.93));
      });
    }
  });
}
