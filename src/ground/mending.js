// What has been done to a road since it was laid: a new layer over part of its width, a patch, a trench dug across it, manholes,
// holes that nobody has filled yet. OSM knows none of it: all MODELLED.
//
// Old tarmac is even for a long way: there is at most one patch or trench in EVERY metres, hardly another colour than the road
// around it. And tarmac laid by hand ends nowhere in a straight line, so everything here has a ragged outline (ragged.js).
//
// Choices depend on the OSM way and on the position along it, never on the tile or the segment.

import { manhole } from './drains.js';
import { linesOf } from './markings.js';
import { hash } from './partition.js';
import { grey } from './pavings.js';
import { cutOut, ragged } from './ragged.js';
import { blob, carve } from './regions.js';
import { cutRect, extent, uvAcross, uvAlong } from './streets.js';

const EVERY = 72; // m
const LAYER = 130; // m: at most one new layer on a main road in each such length
const SEWER = 40; // m: at most one manhole
const HOLES = 48; // m: at most one hole, and only on small streets
const STEP = 0.5; // m between the stations of a patch...
const LONG = 3; // ...and of a layer
const CEMENT = Object.freeze({ r: 0.76, g: 0.74, b: 0.71 }); // no lighter than the tarmac around it

const has = (region) => region.length > 0;

/** A place given in the frame of a street. */
export const placeOf = (street, leg, s, t) => {
  const d = s - street.start - leg.s0;
  return [leg.ox + leg.ux * d - leg.uz * t, leg.oz + leg.uz * d + leg.ux * t];
};

/**
 * @typedef {object} Mending
 * @property {'manhole' | 'patch' | 'trench' | 'hole' | 'layer'} type
 * @property {number} s0
 * @property {number} s1
 * @property {number} t0
 * @property {number} t1
 * @property {number[][]} [stations] those of a trench lie along t: [t, s0, s1]
 * @property {number} [k] its brightness, 1 is that of the road; 0: made of cement
 * @property {(salt: number) => number} q its own random numbers
 */

/** Everything that has been done to a street, in the order in which it is cut out. @returns {Mending[]} */
function mendingsOf(street) {
  if (street.mendings) return street.mendings;
  const { start, length, half: h, major, way, inner } = street;
  const list = [];
  const each = (size, salt, share, make) => {
    for (let k = Math.floor(start / size); k * size < start + length; k++) {
      const q = (n) => hash(way, k, salt + n);
      if (q(0) < share) list.push({ q, ...make(k * size, q) });
    }
  };
  if (h > 1.8) {
    // Chambers follow the sewer, one behind the other.
    const sewer = (hash(way, 0, 52) - 0.5) * h * 1.2;
    each(SEWER, 1000, 0.5, (from, q) => {
      const [s, t] = [from + 1 + (SEWER - 2) * q(1), sewer + 0.4 * (q(2) - 0.5)];
      return { type: 'manhole', s0: s - 0.45, s1: s + 0.45, t0: t - 0.45, t1: t + 0.45 };
    });
  }
  each(EVERY, 2000, 0.8, (from, q) => {
    const k = q(1) < 0.14 ? 0 : 0.88 + 0.08 * q(2);
    if (q(3) < 0.22) {
      const s = from + 2 + (EVERY - 4) * q(4);
      const long = 0.45 + 0.35 * q(5);
      return { type: 'trench', k, s0: s - 0.12, s1: s + long + 0.12, t0: -h, t1: h, stations: ragged(q, -h - 0.1, h + 0.1, s, s + long, STEP * 1.4, 0.12) };
    }
    const [long, wide] = [1.4 + 3.4 * q(5) ** 1.6, Math.min(h - 0.5, 0.8 + 1.5 * q(6))];
    const s = from + 1 + (EVERY - 6) * q(4);
    const t = besideLines(street, -h + 0.25 + (2 * h - 0.5 - wide) * q(7), wide);
    return { type: 'patch', k, s0: s, s1: s + long, t0: t - 0.1, t1: t + wide + 0.1, stations: ragged(q, s, s + long, t, t + wide, STEP, 0.1, t + wide / 2) };
  });
  if (!major) {
    each(HOLES, 3000, 0.55, (from, q) => {
      const [r, s, t] = [0.22 + 0.4 * q(1), from + 1 + (HOLES - 2) * q(2), (q(3) - 0.5) * h * 1.4];
      return { type: 'hole', s0: s - r, s1: s + r, t0: t - r, t1: t + r };
    });
  } else if (h >= 2.7) {
    // From the edge of the road to somewhere between two lanes.
    each(LAYER, 4000, 0.75, (from, q) => {
      const long = 35 + 50 * q(1);
      const s = from + (LAYER - long) * q(2);
      const side = -inner || (q(3) < 0.5 ? 1 : -1);
      const edge = besideLines(street, side * (h - 2 - (h - 1.2) * q(4)) - 0.35, 0.7) + 0.35;
      const [t0, t1] = side > 0 ? [edge, h + 1] : [-h - 1, edge];
      return { type: 'layer', k: 0.93 + 0.04 * q(5), s0: s, s1: s + long, t0: t0 - 0.16, t1: t1 + 0.16, stations: ragged(q, s, s + long, t0, t1, LONG, 0.16, side * (h + 1)) };
    });
  }
  return (street.mendings = list);
}

