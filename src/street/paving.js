// Pieces of open ground that have been paved, with lines painted on them, oil below parked vehicles and sand blown over their
// edges. They lie a finger's breadth of nothing (LIFT) above the earth, on the same facets as src/ground, and are no solids.

import { THINGS, strip, thing } from '../ground/cards.js';
import { wearTone } from '../ground/partition.js';
import { Relief } from '../ground/relief.js';
import { Sheets, planar } from '../ground/sheets.js';
import { Rng } from '../shared/rng.js';
import { clipRingToRect, withWinding } from '../shared/polygon.js';

const LIFT = 0.012; // m above the earth
const PAINT = 0.004; // m above the paving
const WORN = { r: 0.98, g: 0.8, b: 0.3, field: wearTone }; // yellow

/**
 * @typedef {object} Paved
 * @property {string} id @property {Array<[number, number]>} ring convex, in the world
 * @property {string} material @property {number} tone 0..1 @property {number} angle of its joints
 * @property {Array<Array<[number, number]>>} [lines] four-cornered, painted
 * @property {Array<[number, number]>} [oil] places
 */

const loopOf = (ring) => withWinding(ring).flatMap(([x, z]) => [x, z, 0]);

/** @param {{mb: any, lod: 0 | 1, site: import('./site.js').Site}} out @param {Paved[]} pieces */
export function drawPaving({ mb, lod, site }, pieces, terrain) {
  const rect = { minX: site.x0, minZ: site.z0, maxX: site.x1, maxZ: site.z1 };
  const mine = pieces.map((p) => ({ ...p, ring: clipRingToRect(p.ring, rect) })).filter((p) => p.ring.length > 2);
  if (!mine.length) return;
  const sheets = new Sheets(new Relief(terrain, rect, lod));
  const holds = ([x, z]) => site.holds(x, z);
  for (const { id, ring, material, tone, angle, lines = [], oil = [] } of mine) {
    sheets.region(material, [loopOf(ring)], LIFT, planar(angle), { r: tone, g: tone * 0.99, b: tone * 0.96, field: wearTone });
    for (const line of lines) if (line.every(holds)) sheets.region('road_paint', [loopOf(line)], LIFT + PAINT, planar(angle), WORN);
    if (lod > 0) continue;
    const rng = new Rng('paving', id);
    for (const [x, z] of oil) if (holds([x, z])) thing(sheets, LIFT, x, z, rng.pick(THINGS.oil), rng.range(0, 6), rng.range(1.2, 2.6), rng.range(0.7, 0.9));
    sandAlong(sheets, withWinding(ring), rect, rng);
  }
  mb.append(sheets.build());
}

/** Sand on the edges of a paved piece, where it does not end at the border of the tile. */
function sandAlong(sheets, ring, rect, rng) {
  const atBorder = ([x, z]) => Math.min(x - rect.minX, rect.maxX - x, z - rect.minZ, rect.maxZ - z) < 0.05;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    if (atBorder(a) && atBorder(b)) return;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // Inwards: positive rings run with their inside on this hand.
    const [nx, nz] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    const n = Math.max(1, Math.round(l / 1.1));
    strip(sheets, LIFT, 'sand', Array.from({ length: n + 1 }, (_, k) => ({
      x: a[0] + ((b[0] - a[0]) * k) / n, z: a[1] + ((b[1] - a[1]) * k) / n, dx: nx, dz: nz, reach: rng.range(0.15, k % 3 ? 0.45 : 0.9), u: (l * k) / n, ao: 1,
    })));
  });
}
