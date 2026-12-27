// How much stands along the streets. Every density of this folder is in this one table.
//
// DOCUMENTED (docs/references/street.md): 1,208 street vendors were counted on Grand Road, 627 of them had been moved to a vending
// zone by March 2026, and the move was not finished in October. So at most 581 can be left, 10.8 per 100 m and side; photographs of
// 2011 to 2018 show more than there are today. Nothing else here is documented as a number.
// MODELLED: every number in the table. What stands before houses belongs above all to their shops; free vendors are few.

import { isGrandRoad } from './lines.js';

/** Metres from the Lion Gate along which Grand Road is densest. */
export const NEAR_TEMPLE = 500;

/**
 * temple: Grand Road near the Lion Gate, grand: the rest of it, trade: other main streets, lane: small ones, sea: around
 * Swargadwar, shore: the rest of Marine Drive, station: the streets around the railway station, court: beside the forecourt.
 * @typedef {'temple' | 'grand' | 'trade' | 'lane' | 'sea' | 'shore' | 'station' | 'court'} Area
 */
const PER_100_M = {
  /** Free vendors with a cart, a mat or baskets, along houses 3 to 8 m before them. */
  vendors: { temple: 3.8, grand: 3.8, trade: 2.3, lane: 1, sea: 8, shore: 3, station: 7, court: 11 },
  /** Goods on a cloth on the ground, 2 x 3 m. */
  sheets: { temple: 2.6, grand: 2.6, trade: 1 },
  /** Fixed stalls in rows, tables under roofs, tea, cabins: only where no houses are mapped along Grand Road. */
  stalls: { temple: 5, grand: 5 },
  /** Umbrellas of 2 to 2.5 m, over vendors, sheets and shops. */
  parasols: { temple: 6.5, grand: 2.6, trade: 1 },
  /** Parked motorcycles and scooters, those of src/traffic included; none on ground that is closed to vehicles. */
  twoWheelers: { temple: 17, grand: 17, trade: 8, lane: 2 },
  /** Heaps of rubbish, 1 to 2 m wide. */
  rubbish: { temple: 3, grand: 3, trade: 1.5, lane: 0.7 },
  /** Broken slabs over a drain, 3 to 6 m long. */
  slabs: { temple: 1.6, grand: 1.6, trade: 0.8 },
  /** A barricade of bamboo, lying or leaning. */
  bamboo: { temple: 0.8, grand: 0.8, trade: 0.4 },
  /** Sand or bricks for some building. */
  heaps: { temple: 0.7, grand: 0.9, trade: 0.5, lane: 0.6 },
  /** Everything else that lies and stands about at the edge of the street: barrows, bicycles, benches, bins, packed goods. */
  loose: { temple: 6.5, grand: 6.5, trade: 11, lane: 18, station: 8.7, court: 6.2 },
  /** The same behind that, at walls that stand far back. */
  behind: { temple: 9, grand: 9 },
};
const SHARES = {
  /** Of the front of houses with shops: tarpaulins on poles, all before open shops. */
  tarps: { temple: 0.45, grand: 0.25, trade: 0.12 },
  /** Of the other open shops: those with some of their goods on the ground before them. */
  spread: { temple: 0.9, grand: 0.85, trade: 0.5 },
  /** Of the poles for wires: those with loops of black cable. */
  coils: { temple: 0.7, grand: 0.6, trade: 0.45, lane: 0.25 },
};
/** Pieces that hang at least from a metre of the edge of a tarpaulin, where the trade hangs things. */
export const HUNG = 4;

export const DENSITY = Object.freeze({ ...PER_100_M, ...SHARES });

/** @param {keyof typeof DENSITY} what @param {Area} area @returns {number} per 100 m and side, or a share */
export const density = (what, area) => DENSITY[what][area] ?? 0;
/** Metres from one to the next on average. */
export const pitch = (what, area) => { const n = density(what, area); return n ? 100 / n : Infinity; };

/** Classes of streets that count as main ones. */
export const MAIN = new Set(['trunk', 'primary', 'secondary', 'tertiary']);
/** What kind of street a place is in. @param {any} seg @param {number} toGate metres to the Lion Gate @returns {Area} */
export const areaOf = (seg, toGate) => (isGrandRoad(seg) ? (toGate < NEAR_TEMPLE ? 'temple' : 'grand') : MAIN.has(seg.cls) ? 'trade' : 'lane');
