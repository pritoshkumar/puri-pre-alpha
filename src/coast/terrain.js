// The ground at the coast. Wraps the project terrain and has the same interface, so that the walker, the traversal tester,
// the beach mesh and the plants all stand on exactly the same height function.
//
// No elevation data is loaded, and a model with a 30 m grid could not describe a beach anyway. From the sea to the back of the mapped
// beach the height is therefore a MODELLED cross-shore profile hung on the OBSERVED coastline and beach width. Behind the
// beach the project terrain is returned unchanged.

import { SEA, SHORE } from './params.js';
import { noise2, smoothstep } from './noise.js';

const START = SHORE.highWater / SHORE.foreshoreSlope + SHORE.terraceDepth / SHORE.foreshoreSlope; // m offshore of the coastline
const SHIFT = (SHORE.terraceDepth / SHORE.deanA) ** 1.5;
const ROUNDING = 0.2; // m of height within which the foot of the foreshore is rounded

/** Height of the mean beach profile above mean sea level, without relief, at signed distance s from the mapped coastline. */
export function beachProfile(s) {
  if (s >= 0) {
    const rise = SHORE.bermHeight - SHORE.highWater;
    return SHORE.highWater + rise * (1 - Math.exp((-s * SHORE.foreshoreSlope) / rise));
  }
  const steep = SHORE.highWater + s * SHORE.foreshoreSlope;
  const flat = -SHORE.deanA * Math.max(0, SHIFT - s - START) ** (2 / 3);
  // The higher of the two, with a rounded foot. The rounding fades out towards the coastline, where the height is given.
  const d = Math.abs(steep - flat);
  return Math.max(steep, flat) + ((Math.sqrt(d * d + ROUNDING * ROUNDING) - d) / 2) * smoothstep(0, 12, -s);
}

const probe = {};

export class CoastTerrain {
  /**
   * @param {{heightAt(x: number, z: number): number | null}} base project terrain
   * @param {import('./frame.js').ShoreFrame} frame
   */
  constructor(base, frame) {
    this.base = base;
    this.frame = frame;
  }

  /** How far the shaped beach reaches inland here. */
  reach(line, along) {
    return Math.max(SHORE.fallbackWidth, this.frame.width(line, along) - SHORE.verge);
  }

  /** Metres, or null where the project terrain is needed but unknown. */
  heightAt(x, z) {
    const { s, along, line } = this.frame.at(x, z, probe);
    if (s > 0) {
      const reach = this.reach(line, along);
      if (s >= reach) return this.base.heightAt(x, z);
      const from = Math.max(Math.min(reach / 2, 10), reach - SHORE.blend);
      const share = 1 - smoothstep(from, reach, s);
      const shaped = this.#shape(x, z, s, along);
      if (share >= 1) return shaped;
      const h = this.base.heightAt(x, z);
      return h === null ? null : h + (shaped - h) * share;
    }
    return this.#shape(x, z, s, along);
  }

  #shape(x, z, s, along) {
    let y = SEA.level + beachProfile(s);
    if (s > 6) y += SHORE.reliefHeight * smoothstep(6, 20, s) * (2 * noise2(x / SHORE.reliefLength, z / SHORE.reliefLength, 11) - 1);
    if (s > -14 && s < 16) {
      const zone = smoothstep(-14, -2, s) * (1 - smoothstep(4, 16, s));
      const phase = (along / SHORE.cuspLength + 0.5 * noise2(along / 90, 0, 23)) * 2 * Math.PI;
      y += SHORE.cuspHeight * zone * Math.cos(phase);
    }
    return y;
  }

  /** Is the height here shaped by the beach profile (rather than taken from the project terrain)? */
  shapes(x, z) {
    const { s, along, line } = this.frame.at(x, z, probe);
    return s < this.reach(line, along);
  }

  gradientAt(x, z, out = [0, 0]) {
    const h = 0.25;
    if (!this.shapes(x, z) && this.base.gradientAt) return this.base.gradientAt(x, z, out);
    const [e, w, s, n] = [this.heightAt(x + h, z), this.heightAt(x - h, z), this.heightAt(x, z + h), this.heightAt(x, z - h)];
    if (e === null || w === null || s === null || n === null) return null;
    out[0] = (e - w) / (2 * h);
    out[1] = (s - n) / (2 * h);
    return out;
  }

  normalAt(x, z, out = [0, 1, 0]) {
    const g = this.gradientAt(x, z);
    if (!g) return null;
    const l = Math.hypot(g[0], g[1], 1);
    out[0] = -g[0] / l;
    out[1] = 1 / l;
    out[2] = -g[1] / l;
    return out;
  }

  /** Distance along a unit ray to the ground, or Infinity. Marches, then bisects: good to a millimetre. */
  raycast(ox, oy, oz, dx, dy, dz, maxDist) {
    const here = {};
    if (this.base.raycast && this.frame.at(ox, oz, here).s > maxDist + 260) return this.base.raycast(ox, oy, oz, dx, dy, dz, maxDist);
    const clearance = (t) => {
      const h = this.heightAt(ox + dx * t, oz + dz * t);
      return h === null ? null : oy + dy * t - h;
    };
    let t = 0;
    let gap = clearance(0);
    if (gap !== null && gap <= 0) return 0;
    while (t < maxDist) {
      const next = Math.min(maxDist, t + Math.max(0.2, Math.min(3, (gap ?? 1) * 0.5)));
      const g = clearance(next);
      if (g !== null && g <= 0 && gap !== null) {
        let [lo, hi] = [t, next];
        while (hi - lo > 1e-3) {
          const mid = (lo + hi) / 2;
          const m = clearance(mid);
          if (m !== null && m <= 0) hi = mid;
          else lo = mid;
        }
        return hi;
      }
      t = next;
      gap = g;
    }
    return Infinity;
  }
}
