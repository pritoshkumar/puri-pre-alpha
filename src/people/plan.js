// How many people belong around the player, and where somebody is missing or too many are standing about.
//
// The numbers come from places.js, in squares of 20 m. Where a place is so busy that not all of them can be simulated, those
// further away are thinned out, as little as necessary: in a dense crowd nobody sees past the next rows of people.

import { smoothstep, span } from './mathx.js';
import { BLOCK } from './places.js';

/**
 * Metres to both sides of the player where nobody is left out. The area is longer where he looks and walks, and shorter behind
 * him: 1 / (1 - AHEAD) and 1 / (1 + AHEAD) times as far.
 */
const FULL = 24;
const AHEAD = 0.45;
/** Lanes are narrow and wind: from this many metres on fewer people walk there, and at the second distance only this share of them. */
const LANES = [60, 120, 0.3];
/**
 * Along the shops of Grand Road it is to be lively wherever the player walks, as far as he sees what people do there: about
 * `people` of them within some 50 m of him, those around him closer together than those across the street, but not more than
 * `most` times as many as places.js says. From `far` metres on they stand less close than it says, so that they are not more in all.
 */
const ALONG = { people: 195, near: 45, far: 90, most: 2.2, beyond: 0.58 };
const beside = (d) => 1.3 - 0.55 * smoothstep(14, 50, d);
/**
 * People come in groups. Where fewer than this belong in a square, it is counted together with those around it: otherwise every
 * group would be too many where it appears, and be sent away again within seconds.
 */
const FEW = 3;

export class Plan {
  /** @param {import('./places.js').Places} places @param {number} most people @param {number} reach metres */
  constructor(places, most, reach) {
    Object.assign(this, { places, most, reach });
    const n = (2 * Math.ceil(reach / BLOCK) + 2) ** 2;
    /** Squares around the player: 0 .. n - 1 of these arrays. */
    this.n = 0;
    this.block = new Int32Array(n);
    this.away = new Float32Array(n); // metres from the player
    this.felt = new Float32Array(n); // the same, but less ahead of him and more behind him
    this.full = new Float32Array(n); // people there on such a day
    this.want = new Float32Array(n); // people to be simulated
    this.have = new Uint16Array(n);
    /** The nine squares around each, itself among them, and who belongs and is there. */
    this.near = new Int16Array(9 * n);
    this.wantNear = new Float32Array(n);
    this.haveNear = new Uint16Array(n);
    /** Index in the arrays above by block, -1 out of reach. */
    this.slot = new Int16Array(places.blocks.length).fill(-1);
    /** Sum of `want`. */
    this.target = 0;
    this.x = NaN;
    this.z = NaN;
    this.lookX = 0;
    this.lookZ = 0;
    this.density = NaN;
  }

