// QA-only visual support for the one guarded held aerial roofprint; not a current site survey.
// Never edit source surfaces or collision. The original cutout lacks a raw surface; render native soil at terrain height.
import { holdCoastalVolume } from '../arch/coastal_hold.js';
import { clipRingToRect } from '../shared/polygon.js';
import { hash32 } from '../shared/rng.js';
import { Relief } from './relief.js';
import { Sheets, planar } from './sheets.js';
import { soilTone } from './partition.js';

const EXPECTED = { '-5_7': [78, 2362793193], '-5_8': [42, 2301553022] };

export function heldGroundFill(tile, around, terrain, lod) {
  const expected = EXPECTED[tile.key];
  if (!expected || tile.surfaces.length !== expected[0] || hash32('coastal cutout', JSON.stringify(tile.surfaces)) !== expected[1]) return null;
  const roof = around.get('-5_8')?.buildings.find(holdCoastalVolume);
  if (!roof) return null;
  const [ix, iz] = tile.key.split('_').map(Number);
  const rect = { minX: ix * 200, minZ: iz * 200, maxX: (ix + 1) * 200, maxZ: (iz + 1) * 200 };
  const ring = clipRingToRect(roof.rings[0], rect);
  if (ring.length < 3 || !ring.every(([x,z]) => terrain.heightAt(x,z) === 0)) return null;
  const sheets = new Sheets(new Relief(terrain, rect, lod));
  // Same native yard earth material and world metre UV. No overlays outside this raw hole, no collider, no prop reseed.
  sheets.level('earth', [ring.flatMap(([x,z]) => [x,z,0])], 0, planar(), { r: 0.88, g: 0.88, b: 0.88, field: soilTone });
  return { parts: sheets.build(), colliders: [], instances: [], labels: [] };
}
