// Small ramps from the road up to a sidewalk: where the sidewalk ends at a crossing, and in front of some entrances.
// They lie on the road in front of the kerb, as one sees them everywhere in India, because the walkable height of the
// sidewalk itself is fixed by the partition. MODELLED. The collider is the visible wedge itself.

import { ramp } from '../shared/colliders.js';
import { hash, TAG } from './partition.js';

const AT_CROSSING = 1.2; // m run for 0.15 m of height, 1:8; IRC:103 asks for 1:10 (docs/references/ground.md)
const AT_ENTRANCE = 0.8;
const SPACING = 21; // m between places where an entrance ramp may be

/**
 * @param {import('./partition.js').Ground[]} grounds
 * @param {Map<object, import('./edges.js').Outline[]>} outlines
 * @returns {Array<{x: number, z: number, ux: number, uz: number, half: number, run: number, rise: number, base: number}>}
 *   (x, z) middle of the upper edge, (ux, uz) along the kerb with the road on its left hand
 */
export function findRamps(grounds, outlines) {
  const found = [];
  for (const g of grounds) {
    if (g.kind !== 'sidewalk') continue;
    for (const o of outlines.get(g)) {
      let along = 0;
      for (let i = 0; i < o.count; i++) {
        const them = o.beyond[i];
        const isRoad = o.tag(i) === TAG.DOWN && them.kind === 'roadway';
        if (!isRoad) {
          along = 0;
          continue;
        }
        const len = o.len[i];
        const before = (i + o.count - 1) % o.count;
        const after = (i + 1) % o.count;
        const turns = (a, b) => o.ux[a] * o.ux[b] + o.uz[a] * o.uz[b] < 0.6;
        const add = (at, half, run) => found.push({ x: o.x(i) + o.ux[i] * at, z: o.z(i) + o.uz[i] * at, ux: o.ux[i], uz: o.uz[i], half, run, rise: g.lift - them.lift, base: them.lift });
        if (len >= 1 && len <= 4 && turns(before, i) && turns(i, after) && o.tag(before) !== TAG.BORDER && o.tag(after) !== TAG.BORDER) {
          add(len / 2, Math.min(1.1, len / 2 - 0.08), AT_CROSSING); // the end of a sidewalk
        } else {
          for (let k = Math.ceil((along + 2) / SPACING); k * SPACING < along + len - 2; k++) {
            const [x, z] = [o.x(i) + o.ux[i] * (k * SPACING - along), o.z(i) + o.uz[i] * (k * SPACING - along)];
            const key = [Math.round(x * 10), Math.round(z * 10)];
            if (hash(...key, 101) < 0.55) add(k * SPACING - along, 0.65 + 0.6 * hash(...key, 102), AT_ENTRANCE);
          }
        }
        along += len;
      }
    }
  }
  return found;
}

/** @param {{heightAt(x: number, z: number): number | null}} terrain */
export function rampCollider(r, terrain) {
  const y = (terrain.heightAt(r.x, r.z) ?? 0) + r.base;
  const [nx, nz] = [r.uz, -r.ux]; // towards the road
  const at = (s, d) => [r.x + r.ux * s + nx * d, r.z + r.uz * s + nz * d];
  const ring = [at(-r.half, 0), at(-r.half, r.run), at(r.half, r.run), at(r.half, 0)];
  return ramp(ring, y - 0.1, at(0, r.run), y, at(0, 0), y + r.rise, 'ground:ramp');
}

export function buildRamp(sheets, r) {
  const { relief } = sheets;
  const y = relief.at(r.x, r.z) + r.base;
  const [nx, nz] = [r.uz, -r.ux];
  const at = (s, d, h) => [r.x + r.ux * s + nx * d, y + h, r.z + r.uz * s + nz * d];
  const [a, b] = [-r.half, r.half];
  const slope = Math.hypot(r.run, r.rise);
  const up = [(nx * r.rise) / slope, r.run / slope, (nz * r.rise) / slope];
  const k = 0.82 + 0.16 * hash(Math.round(r.x * 10), Math.round(r.z * 10), 103);
  const c = [k, k * 0.985, k * 0.95];
  // The foot goes a little into the road, so that the ramp never lies in its plane.
  const d = r.run * 1.04;
  const foot = -r.rise * 0.04;
  // Seen from the road, larger s is to the left.
  sheets.quad('concrete_road', at(b, d, foot), at(a, d, foot), at(a, 0, r.rise), at(b, 0, r.rise), up, [b + 1.8, d, a + 1.8, d, a + 1.8, 0, b + 1.8, 0], c, [1, 1, 1, 1]);
  sheets.triangle('concrete_road', at(b, 0, -0.02), at(b, d, foot), at(b, 0, r.rise), [r.ux, 0, r.uz], [0.5, 0, 0.5 + d, 0, 0.5, r.rise], c, [0.7, 0.85, 0.9]);
  sheets.triangle('concrete_road', at(a, d, foot), at(a, 0, -0.02), at(a, 0, r.rise), [-r.ux, 0, -r.uz], [0.5 + d, 0, 0.5, 0, 0.5, r.rise], c, [0.85, 0.7, 0.9]);
}
