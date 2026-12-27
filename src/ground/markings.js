// Painted lines, zebra crossings and stop lines, sparse as they are in an Indian town. Positions and wear are MODELLED; widths and
// dashes follow the sources in docs/references/ground.md. Paint is cut out of the tarmac, not laid on it.

import { hash } from './partition.js';
import { extent, slices, uvAlong } from './streets.js';

const DASH = 3; // m: centre line of urban roads, see docs/references/ground.md
const PERIOD = 7.5;
const LINE = 0.075; // m: half the width of a centre line
const FADED = 0.3; // share of the length on which the paint has worn away completely

const has = (region) => region.length > 0;

/** Painted lines along a street: t, half width, whether unbroken, and the share that has worn away. */
export function linesOf(street) {
  const { half: h, cls, oneway, inner } = street;
  if (street.lines) return street.lines;
  const lines = [];
  if (street.grand) {
    // Hardly more than traces are left: a double line where the two directions meet, one where the lanes end. MODELLED.
    if (inner) lines.push({ t: inner * (h - 0.16), w: 0.06, solid: true, salt: 7, faded: 0.55 }, { t: -inner * (h - 2.55), w: 0.06, solid: true, salt: 8, faded: 0.66 });
    else if (h > 4) lines.push({ t: 0, w: LINE, solid: true, salt: 7, faded: 0.5 });
  } else if (street.major) {
    if (!oneway && h >= 2.75 && (h >= 3.4 || street.trait(51) < 0.6)) lines.push({ t: 0, w: LINE, solid: h >= 6.5, salt: 0 });
    if (h >= 6.5) for (const t of oneway ? [0] : [-h / 2, h / 2]) lines.push({ t, w: 0.05, solid: false, salt: 1 + Math.sign(t) });
    if (cls === 'trunk') for (const side of [-1, 1]) if (side !== inner) lines.push({ t: side * (h - 0.6), w: 0.05, solid: true, salt: 5 + (side > 0 ? 1 : 0) });
  }
  return (street.lines = lines);
}

/** Zebra crossings and stop lines where major streets meet; about half of the junctions have none. */
export function zonesOf(street) {
  if (street.zones) return street.zones;
  const zones = [];
  const { start, length, ends, half: h, oneway } = street;
  ends.forEach((end, e) => {
    if (!street.major || street.grand || end.major === 0 || h < 2.9 || hash(end.node, 0, 52) > 0.5) return;
    const d = end.major + 1.6;
    if (length < d + 8) return;
    const place = (a, b) => (e === 0 ? [start + a, start + b] : [start + length - b, start + length - a]);
    const [s0, s1] = place(d, d + 3);
    if (bends(street, s0 - 1, s1 + 1)) return; // bars are painted straight
    zones.push({ type: 'zebra', s0, s1 });
    // Traffic keeps left: whoever drives towards the junction stands on the left half of the road.
    if (oneway === 0 || (oneway > 0) === (e === 1)) {
      const [a, b] = place(d + 4, d + 4.3);
      const left = oneway !== 0 ? [-h + 0.25, h - 0.25] : e === 1 ? [-h + 0.25, -0.15] : [0.15, h - 0.25];
      zones.push({ type: 'stop', s0: a, s1: b, t0: left[0], t1: left[1] });
    }
  });
  return (street.zones = zones);
}

const PAINT = { r: 0.92, g: 0.91, b: 0.88 };
const WORN = { r: 0.86, g: 0.85, b: 0.82 };

export function paintZone(road, leg, region, zone, look) {
  const { sheets, lift, street } = road;
  const h = street.half;
  if (zone.type === 'stop') {
    const [left, line, right] = slices(region, leg.t, [zone.t0, zone.t1]);
    for (const part of [left, right]) if (has(part)) sheets.region('asphalt', part, lift, uvAlong(leg), look);
    if (has(line)) sheets.region('road_paint', line, lift, uvAlong(leg), PAINT);
    return;
  }
  // Bars 0.5 m wide along the direction of travel. MODELLED size; the Indian standard was not available.
  const bars = Math.floor(h - 0.25);
  const cuts = [];
  for (let k = -bars; k <= bars; k++) cuts.push(k - 0.25, k + 0.25);
  slices(region, leg.t, cuts).forEach((part, i) => {
    if (!has(part)) return;
    if (i % 2 === 0) sheets.region('asphalt', part, lift, uvAlong(leg), look);
    else sheets.region('road_paint', part, lift, uvAlong(leg, 0, hash(street.way, i, 53) * 4), PAINT);
  });
}

/** Does the street turn noticeably between two positions? */
function bends(street, a, b) {
  return street.legs.some(({ s0, ux, uz }, i) => i > 0 && street.start + s0 > a && street.start + s0 < b && street.legs[i - 1].ux * ux + street.legs[i - 1].uz * uz < 0.997);
}

export function markedStrip(road, leg, strip, line, look) {
  const { sheets, lift, street } = road;
  const [lo, hi] = extent(strip, leg.s);
  const from = street.ends[0].major ? street.start + street.ends[0].major + 6.5 : -Infinity;
  const to = street.ends[1].major ? street.start + street.length - street.ends[1].major - 6.5 : Infinity;
  const cuts = [];
  const step = line.solid ? 6 : PERIOD;
  const dash = line.solid ? 6 : DASH;
  for (let k = Math.floor(lo / step); k * step < hi; k++) {
    const [a, b] = [Math.max(k * step, from), Math.min(k * step + dash, to)];
    if (b - a < 0.3 || (!line.solid && bends(street, a, b))) continue; // dashes are painted straight
    // Wear comes in stretches: neighbouring dashes share their fate, and single ones are missing as well.
    if (hash(street.way, Math.floor((k * step) / (line.faded ? 18 : 45)), 54 + line.salt) < (line.faded ?? FADED) || hash(street.way, k, 60 + line.salt) < 0.1) continue;
    cuts.push(a, b);
  }
  slices(strip, leg.s, cuts).forEach((part, i) => {
    if (!has(part)) return;
    if (i % 2) sheets.region('road_paint', part, lift, uvAlong(leg, 0, 1.3 * line.salt), line.faded ? WORN : PAINT);
    else sheets.region('asphalt', part, lift, uvAlong(leg), look);
  });
}
