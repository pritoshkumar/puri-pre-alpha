// Where the forecourt of the railway station lies and where rickshaws wait there. MODELLED: see station.js.
//
// The traffic simulation reads this on the page's main thread: it must not pull in models, so it imports nothing but the random
// numbers.

import { Rng } from '../shared/rng.js';

/** Middle of the driveway in front of the entrance. u runs along the front of the building to the south-east, v away from it. */
export const ORIGIN = Object.freeze([2067.8, -270.5]);
export const U = Object.freeze([0.62414, 0.78132]);
export const V = Object.freeze([-U[1], U[0]]);
/** Faces of things look along +v with yaw 0 of the forecourt. */
export const YAW = Math.atan2(V[0], V[1]);
export const world = (u, v) => [ORIGIN[0] + u * U[0] + v * V[0], ORIGIN[1] + u * U[1] + v * V[1]];
/** Turned towards +v, -v, -u. */
export const [TO_TOWN, TO_BUILDING, TO_ENTRY] = [0, Math.PI, -Math.PI / 2];

export const BAY = Object.freeze({ wide: 2.2, long: 3.6 });
/** Two rows that face each other across an aisle; from the street they are entered at u = 12. `nose`: where the vehicles look. */
export const ROWS = Object.freeze([
  Object.freeze({ type: 'auto_rickshaw', u: 23.3, v: 13, n: 17, nose: TO_TOWN }),
  Object.freeze({ type: 'battery_rickshaw', u: 29.4, v: 22, n: 14, nose: TO_BUILDING }),
]);

/**
 * For src/traffic: middle of each vehicle, its yaw, its type, and whether somebody waits there on an ordinary day. `keep`:
 * circles in which nothing else should park, so that they can drive in and out.
 */
export const STAND = Object.freeze({
  name: 'Puri railway station',
  bays: Object.freeze(ROWS.flatMap(({ type, u, v, n, nose }) => {
    const rng = new Rng('bays', type);
    return Array.from({ length: n }, (_, i) => {
      const [x, z] = world(u + (i + 0.5) * BAY.wide + rng.range(-0.12, 0.12), v + (nose === TO_TOWN ? 0.2 : -0.2) + rng.range(-0.15, 0.15));
      return Object.freeze({ x, z, yaw: YAW + nose + rng.range(-0.05, 0.05), type, waits: rng.chance(0.85) });
    });
  })),
  keep: Object.freeze([14, 22, 30, 38, 46, 54, 62].map((u) => Object.freeze({ x: world(u, 17.5)[0], z: world(u, 17.5)[1], r: 7.5 }))),
});
