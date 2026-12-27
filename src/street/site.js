// What is known about the ground of one tile, and about streets and walking lines everywhere.
//
// A tile only knows its own surfaces. Beyond its border nothing is known, so whatever needs to know its surroundings keeps
// away from the border, and only fences and barricades that a rule of the whole town puts there may cross it.

import { Words, packSolids } from '../core/pack_solids.js';
import { SurfaceIndex } from '../core/surface_index.js';
import { WORLD } from '../shared/world_config.js';

const SIZE = WORLD.tileSize;
const sites = new WeakMap();

export class Site {
  constructor(tile) {
    this.key = tile.key;
    const [ix, iz] = tile.key.split('_').map(Number);
    this.x0 = ix * SIZE;
    this.z0 = iz * SIZE;
    this.x1 = this.x0 + SIZE;
    this.z1 = this.z0 + SIZE;
    const { surfaces, words } = packSolids([], tile.surfaces);
    this.index = new SurfaceIndex(surfaces, new Words(words));
  }

  /** @returns {Site} kept with the tile, so that its levels of detail share it */
  static of(tile) {
    let site = sites.get(tile);
    if (!site) sites.set(tile, (site = new Site(tile)));
    return site;
  }

  holds(x, z) {
    return x >= this.x0 && x < this.x1 && z >= this.z0 && z < this.z1;
  }

  /** What is known about the surface at a point of this tile (its `kind` above all), or null where a building stands. */
  at(x, z) {
    const i = this.index.find(x, z);
    return i < 0 ? null : this.index.infoAt(i);
  }

  /** Height of the walkable surface above the terrain. */
  lift(x, z) {
    return this.holds(x, z) ? (WORLD.lift[this.at(x, z)?.kind] ?? 0) : 0;
  }

  /** Is there no house within `margin` of an outline? Beyond the border of the tile nothing is known and nothing is said. */
  freeAround(ring, margin) {
    for (let i = 0; i < ring.length; i++) {
      const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const [ux, uz] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
      // Along the side at the full margin, and round the corner.
      const n = Math.max(1, Math.ceil(l / 0.3));
      for (let k = 0; k <= n; k++) if (!this.#open(p[0] + ux * ((l * k) / n) + uz * margin, p[1] + uz * ((l * k) / n) - ux * margin)) return false;
      for (const [a, b] of [[0, 1], [0.38, 0.92], [0.71, 0.71], [0.92, 0.38]]) {
        if (!this.#open(q[0] + (ux * a + uz * b) * margin, q[1] + (uz * a - ux * b) * margin)) return false;
      }
    }
    return true;
  }

  #open(x, z) {
    return !this.holds(x, z) || this.index.find(x, z) >= 0;
  }
}

export const tileKeyAt = (x, z) => `${Math.floor(x / SIZE)}_${Math.floor(z / SIZE)}`;

/** Cut a straight line at the borders of the tiles. @returns {Array<{key: string, a: P2, b: P2}>} */
export function cutAtTiles(a, b) {
  const cuts = [0, 1];
  for (const k of [0, 1]) {
    const [p, q] = [a[k], b[k]];
    if (Math.abs(q - p) < 1e-9) continue;
    const [lo, hi] = [Math.min(p, q), Math.max(p, q)];
    for (let i = Math.floor(lo / SIZE) + 1; i * SIZE < hi; i++) cuts.push((i * SIZE - p) / (q - p));
  }
  cuts.sort((s, t) => s - t);
  const at = (t) => (t === 0 ? a : t === 1 ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  const out = [];
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i] - cuts[i - 1] < 1e-9) continue;
    const [p, q] = [at(cuts[i - 1]), at(cuts[i])];
    out.push({ key: tileKeyAt((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), a: p, b: q });
  }
  return out;
}

/** Height of the ground, 0 where the terrain does not know it. */
export function groundOf(terrain) {
  return (x, z) => {
    const h = terrain?.heightAt(x, z);
    return Number.isFinite(h) ? h : 0;
  };
}
