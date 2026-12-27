// Surface pilot (src/shared/pilot.js): an earth shoulder along one stretch of one street, instead of cement from wall to wall.
//
// Where: Gopal Ballabh Road, OSM way 90630361, from s = 396.7 to 594.6 m along the way: its segments 5, 6 and 7. The street and its
// line are mapped. Its concrete is assumed from its class, for the map names no surface, and no shoulder either. So this shoulder,
// its width, its gravel, its weeds and its ragged edge are MODELLED, after the wide bare verges of a photograph of another
// street of Puri ([streetscape] in docs/references/plots.md). Streets whose surface is mapped are left alone.
//
// Only the finish of ground that was there already changes. The carriageway keeps its line, width and surface, the covered drain on
// its left side stays open to view, and nothing here is solid: ways, colliders and what may drive or walk where stay as they are.

import { drainsOf } from './drains.js';
import { soilTone } from './partition.js';

/** The stretch, along the way as Street counts it. */
export const STRETCH = Object.freeze({ way: 90630361, from: 396.7, to: 594.6 });
/** Metres of earth between the street and what the householder has laid. */
const WIDE = [1.3, 2.3];
/** Metres that are left to the householder before his door; a shoulder narrower than the least is none. */
const DOOR = 0.7;
const LEAST = 0.5;

/** Strip with the ragged edge, metres from the edge of the street outwards; the map (tools/build_surface_pilot.mjs) begins at MAP. */
const EDGE = Object.freeze({ inner: -0.45, outer: 0.75, map: -1.15 });
const HEIGHT = 0.0022; // m above the ground: below all other cards (cards.js), so that leaves and sand lie on it
const STEP = 2.2; // m between its points
const TAPER = 1.4; // m in which it runs out where the shoulder ends
const tone = [1, 1, 1];

/** Two rows for a lot beside the stretch, the shoulder and behind it the lot as it was; null elsewhere. */
export function shoulderRows(lot, clearAt) {
  const { street, near, deep, s0, s1, pick } = lot;
  if (street.way !== STRETCH.way || s0 < STRETCH.from || s1 > STRETCH.to) return null;
  // From the mapped clearances, which both sides of a tile border know.
  const room = Math.min(clearAt(s0), clearAt((s0 + s1) / 2), clearAt(s1)) - near - DOOR;
  const wide = Math.min(room, WIDE[0] + (WIDE[1] - WIDE[0]) * pick(501), deep - near);
  if (wide < LEAST) return null;
  const earth = { ...lot, whole: lot, deep: near + wide, finish: 'shoulder' };
  if (deep - near - wide < 0.3) return [{ ...earth, deep }];
  return [earth, { ...lot, whole: lot, near: near + wide, beside: 'shoulder' }];
}

export const shoulderBeside = (lot) => lot?.finish === 'shoulder';

/**
 * The ragged edge of the earth along edge i of a lot, where that is the edge of the street. On the side with the covered drain it
 * begins at the slabs, which stay in view.
 * @returns {boolean} whether it was
 */
export function raggedEdge(sheets, lift, lot, leg, o, i, fronts) {
  const { street, side } = lot;
  const at = (form, k) => form[0] * o.x(k) + form[1] * o.z(k) + form[2];
  if ([i, i + 1].some((k) => Math.abs(at(leg.t, k) * side - street.half) > 2e-3) || o.len[i] < 0.02) return false;
  const [a, b] = [at(leg.s, i), at(leg.s, i + 1)];
  const goesOn = (s, d) => Math.abs(s - (d < 0 ? lot.s0 : lot.s1)) < 2e-3 && shoulderBeside(fronts.beside(lot, d).rows?.[0]);
  const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
  const [open0, open1] = [goesOn(lo, -1), goesOn(hi, 1)];
  const inner = drainsOf(street) & (side < 0 ? 1 : 2) ? 0 : EDGE.inner;
  // Points at whole steps along the way, so that lots and tiles agree on them, and at both ends.
  const stops = [lo];
  for (let k = Math.floor(lo / STEP) + 1; k * STEP < hi - 0.05; k++) if (k * STEP > lo + 0.05) stops.push(k * STEP);
  if (!open0 && hi - lo > 2 * TAPER) stops.push(lo + TAPER);
  if (!open1 && hi - lo > 2 * TAPER) stops.push(hi - TAPER);
  stops.push(hi);
  stops.sort((p, q) => p - q);
  const { relief } = sheets;
  const sheet = sheets.sheet('pilot_edge');
  sheet.reserve(stops.length * 2, (stops.length - 1) * 6);
  const base = sheet.count;
  for (const s of stops) {
    const full = Math.min(1, open0 ? 1 : (s - lo) / TAPER, open1 ? 1 : (hi - s) / TAPER);
    for (const d of [inner * full, EDGE.outer * full]) {
      const t = (street.half + d) * side;
      // From (s, t) back to the map: s and t are lengths along two directions at right angles.
      const [u, v] = [s - leg.s[2], t - leg.t[2]];
      const [x, z] = [leg.s[0] * u + leg.t[0] * v, leg.s[1] * u + leg.t[1] * v];
      // On the shoulder as dark as the earth beside it, on the street like the edge of the concrete.
      if (d > 0) soilTone(x, z, tone);
      else tone.fill(1);
      sheet.vertex(x, relief.at(x, z) + lift + HEIGHT, z, 0, 1, 0, s, d - EDGE.map, tone[0] * 0.87, tone[1] * 0.86, tone[2] * 0.85, 1);
    }
  }
  for (let k = 0; k + 1 < stops.length; k++) {
    const p = base + k * 2;
    for (const [q, r, w] of [[p, p + 1, p + 3], [p, p + 3, p + 2]]) {
      if (sheet.isUp(q, r, w)) sheet.triangle(q, r, w);
      else if (sheet.isUp(q, w, r)) sheet.triangle(q, w, r);
    }
  }
  return true;
}
