// The shortest way round a rectangle, by its corners: for whoever wants to get past something on wheels that stands in his way.
// In the frame of the rectangle: u ahead, v to its left.

import { span } from './mathx.js';

/** Its corners, counter-clockwise seen from above: ahead left, behind left, behind right, ahead right. Side k leads from corner k to the next one. */
export const CORNERS = Object.freeze([[1, 1], [-1, 1], [-1, -1], [1, -1]].map(Object.freeze));

export class Detour {
  constructor() {
    /** From each corner: metres to the goal, Infinity where no way leads there. */
    this.onward = new Float64Array(4);
    /** ... and the corner that comes next, -1: straight to the goal. */
    this.next = new Int8Array(4);
  }

  /**
   * @param {number} l @param {number} w half the sides of the rectangle on whose corners people turn, a little larger than the thing itself
   * @param {number} tu @param {number} tv the goal
   * @param {(k: number) => boolean} straight can one go straight from corner k to the goal?
   * @param {number} open bit k: there is room to walk along side k
   */
  plan(l, w, tu, tv, straight, open) {
    const { onward, next } = this;
    for (let k = 0; k < 4; k++) {
      onward[k] = straight(k) ? span(tu - CORNERS[k][0] * l, tv - CORNERS[k][1] * w) : Infinity;
      next[k] = -1;
    }
    // Round a corner, or two or three of them.
    for (let round = 0; round < 3; round++) {
      for (let k = 0; k < 4; k++) {
        if (((open >> k) & 1) === 0) continue;
        const side = 2 * (k & 1 ? w : l);
        const j = (k + 1) & 3;
        if (side + onward[j] < onward[k]) [onward[k], next[k]] = [side + onward[j], j];
        if (side + onward[k] < onward[j]) [onward[j], next[j]] = [side + onward[k], k];
      }
    }
    return this;
  }
}
