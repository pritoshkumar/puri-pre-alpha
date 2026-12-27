// Where the rows of barricades stand on the forecourt of the Lion Gate, see plaza.js. Without anything else, because the rules for
// goods on Grand Road (spill.js) ask for it as well.

/** The outer wall of the temple on the side of the Lion Gate, from north to south; its left is the forecourt. */
export const WALL = Object.freeze({ from: [125.89, -54.95], to: [104.12, 140.61], gate: 98 }); // gate: m along the wall
const LENGTH = Math.hypot(WALL.to[0] - WALL.from[0], WALL.to[1] - WALL.from[1]);
const [DX, DZ] = [(WALL.to[0] - WALL.from[0]) / LENGTH, (WALL.to[1] - WALL.from[1]) / LENGTH];
/** Direction away from the wall. */
export const AWAY = Math.atan2(DZ, -DX);
/** A place on the forecourt. @param {number} s m along the wall @param {number} off m from it */
export const onCourt = (s, off) => ({ x: WALL.from[0] + DX * s + DZ * off, z: WALL.from[1] + DZ * s - DX * off });

/** Rows, each from the way to the gate outwards: metres along the wall, metres from it, sections, and those that are missing. */
export const ROWS = Object.freeze([
  { from: 82.6, off: 16.6, by: -1, n: 14, gap: [6, 7] },
  { from: 77.2, off: 21.2, by: -1, n: 10, gap: [] },
  { from: 107.9, off: 16.7, by: 1, n: 10, gap: [] },
  { from: 111.9, off: 21.9, by: 1, n: 7, gap: [] },
]);
/** Points along the rows, 2 m apart. @returns {Array<[number, number]>} */
export const plazaPoints = () => ROWS.flatMap(({ from, off, by, n }) => Array.from({ length: n + 1 }, (_, i) => { const { x, z } = onCourt(from + 2 * by * i, off); return [x, z]; }));
