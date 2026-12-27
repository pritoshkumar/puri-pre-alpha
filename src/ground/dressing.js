// A lot between a street and its houses as it looks after years of use: the finish (pavings.js), what daily use and water do to
// it (usage.js, wet.js), sand in the joint between lane and lot and where paving ends in soil, and what lies about
// (strew.js). All MODELLED.
//
// Strips of sand hide where one ground ends and another begins, so they are always drawn, except between two lots.

import { rim, strip, trace } from './cards.js';
import { cover, DRAIN } from './drains.js';
import { buildTrims, shape } from './edges.js';
import { farBorder } from './fronts.js';
import { Outline } from './outline.js';
import { drift, hash, TAG } from './partition.js';
import { raggedEdge } from './pilot.js';
import { isPaved, lay, wayOf } from './pavings.js';
import { clearance, CUT } from './regions.js';
import { slices } from './streets.js';
import { crackle, drifts, gutter, litter, oil } from './strew.js';
import { used } from './usage.js';
import { weeds } from './weeds.js';
import { mud, soaked, wetSpots } from './wet.js';

const PER_THING = { grand: 26, major: 21, lane: 9, path: 16 }; // m2 of a lot for one thing
const PER_CRACK = { cement: 28, asphalt: 24 }; // m2
const STANDS = [0.2, 2.4]; // m from the edge of a main road: vehicles that drip
const STEP = 2.4; // m between the points of a strip
const NEAR = 2e-3; // m: an edge this close to a line lies on it
const KERB = 0.35; // m: there may be kerb stones between a road and the lot beside it

/**
 * @typedef {object} Env where and how detailed something is drawn
 * @property {import('./sheets.js').Sheets} sheets
 * @property {number} lift
 * @property {0 | 1 | 2} lod
 * @property {Array<{cost: number, draw: (share: number) => void, turn?: 0 | 1 | 2}>} later things that may be thinned; cost in
 *   triangles; turn 0: before the others, 2: only if there is room left
 * @property {import('./wet.js').Spot[] | null} wet places in the tile where water is poured out, if they are known
 */

/**
 * How much sand lies along an edge: narrowest and widest strip, size of its irregularities, and how rare the wide places are.
 * @typedef {{min: number, max: number, grain: number, rare?: number}} Reach
 */
const JOINT = { min: 0.05, max: 0.42, grain: 1.2 };
const SOIL = { min: 0.25, max: 1, grain: 2.1 };
const HOLE = { min: 0.17, max: 0.58, grain: 0.9 };
const DIRT = { min: 0.02, max: 0.24, grain: 0.7 };
const BORDER = { min: 0.15, max: 0.6, grain: 1.1 };
/** Blown from Grand Road onto its shoulder, in tongues. The carriageway has the other half of them, see asphalt.js. */
export const TONGUE = { min: 0.15, max: 1.6, grain: 2.6, rare: 1.3 };

/**
 * Draw one lot, or the part of it that belongs to a surface.
 * @param {Env} env
 * @param {import('./fronts.js').Lot} lot
 * @param {number[][]} loops
 * @param {import('./fronts.js').Fronts} fronts
 */
