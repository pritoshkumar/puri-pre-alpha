// Who is where: a net of square cells around the player, each with a list of the people in it, so that neighbours are found
// without asking everybody.
//
//   for (let j = grid.head[c]; j >= 0; j = grid.link[j]) ...     the people in cell c = (row - z0) * SIDE + (column - x0)
//
// People come and go in the middle of a step, and a newcomer may get the number of somebody who has just left. So whoever is
// entered is taken out of the list he was in first: nobody is ever in two lists, and no list leads back into itself.

export const CELL = 2; // metres
export const SIDE = 192; // cells

export class Grid {
  /** @param {number} capacity numbers of people lie below this */
  constructor(capacity) {
    /** The first one in each cell, and the one after each; -1: nobody. */
    this.head = new Int16Array(SIDE * SIDE).fill(-1);
    this.link = new Int16Array(capacity).fill(-1);
    /** Cell in whose list somebody is, or -1. */
    this.cell = new Int32Array(capacity).fill(-1);
    /** Column and row of its first cell. */
    this.x0 = 0;
    this.z0 = 0;
  }

  /** Empty, with (x, z) in the middle. */
  clear(x, z) {
    this.head.fill(-1);
    this.cell.fill(-1);
    this.x0 = Math.floor(x / CELL) - SIDE / 2;
    this.z0 = Math.floor(z / CELL) - SIDE / 2;
  }

  /** Into the list of the cell round (x, z), and out of the one he is in. Further out nobody is entered. */
  enter(i, x, z) {
    this.remove(i);
    const a = Math.floor(x / CELL) - this.x0;
    const b = Math.floor(z / CELL) - this.z0;
    if (!(a >= 0 && b >= 0 && a < SIDE && b < SIDE)) return;
    const c = b * SIDE + a;
    this.cell[i] = c;
    this.link[i] = this.head[c];
    this.head[c] = i;
  }

  remove(i) {
    const { head, link, cell } = this;
    const c = cell[i];
    if (c < 0) return;
    cell[i] = -1;
    if (head[c] === i) {
      head[c] = link[i];
      return;
    }
    for (let j = head[c]; j >= 0; j = link[j]) {
      if (link[j] !== i) continue;
      link[j] = link[i];
      return;
    }
  }
}
