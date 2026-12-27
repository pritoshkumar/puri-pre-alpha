// Decides which pieces of the town are needed and which are shown, from the position of the eye. Pure logic: no GPU, no
// timers, no workers. Rules it never breaks:
//   * a tile is always represented by exactly one set of pieces, so there are neither holes nor doubles
//   * a finer piece replaces a coarser one only when it is completely there
//   * thresholds have slack, so walking to and fro on a boundary does not make anything flicker
//   * whatever the colliders of a tile depend on is wanted as soon as they are

import { WORLD } from '../shared/world_config.js';
import { QUARTERS } from '../world/tile_content.js';

/** Distances in metres from the eye to the nearest edge of the piece. `keep` is the slack. */
export const REACH = Object.freeze({
  full: 55, // LOD 0 houses
  fullKeep: 70,
  near: 240, // LOD 1 houses, furniture
  nearKeep: 275,
  groundFull: 90,
  groundKeep: 110,
  solid: 130, // colliders
  solidKeep: 220,
  town: 480, // open sky and long shadows; the town map covers 500 m
  townKeep: 640,
  memory: 90, // a hidden piece is dropped when it is this much farther away than needed
});

/** Landmarks have their own, larger distances. */
export const LANDMARK_REACH = Object.freeze([140, 600]);
/**
 * Models stand out beyond the mapped outline by steps, porches, canopies and kerbs, at most this many metres:
 * tests/stream/landmarks.test.mjs looks at all of them. Tiles within that distance get the solids of the landmark as well.
 */
export const SPREAD = 40;

/** Distance from a point to an axis-aligned square. */
const toSquare = (x, z, x0, z0, size) => Math.hypot(Math.max(x0 - x, 0, x - x0 - size), Math.max(z0 - z, 0, z - z0 - size));

export class Planner {
  /**
   * @param {{key: string}[]} tiles
   * @param {Array<{id: string, x: number, z: number, radius: number}>} [landmarks]
   * @param {typeof REACH} [reach]
   */
  constructor(tiles, landmarks = [], reach = REACH) {
    this.reach = reach;
    const size = WORLD.tileSize;
    /** `open`: groups of pieces of which one is needed, and none exists yet, to show the tile without its far piece. */
    this.tiles = tiles.map(({ key }) => {
      const [ix, iz] = key.split('_').map(Number);
      return { key, x0: ix * size, z0: iz * size, near: false, full: new Array(QUARTERS).fill(false), groundFull: false, solid: false, town: false, d: Infinity, open: [] };
    });
    this.landmarks = landmarks.map((l) => ({ ...l, lod: 2, d: Infinity }));
    /** Colliders of landmarks that reach into a tile: without them the tile is not complete. @type {Map<string, string[]>} */
    this.needs = new Map();
    for (const { key, x0, z0 } of this.tiles) {
      const inside = landmarks.filter((l) => toSquare(l.x, l.z, x0, z0, size) < l.radius + SPREAD);
      if (inside.length) this.needs.set(key, inside.map((l) => `@${l.id}/solid`));
    }
    /** Pieces that exist, by id. @type {Set<string>} */
    this.have = new Set();
    /** Wanted pieces that do not exist yet, by id, with their priority: smaller is more urgent. @type {Map<string, number>} */
    this.wanted = new Map();
    /** Pieces to be drawn now. @type {Set<string>} */
    this.shown = new Set();
    /** Tiles whose colliders are needed. @type {Set<string>} */
    this.solid = new Set();
    /** Existing pieces nobody needs any more. @type {string[]} */
    this.surplus = [];
  }

  /** Tell the planner that a piece has arrived or is gone. What could not be built stays wanted, and what there is, is shown. */
  arrived(id) {
    this.have.add(id);
    this.wanted.delete(id);
  }

  gone(id) {
    this.have.delete(id);
  }