export function drawLot(env, lot, loops, leg, fronts) {
  const { sheets, lift, lod } = env;
  const ground = lot.drain && lod < 2 ? channel(env, lot, loops, leg) : loops;
  if (ground.length === 0) return;
  if (lod > 0) {
    lay(env, lot, ground, leg);
    return;
  }
  const paved = isPaved(lot);
  const spots = wetSpots(env, ground, lot);
  lay({ ...env, sheets: soaked(paved ? used(sheets, lot, leg) : sheets, spots), seams: (slab, what) => seam(env, slab, what), rims: (...edge) => crumbs(env, ground, ...edge) }, lot, ground, leg);
  const outlines = ground.map((l) => new Outline(l, null));
  buildTrims(sheets, { kind: 'earth', mat: 'earth', lift, paved }, outlines, { done: (x, z) => atRoad(lot, leg, x, z) });
  borders(env, lot, outlines, leg, fronts);
  mud(env, ground, spots);

  const { street, side, type, near, finish } = lot;
  if (!paved) {
    const way = wayOf(lot);
    weeds(env, ground, outlines, (x, z) => { const t = leg.t[0] * x + leg.t[1] * z + leg.t[2]; return Math.abs(t - way) < 1 || t * side < near + 0.5; });
  }
  litter(env, ground, outlines, PER_THING[type], 'street', leg);
  if (PER_CRACK[finish]) crackle(env, ground, PER_CRACK[finish], finish === 'asphalt' ? 0.4 : 0, leg);
  if (!paved) return;
  drifts(env, ground, leg, 70);
  if ((type !== 'grand' && type !== 'major') || near !== street.half) return;
  gutter(env, ground, leg, near * side, side, 2);
  const [a, b] = STANDS.map((d) => (near + d) * side);
  oil(env, ground, leg, [Math.min(a, b), Math.max(a, b)], 3.4, (x, z) => drift(x, z, 14, 246) > 0.45); // where others stand, see asphalt.js
}

/** Crumbs along the edge of a hole or a patch, no farther than the ground of the lot reaches: beyond may be a kerb or a wall. */
function crumbs({ sheets, lift }, ground, ring, x, z, most) {
  rim(sheets, lift, 'gravel', ring, x, z, (px, pz) => Math.min(most, Math.max(0, clearance(ground, px, pz))));
}

/** The covered drain between the shoulder of Grand Road and what the householders have laid. @returns {number[][]} the ground beside it */
function channel(env, { street, side, near }, loops, leg) {
  const [inner, outer] = [near * side, (near + DRAIN) * side];
  const [low, high] = slices(loops, leg.t, [outer]);
  const [over, rest] = side > 0 ? [low, high] : [high, low];
  if (over.length) cover(env, over, leg, Math.min(inner, outer), street.way * 4 + side);
  return rest;
}

/** Does a point of the outline of a lot lie beside Grand Road, perhaps behind a kerb? There is more sand than elsewhere. */
function atRoad({ street, side, type, near }, { t }, x, z) {
  const d = (t[0] * x + t[1] * z + t[2]) * side - near;
  return type === 'grand' && near === street.half && d > -NEAR && d < KERB;
}

/** Sand along the borders of a lot. */
function borders(env, lot, outlines, leg, fronts) {
  const { sheets, lift, later } = env;
  const { street, side, near, deep, s0, s1, pick } = lot;
  const paved = isPaved(lot);
  const soilAt = (d) => !isPaved(fronts.beside(lot, d));
  const last = deep === (lot.whole ?? lot).deep;
  const far = [lot, ...lot.gaps].map((border) => farBorder(border, leg));
  for (const o of outlines) {
    const blown = (i) => paved && (o.tag(i) === CUT || o.tag(i) === TAG.FLUSH || o.tag(i) === TAG.DOWN) && atRoad(lot, leg, o.x(i), o.z(i)) && atRoad(lot, leg, o.x(i + 1), o.z(i + 1));
    for (let i = 0; i < o.count; i++) {
      if (blown(i)) along(sheets, lift, o, i, 1, TONGUE, 'sand', blown);
      if (lot.finish === 'shoulder' && raggedEdge(sheets, lift, lot, leg, o, i, fronts)) continue;
      if (o.tag(i) !== CUT || o.len[i] < 0.3) continue;
      const on = (form, value) => [i, i + 1].every((k) => Math.abs(form[0] * o.x(k) + form[1] * o.z(k) + form[2] - value) < NEAR);
      if (near === street.half && on(leg.t, near * side)) {
        // The street: sand from the lot on it, and from the street on the lot. The interior of the lot is on the left of its outline.
        if (!street.tarmac) along(sheets, lift, o, i, -1, paved ? JOINT : SOIL);
        if (paved && !blown(i)) along(sheets, lift, o, i, 1, JOINT);
      } else if (!paved) continue;
      else if (lot.beside === 'shoulder' && on(leg.t, near * side)) along(sheets, lift, o, i, 1, SOIL);
      else if ((last && far.some((line) => on(line, 0))) || (on(leg.s, s0) && soilAt(-1)) || (on(leg.s, s1) && soilAt(1))) along(sheets, lift, o, i, 1, SOIL);
      else if (on(leg.s, s1) || (!last && on(leg.t, deep * side))) {
        // Where the paving of one ends at that of the next.
        const [way, luck] = last && pick(340) < 0.5 ? [-1, pick(341)] : [1, pick(341)];
        later.push({ cost: 2 * stretches(o.len[i], sheets), draw: (share) => luck < share && along(sheets, lift, o, i, way, BORDER) });
      }
    }
  }
}

