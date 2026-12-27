// Heaps of sand, gravel and broken brick on open plots, as builders leave them. Low enough to walk over. MODELLED.
//
// The collision world knows the same heap: every visible facet is a ramp collider with the same three corners. Where heaps lie
// is decided before anything is drawn, from the partition and the lots alone, so it is the same at every level of detail.

import { ramp } from '../shared/colliders.js';
import { strip } from './cards.js';
import { drift, hash } from './partition.js';
import { clearance, regionBox } from './regions.js';
import { planar } from './sheets.js';

const CELL = 19; // m: at most one heap in each
const SIDES = 7;
const FOOT = 0.004; // m that the rim lies below the ground
const uv = planar();

/** Material, tint, height per metre of radius (well below what loose material holds and a person climbs), what lies around. */
const KINDS = [
  { material: 'sand_dry', tint: [0.93, 0.89, 0.82], steep: 0.4, foot: 'sand' },
  { material: 'rail_ballast', tint: [1, 0.98, 0.95], steep: 0.36, foot: 'gravel' },
  { material: 'rail_ballast', tint: [1, 0.72, 0.6], steep: 0.3, foot: 'gravel' }, // broken brick
  { material: 'earth', tint: [0.86, 0.82, 0.78], steep: 0.34, foot: 'sand' },
];

/**
 * @typedef {object} Heap
 * @property {number} x
 * @property {number} z
 * @property {number} r
 * @property {number} top   absolute height
 * @property {number} low   absolute height of the rim
 * @property {Array<[number, number]>} rim
 * @property {number} lift  of the ground it lies on
 * @property {object} kind  one of KINDS
 * @property {number} i     seeds for what lies around it
 * @property {number} j
 */

/**
 * @param {import('./partition.js').Ground[]} grounds open soil; a heap lies wholly on one piece of it or not at all
 * @param {import('./fronts.js').Fronts} fronts nobody leaves rubble on a paved front
 * @param {{heightAt(x: number, z: number): number | null}} terrain
 * @param {(x: number, z: number) => boolean} kept places that people keep free
 * @returns {Heap[]}
 */
export function findHeaps(grounds, fronts, terrain, kept) {
  const found = [];
  for (const { loops, lift } of grounds) {
    const box = { ...regionBox(loops) };
    for (let i = Math.floor(box.minX / CELL); i * CELL < box.maxX; i++) {
      for (let j = Math.floor(box.minZ / CELL); j * CELL < box.maxZ; j++) {
        const q = (salt) => hash(i, j, salt);
        if (q(220) > 0.22 * drift(i * CELL, j * CELL, 150, 221)) continue; // building goes on in some quarters more than in others
        const [x, z, r] = [(i + q(222)) * CELL, (j + q(223)) * CELL, 0.6 + 0.8 * q(224) ** 1.5];
        const wide = r * 1.15;
        if (kept(x, z) || clearance(loops, x, z) < wide + 0.3 || fronts.claims(x, z, wide)) continue;
        const rim = Array.from({ length: SIDES }, (_, k) => {
          const [a, e] = [((k + 0.3 * hash(i * 8 + k, j, 226)) / SIDES) * Math.PI * 2, r * (0.8 + 0.35 * hash(i * 8 + k, j, 227))];
          return [x + Math.cos(a) * e, z + Math.sin(a) * e];
        });
        const ground = [...rim, [x, z]].map(([px, pz]) => (terrain.heightAt(px, pz) ?? 0) + lift);
        const low = Math.min(...ground) - FOOT;
        if (Math.max(...ground) - low > 0.08) continue; // not on slopes
        const kind = KINDS[Math.floor(q(225) * KINDS.length)];
        found.push({ x, z, r, top: ground.at(-1) + r * kind.steep, low, rim, lift, kind, i: i * 8, j });
      }
    }
  }
  return found;
}

export function heapColliders({ x, z, top, low, rim }) {
  return rim.map((p, k) => {
    const s = rim[(k + 1) % SIDES];
    const [dx, dz] = [s[0] - p[0], s[1] - p[1]];
    const t = ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz);
    return ramp([[x, z], p, s], low - 0.1, [p[0] + dx * t, p[1] + dz * t], low, [x, z], top, 'ground:heap');
  });
}

export function drawHeap(sheets, { x, z, r, top, low, rim, lift, kind, i, j }, lod) {
  const { material, tint, steep, foot } = kind;
  const sheet = sheets.sheet(material);
  sheet.reserve(SIDES + 1, SIDES * 3);
  const base = sheet.count;
  const put = (px, pz, y, nx, nz, k) => sheet.vertex(px, y, pz, nx, 1, nz, uv[0] * px + uv[1] * pz, uv[3] * px + uv[4] * pz, tint[0] * k, tint[1] * k, tint[2] * k, 1);
  put(x, z, top, 0, 0, 1);
  for (const [px, pz] of rim) put(px, pz, low, ((px - x) / r) * steep, ((pz - z) / r) * steep, 0.88);
  for (let k = 0; k < SIDES; k++) sheet.triangle(base, base + 1 + ((k + 1) % SIDES), base + 1 + k);
  if (lod > 0) return;
  // What has rolled away from it.
  let u = 0;
  const points = [...rim, rim[0]].map(([px, pz], k, all) => {
    const l = Math.hypot(px - x, pz - z);
    if (k > 0) u += Math.hypot(px - all[k - 1][0], pz - all[k - 1][1]);
    return { x: px, z: pz, dx: (px - x) / l, dz: (pz - z) / l, reach: 0.12 + 0.24 * hash(i + (k % SIDES), j, 228), u: -u, ao: 1 };
  });
  strip(sheets, lift, foot, points.reverse());
}