  /** Recompute everything for an eye at (x, z). Pieces `town` are never in `shown`: they are light, not geometry. */
  update(x, z) {
    const { reach, have, wanted, shown, solid } = this;
    const size = WORLD.tileSize;
    const half = size / 2;
    wanted.clear();
    shown.clear();
    solid.clear();
    const keep = new Set();
    const want = (id, priority) => {
      keep.add(id);
      if (!have.has(id)) wanted.set(id, Math.min(priority, wanted.get(id) ?? Infinity));
    };

    for (const t of this.tiles) {
      const d = toSquare(x, z, t.x0, t.z0, size);
      t.d = d;
      t.near = d < (t.near ? reach.nearKeep : reach.near);
      t.groundFull = d < (t.groundFull ? reach.groundKeep : reach.groundFull);
      t.solid = d < (t.solid ? reach.solidKeep : reach.solid);
      if (t.solid) {
        solid.add(t.key);
        want(`${t.key}/solid`, d - 1000);
        for (const id of this.needs.get(t.key) ?? []) {
          solid.add(id.split('/')[0]);
          want(id, d - 1000);
        }
      }

      t.town = d < (t.town ? reach.townKeep : reach.town);
      if (t.town) want(`${t.key}/town`, d + 30);

      const far = `${t.key}/far/2`;
      want(far, d + 400);
      const near = [];
      t.open.length = 0;
      const pick = (ids, lod, close) => {
        const best = this.#best(ids, lod, keep, close);
        if (best === null) t.open.push(ids);
        near.push(best);
      };
      if (d < reach.nearKeep + reach.memory) {
        const grounds = [`${t.key}/ground/0`, `${t.key}/ground/1`];
        if (t.near) want(grounds[t.groundFull ? 0 : 1], d - 60);
        pick(grounds, t.groundFull ? 0 : 1, d < reach.groundKeep + reach.memory);
        for (let q = 0; q < QUARTERS; q++) {
          const dq = toSquare(x, z, t.x0 + (q & 1) * half, t.z0 + (q >> 1) * half, half);
          t.full[q] = dq < (t.full[q] ? reach.fullKeep : reach.full);
          const ids = [`${t.key}/q${q}/0`, `${t.key}/q${q}/1`];
          if (t.near) {
            want(ids[1], dq);
            if (t.full[q]) want(ids[0], dq + 5);
          }
          pick(ids, t.full[q] ? 0 : 1, dq < reach.fullKeep + reach.memory);
        }
      }
      if (t.near && near.length && t.open.length === 0) for (const id of near) shown.add(id);
      else if (have.has(far)) shown.add(far);
      else for (const id of near) if (id !== null) shown.add(id); // the very start, or a far piece still being built
    }

    for (const l of this.landmarks) {
      const d = Math.max(0, Math.hypot(x - l.x, z - l.z) - l.radius);
      l.d = d;
      const [full, medium] = LANDMARK_REACH;
      const fits = (lod, slack) => d < (lod === 0 ? full : medium) * slack;
      if (l.lod > 0 && fits(0, 1)) l.lod = 0;
      else if (l.lod === 0 && !fits(0, 1.2)) l.lod = 1;
      if (l.lod === 2 && fits(1, 1)) l.lod = 1;
      else if (l.lod === 1 && !fits(1, 1.2)) l.lod = 2;
      const ids = [0, 1, 2].map((lod) => `@${l.id}/mark/${lod}`);
      want(ids[2], d - 100);
      if (l.lod < 2) want(ids[1], d - 50);
      if (l.lod === 0) want(ids[0], d);
      const best = this.#best(ids, l.lod, keep, true);
      if (best !== null) shown.add(best);
    }
    this.surplus = [...have].filter((id) => !keep.has(id) && !shown.has(id));
  }

  /** The existing piece closest to the desired level, finer ones first when equally close. `near`: worth keeping around. */
  #best(ids, lod, keep, near) {
    let best = null;
    let distance = Infinity;
    ids.forEach((id, k) => {
      if (!this.have.has(id)) return;
      if (near || k === lod) keep.add(id);
      if (Math.abs(k - lod) < distance) {
        distance = Math.abs(k - lod);
        best = id;
      }
    });
    if (best !== null) keep.add(best);
    return best;
  }
}

/** Taking over from one piece to another: levels in 0..1 that the shaders turn into complementary dither patterns. */
export class Fades {
  /** @param {number} seconds duration of a change; 0 switches at once */
  constructor(seconds = 0.35) {
    this.seconds = seconds;
    /** @type {Map<string, {level: number, leaving: boolean}>} */
    this.items = new Map();
  }

  /**
   * @param {Set<string>} shown
   * @param {number} dt
   */
  update(shown, dt) {
    const step = this.seconds > 0 ? dt / this.seconds : 1;
    for (const id of shown) {
      const item = this.items.get(id);
      if (!item) this.items.set(id, { level: this.items.size === 0 || this.seconds === 0 ? 1 : 0, leaving: false });
      else item.leaving = false;
    }
    for (const [id, item] of this.items) {
      if (!shown.has(id)) item.leaving = true;
      item.level = Math.min(1, Math.max(0, item.level + (item.leaving ? -step : step)));
      if (item.leaving && item.level === 0) this.items.delete(id);
    }
  }

  /** Value for the shader: 1 fully there, 0..1 coming, -1..0 going. */
  value(id) {
    const item = this.items.get(id);
    return item ? (item.leaving ? -item.level : item.level) : 0;
  }
}