/** Number of pieces of a strip. */
const stretches = (len, { ease }) => Math.max(1, Math.round(len / (STEP * ease)));

/**
 * A strip of sand along edge i of an outline, `way` 1 on its inner side, -1 on the outer one.
 * @param {Reach} reach
 * @param {(i: number) => boolean} [same] does the strip go on along another edge?
 */
function along(sheets, lift, o, i, way, { min, max, grain, rare = 1 }, what = 'sand', same = () => false) {
  const [x0, z0, x1, z1, len] = [o.x(i), o.z(i), o.x(i + 1), o.z(i + 1), o.len[i]];
  const parts = stretches(len, sheets);
  const u = hash(Math.round(x0 * 10), Math.round(z0 * 10), 172) * 2;
  const [dx, dz] = [-o.uz[i] * way, o.ux[i] * way];
  // At its ends a strip goes on, or runs along the next edge if that leads inwards, or runs out: it never sticks out beyond a corner.
  const end = (e, back) => {
    const [ex, ez] = [o.ux[e] * back, o.uz[e] * back];
    const c = ex * dx + ez * dz;
    if (Math.abs(c) < 0.15 && same(e)) return [dx, dz];
    return way > 0 && c > 0.7 && o.len[e] * c > max ? [ex / c, ez / c] : null;
  };
  const ends = [end((i + o.count - 1) % o.count, -1), end((i + 1) % o.count, 1)];
  const points = Array.from({ length: parts + 1 }, (_, k) => {
    const f = k / parts;
    const [x, z] = [x0 + (x1 - x0) * f, z0 + (z1 - z0) * f];
    const to = k === 0 ? ends[0] : k === parts ? ends[1] : [dx, dz];
    const reach = to ? min + (max - min) * shape(x, z, grain) ** rare : Math.min(min, 0.09);
    return { x, z, dx: to?.[0] ?? dx, dz: to?.[1] ?? dz, reach, u: u + len * f * way, ao: 1 };
  });
  strip(sheets, lift, what, way > 0 ? points : points.reverse());
}

/** Something happened along the edges of a slab: a crack, dirt in the joint, or it is gone and its soil spreads. */
function seam({ sheets, lift, later }, slab, what) {
  for (const loop of slab) {
    const o = new Outline(loop, null);
    for (let i = 0; i < o.count; i++) {
      if (o.tag(i) !== CUT || o.len[i] < 0.45) continue;
      const [x0, z0, x1, z1] = [o.x(i), o.z(i), o.x(i + 1), o.z(i + 1)];
      const k = hash(Math.round((x0 + x1) * 20), Math.round((z0 + z1) * 20), 175);
      if (what === 'soil') along(sheets, lift, o, i, -1, HOLE, k < 0.4 ? 'gravel' : 'sand');
      else if (k > 0.5) continue;
      else if (what === 'dirt') later.push({ cost: 2 * stretches(o.len[i], sheets), draw: (share) => k * 2 < share && along(sheets, lift, o, i, 1, DIRT) });
      else later.push({ cost: 2, draw: (share) => k * 2 < share && trace(sheets, lift, 'crack', [[x0, z0], [x1, z1]], k * 2, { tone: 0.8 }) });
    }
  }
}