  /**
   * Work out where people belong, if the player has moved or turned or the day has become busier since the last time.
   * @param {number} [lookX] where he has been looking of late, a vector not longer than 1 @param {number} [lookZ]
   */
  update(x, z, density, lookX = 0, lookZ = 0) {
    if (span(x - this.x, z - this.z) < 3 && span(lookX - this.lookX, lookZ - this.lookZ) < 0.12 && density === this.density) return;
    Object.assign(this, { x, z, density, lookX, lookZ });
    const { places, block, away, felt, full, want, slot, reach, most } = this;
    for (let k = 0; k < this.n; k++) slot[block[k]] = -1;
    let n = 0;
    let total = 0;
    let shops = 0; // people before the shops of Grand Road near him, if there were as many as places.js says
    const [i0, i1] = [Math.floor((x - reach) / BLOCK), Math.floor((x + reach) / BLOCK)];
    const [j0, j1] = [Math.floor((z - reach) / BLOCK), Math.floor((z + reach) / BLOCK)];
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const b = places.blockAt((i + 0.5) * BLOCK, (j + 0.5) * BLOCK);
        if (b < 0) continue;
        const d = span((i + 0.5) * BLOCK - x, (j + 0.5) * BLOCK - z);
        if (d > reach) continue;
        block[n] = b;
        away[n] = d;
        felt[n] = d - AHEAD * (((i + 0.5) * BLOCK - x) * lookX + ((j + 0.5) * BLOCK - z) * lookZ);
        shops += places.blocks[b].grand * beside(d) * (1 - smoothstep(ALONG.near - 5, ALONG.near + 15, d));
        slot[b] = n++;
      }
    }
    this.n = n;
    const more = Math.min(ALONG.most, Math.max(1, ALONG.people / Math.max(1, shops)));
    for (let k = 0; k < n; k++) {
      const { people, lanes, grand } = places.blocks[block[k]];
      const close = more * beside(away[k]);
      const along = close + (ALONG.beyond - close) * smoothstep(ALONG.near, ALONG.far, away[k]);
      full[k] = Math.max(0, people - lanes * (1 - LANES[2]) * smoothstep(LANES[0], LANES[1], away[k]) + grand * (along - 1)) * density;
      total += full[k];
    }
    // Metres over which the crowd thins to a half.
    let half = Infinity;
    if (total > most) {
      let [near, far] = [4, 2000];
      for (let t = 0; t < 18; t++) {
        half = Math.sqrt(near * far);
        if (this.#sum(half) > most) far = half;
        else near = half;
      }
      half = near;
      total = this.#sum(half);
    }
    const share = Math.min(1, most / Math.max(total, 1e-6));
    this.half = half;
    this.target = 0;
    for (let k = 0; k < n; k++) {
      want[k] = full[k] * this.#thin(felt[k], half) * share;
      this.target += want[k];
    }
    const { near, wantNear } = this;
    for (let k = 0; k < n; k++) {
      const { x: bx, z: bz } = places.blocks[block[k]];
      wantNear[k] = 0;
      for (let q = 0; q < 9; q++) {
        const b = places.blockAt(bx + ((q % 3) - 1) * BLOCK, bz + (Math.floor(q / 3) - 1) * BLOCK);
        const m = b < 0 ? -1 : slot[b];
        near[9 * k + q] = m;
        if (m >= 0) wantNear[k] += want[m];
      }
    }
  }

  #thin(d, half) {
    return d <= FULL || half === Infinity ? 1 : 1 / (1 + ((d - FULL) / half) ** 2);
  }

  #sum(half) {
    let sum = 0;
    for (let k = 0; k < this.n; k++) sum += this.full[k] * this.#thin(this.felt[k], half);
    return sum;
  }

  /** Index of the square at a point, -1 where nobody belongs or that is out of reach. */
  at(x, z) {
    const b = this.places.blockAt(x, z);
    return b < 0 ? -1 : this.slot[b];
  }

  /** Count who is there. @param {number} count @param {Uint8Array} active @param {Float64Array} x @param {Float64Array} z */
  census(count, active, x, z) {
    this.have.fill(0, 0, this.n);
    for (let i = 0; i < count; i++) {
      if (!active[i]) continue;
      const k = this.at(x[i], z[i]);
      if (k >= 0) this.have[k]++;
    }
    const { near, have, haveNear } = this;
    for (let k = 0; k < this.n; k++) {
      let sum = 0;
      for (let q = 9 * k; q < 9 * k + 9; q++) if (near[q] >= 0) sum += have[near[q]];
      haveNear[k] = sum;
    }
  }

  /** Somebody has been sent away since the census. */
  left(k, people) {
    const { near, have, haveNear } = this;
    const n = Math.min(have[k], people);
    have[k] -= n;
    for (let q = 9 * k; q < 9 * k + 9; q++) if (near[q] >= 0) haveNear[near[q]] -= Math.min(n, haveNear[near[q]]);
  }

  /** Would there still be as many as belong there without a group of so many? */
  spares(k, people) {
    return this.want[k] < FEW ? this.haveNear[k] - people >= this.wantNear[k] : this.have[k] - people >= this.want[k];
  }

  /**
   * People missing in a square; negative where there are more than belong there by more than chance.
   * @param {boolean} [full] nobody else can come before somebody goes: then less is left to chance
   */
  lack(k, full = false) {
    const few = this.want[k] < FEW;
    const want = few ? this.wantNear[k] : this.want[k];
    const d = want - (few ? this.haveNear[k] : this.have[k]);
    if (d >= 0) return few ? (d * this.want[k]) / Math.max(want, 1e-6) : d;
    return Math.min(0, d + (full ? 0.4 : 1.5) * (1 + Math.sqrt(want)));
  }
}