/** Where something `wide` metres wide that begins at t would have a painted line in it, it lies beside the line instead. */
function besideLines(street, t, wide) {
  const line = linesOf(street).find((l) => l.t > t - 0.15 && l.t < t + wide + 0.15);
  if (!line) return t;
  return line.t - t > wide / 2 ? line.t - wide - 0.2 : line.t + 0.2;
}

/** The frame of a trench: across the road is along it. */
const turned = (leg) => ({ ...leg, s: leg.t, t: leg.s });

/**
 * Draw a piece of a road with everything that has been done to it.
 * @param {object} road {sheets, lift, street}
 * @param {number[][]} region
 * @param {(part: number[][], k: number) => void} fill draws tarmac; k: its brightness, 1 is that of the road
 */
export function mended(road, leg, region, fill) {
  const [s0, s1] = [...extent(region, leg.s)];
  const [t0, t1] = [...extent(region, leg.t)];
  let open = [region];
  for (const e of mendingsOf(road.street)) {
    if (e.s1 <= s0 || e.s0 >= s1 || e.t1 <= t0 || e.t0 >= t1) continue;
    open = open.flatMap((part) => {
      const rest = [];
      if (e.stations) {
        for (const piece of cutOut(part, e.type === 'trench' ? turned(leg) : leg, e.stations, rest)) laid(road, leg, piece, e, fill);
        return rest;
      }
      const square = cutRect(part, leg, e.s0, e.s1, e.t0, e.t1, rest);
      if (has(square) && e.type === 'manhole') manhole(road, leg, square, (e.s0 + e.s1) / 2, (e.t0 + e.t1) / 2, e.q(3));
      else if (has(square)) hole(road, leg, square, e, rest);
      return rest;
    });
  }
  for (const part of open) fill(part, 1);
}

function laid({ sheets, lift }, leg, piece, { type, k, q }, fill) {
  if (k > 0) fill(piece, k);
  else sheets.region('concrete_road', piece, lift, (type === 'trench' ? uvAcross : uvAlong)(leg, 2 * q(8), 1.3), CEMENT);
}

/** A shallow hole, its loose stones level with the road. */
function hole({ sheets, lift, street }, leg, square, { s0, s1, t0, t1, q }, rest) {
  const [r, x, z] = [(s1 - s0) / 2, ...placeOf(street, leg, (s0 + s1) / 2, (t0 + t1) / 2)];
  const inside = carve(square, blob(x, z, r, r * (0.6 + 0.4 * q(4)), Math.PI * q(5), (i) => q(10 + i)), rest);
  if (has(inside)) sheets.region(q(6) < 0.5 ? 'rail_ballast' : 'earth', inside, lift, uvAlong(leg), grey(0.82, 0.08));
}

/**
 * The edges of what has been laid: bitumen, a crack or nothing along parts of them. The inner side of a layer is one long seam.
 * @param {(what: 'crack' | 'seam', points: number[][], k: number, taper?: number) => void} draw see tracer() in asphalt.js
 */
export function edgesOf(street, leg, region, draw) {
  const [lo, hi] = [...extent(region, leg.s)];
  for (const { type, stations, q, s0, s1 } of mendingsOf(street)) {
    if (!stations || s1 <= lo || s0 >= hi) continue;
    for (const side of [1, 2]) {
      if (Math.abs(stations[2][side]) > street.half && type === 'layer') continue;
      const line = stations.map((p) => (type === 'trench' ? [p[side], p[0]] : [p[0], p[side]]));
      for (let i = 0, k = 0; i + 1 < line.length; k++) {
        const luck = q(400 + side * 40 + k);
        const n = 1 + Math.floor((type === 'layer' ? 5 : 3) * q(500 + side * 40 + k));
        const run = line.slice(i, i + n + 1);
        i += n;
        const [sealed, open] = type === 'layer' ? [0.3, 0.92] : [0.14, 0.6];
        if (luck < sealed) draw('seam', run, luck / sealed, 0.5);
        else if (luck < open) draw('crack', run, (luck - sealed) / (open - sealed), 0.5);
      }
    }
  }
}
