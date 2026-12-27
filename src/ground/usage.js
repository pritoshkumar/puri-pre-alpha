// What daily use does to the paved ground between a main road and its houses: dark with tyres and oil where vehicles stand,
// dusty behind them, where nobody sweeps, and trodden smooth and dark along the shops. Only tone and dust, as a finish has them
// across a street (sheets.js), more in some places than in others. Only level 0. All MODELLED.

import { drift } from './partition.js';
import { slices } from './streets.js';

/** From the edge of the road: [metres, brightness, dustiness]. */
const ROAD = [[0, 1, 0.8], [1.3, 0.74, 0.1], [2.9, 0.95, 0.35]];
/** The same from the nearest wall. */
const SHOPS = [[2.6, 1, 0.35], [1.25, 0.78, 0], [0.2, 0.92, 0.45]];
const CLOSE = 0.4; // m: so near to a border of the lot no other cut is worth while

/**
 * Whatever is laid on a paved lot, as it looks after years.
 * @param {import('./sheets.js').Sheets} sheets
 * @param {import('./fronts.js').Lot} lot
 * @returns {Pick<import('./sheets.js').Sheets, 'ease' | 'region'>}
 */
export function used(sheets, lot, leg) {
  if (lot.type !== 'grand' && lot.type !== 'major') return sheets;
  const whole = lot.whole ?? lot;
  const { worn, faint, turns } = (whole.marks ??= marksOf(whole));
  const cuts = turns.filter((t) => Math.abs(t) > lot.near + CLOSE && Math.abs(t) < lot.deep - CLOSE);
  return {
    ease: sheets.ease,
    region(material, loops, lift, uv, finish) {
      // Some finishes are dusty everywhere; soil is dust itself.
      const [least, most] = material === 'earth' ? [0, 0] : [finish.nodes?.[2] ?? 0, 2];
      const nodes = (list) => (least > 0 || most < 1 ? list.map((v, i) => (i % 3 === 2 ? Math.min(most, Math.max(v, least)) : v)) : list);
      const look = { ...finish, across: leg.t, nodes: nodes(worn), instead: { nodes: nodes(faint), weight: spared } };
      for (const part of slices(loops, leg.t, cuts)) if (part.length) sheets.region(material, part, lift, uv, look);
    },
  };
}

/** 0..1: how little a place is used. */
const spared = (x, z) => Math.min(1, Math.max(0, 1.8 * drift(x, z, 5.7, 12) - 0.35));

/** Nodes of brightness and dust along t, and where between the borders of the lot they turn. */
function marksOf({ street: { half }, side, front }) {
  const marks = ROAD.map(([d, k, dust]) => [half + d, k, dust]);
  const turns = [marks[1][0]];
  if (front !== null) {
    SHOPS.forEach(([d, k, dust], i) => {
      if (front - d < marks.at(-1)[0] + 0.3) return;
      marks.push([front - d, k, dust]);
      if (i === 1) turns.push(front - d);
    });
  }
  const nodes = (change) => (side > 0 ? marks : marks.toReversed()).flatMap(([t, k, dust]) => [t * side, ...change(k, dust)]);
  return {
    worn: nodes((k, dust) => [k, dust]),
    faint: nodes((k, dust) => [1 - (1 - k) * 0.25, 0.1 + dust * 0.6]),
    turns: (side > 0 ? turns : turns.toReversed()).map((t) => t * side),
  };
}
