// Nobody next to somebody who looks the same. There are two dozen figures for nine hundred people, so whoever comes gets clothes
// of other colours than the same figure wears near by.

import { CHARACTERS, paletteOf } from './cast.js';
import { SLOT } from './skinned_mesh.js';

/** Metres within which two people must not look like copies of each other, and further out, from where they may meet. */
export const CLOSE = 15;
const MEET = 45;
/** So many looks are tried; the one with the fewest doubles wins. */
const TRIES = 14;
/** Colours that differ by less, summed over red, green and blue (0 to 255 each), look the same from a few steps away. */
const SAME = 48;
/** What it counts if only the larger garment is the same, against 1 for a double, and with how little one is content. */
const PARTLY = 0.12;
const CONTENT = 0.13;

/** In a sari one sees the cloth first and the face after it, so all women in saris count as one figure. */
const SARI = 1000;
const FIGURE = CHARACTERS.map((name, i) => (/sari/.test(name) ? SARI : i));
const apart = (a, b) => Math.abs((a >> 16) - (b >> 16)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs((a & 255) - (b & 255));

export class Clothes {
  constructor(capacity) {
    /** What one sees most of, and the rest: the cloth of a sari and its blouse; a shirt and the trousers. */
    this.first = new Int32Array(capacity);
    this.second = new Int32Array(capacity);
  }

  /** Whether two people wear nearly the same on the same figure. `crowd`: arrays `character`. */
  alike(crowd, i, j) {
    return FIGURE[crowd.character[i]] === FIGURE[crowd.character[j]] && this.#same(j, this.first[i], this.second[i]) === 1;
  }

  /** How much person j looks like somebody of the same figure in these colours. */
  #same(j, first, second) {
    if (apart(this.first[j], first) >= SAME) return 0;
    return apart(this.second[j], second) < SAME ? 1 : PARTLY;
  }

  /** Seed of the clothes for person i, who has just come to (x[i], z[i]). */
  choose(crowd, i, rng) {
    const { x, z, character, active, used } = crowd;
    const figure = FIGURE[character[i]];
    const near = [];
    for (let j = 0; j < used; j++) {
      if (!active[j] || j === i || FIGURE[character[j]] !== figure) continue;
      const d = Math.max(Math.abs(x[j] - x[i]), Math.abs(z[j] - z[i]));
      if (d < MEET) near.push(j, d < CLOSE ? 1 : 0.2);
    }
    const slots = figure === SARI ? [SLOT.LOWER, SLOT.UPPER] : [SLOT.UPPER, SLOT.LOWER];
    let best = 0;
    let least = Infinity;
    for (let k = 0; k < TRIES && least > CONTENT; k++) {
      const look = rng.int(0, 65535);
      const palette = paletteOf(CHARACTERS[character[i]], look);
      const [first, second] = [palette[slots[0]], palette[slots[1]]];
      let doubles = 0;
      for (let n = 0; n < near.length; n += 2) doubles += near[n + 1] * this.#same(near[n], first, second);
      if (doubles >= least) continue;
      least = doubles;
      best = look;
      this.first[i] = first;
      this.second[i] = second;
    }
    return best;
  }
}
