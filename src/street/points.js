// Mapped points without an outline: a well, a bus stop, a small shrine, a water tank. Their place comes from the map, their form
// is MODELLED (point_models.js). Each stands where it is mapped or at the nearest free place, at most a few metres away; if
// there is none it is left out, and only its name remains as a label. Whatever a house or a landmark stands for is not repeated.
//
// The labels are what the key I finds (src/app/what_is.js): `form: 'modelled'` where something stands for the point.

import { closestOnLine } from '../shared/polygon.js';
import { Rng } from '../shared/rng.js';
import { SCENES } from './clutter.js';
import { POINT_MODELS } from './point_models.js';
import { labelAll, putUp } from './scenes.js';
import { KINDS } from './stalls.js';

const NEAR = 8; // m from the mapped place
const FIRM = new Set(['earth', 'grass', 'sidewalk', 'plaza', 'beach']);
const SLOPE = 0.22; // m between the corners of its ground
/** Temples that are only a point on the map and small enough for a wayside shrine; of others the name is shown, not a stand-in. */
const WAYSIDE = new Set(['node/13565037627', 'node/6161259695']);

/** What to put up for a point: name of a model, or a function that makes a scene; `more`: how many beside the first. */
function formOf({ id, tags: t = {} }) {
  if (t.highway === 'bus_stop') return { model: 'shelter', text: 'Bus stop' };
  if (t.amenity === 'bus_station') return { model: 'shelter', text: 'Bus station', more: 2 };
  if (t.amenity === 'toilets') return { model: 'toilets', text: 'Public toilets' };
  if (t.amenity === 'atm') return { model: 'kiosk', text: 'Cash machine' };
  if (t.amenity === 'fuel') return { model: 'fuel', text: 'Filling station' };
  if (t.amenity === 'parking') return { model: 'parking', text: 'Parking' };
  if (t.amenity === 'fountain') return { model: 'fountain', text: 'Fountain' };
  if (t.tourism === 'artwork') return { model: 'stone', text: 'Artwork' };
  if (t.man_made === 'water_well') return { model: 'well', text: 'Well' };
  if (t.man_made === 'water_tower' || t.man_made === 'storage_tank') return { model: 'tank', text: 'Water tank' };
  if (WAYSIDE.has(id)) return { model: 'shrine', text: 'Shrine' };
  if (t.amenity === 'drinking_water') return { scene: () => SCENES.tap(), text: 'Drinking water', more: 1 };
  if (t.amenity === 'restaurant') return { scene: (rng) => ({ ...KINDS.tea('', rng), name: undefined }), text: 'Food stall' };
  return null;
}

/** Places around a point, nearest first. */
const AROUND = [];
for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) AROUND.push([i, j, Math.hypot(i, j)]);
AROUND.sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]);

/** Direction from a place to the nearest street, as a yaw. */
function towardsStreet(roads, x, z) {
  let best = { dist: 90, x, z: z + 1 };
  for (const s of roads.segments) {
    if (!s.motor || !s.inside) continue;
    const [a, b] = [s.line[0], s.line.at(-1)];
    if (Math.min(Math.hypot(a[0] - x, a[1] - z), Math.hypot(b[0] - x, b[1] - z)) > 400) continue;
    const c = closestOnLine(x, z, s.line);
    if (c.dist < best.dist) best = c;
  }
  return Math.atan2(best.x - x, best.z - z);
}

/** A model as a scene: it is drawn into its tile. */
const alone = (name) => ({ ground: POINT_MODELS[name].ground, items: [], single: [[name, 0, 0, 0]], solids: POINT_MODELS[name].solids });

/** @param {import('./scenes.js').Placed & {single: any[]}} out single: models that are drawn into the tile */
export function putPoints(out, plot, roads) {
  for (const p of plot.tile.points ?? []) {
    if (p.building || p.landmark) continue;
    const form = formOf(p);
    const name = p.name?.en;
    let there = null;
    if (form) {
      const yaw = towardsStreet(roads, p.x, p.z);
      const rng = new Rng('point', p.id);
      const put = (far, src) => {
        const [scene, rules] = form.model ? [alone(form.model), { zone: true, on: FIRM, slope: SLOPE }] : [form.scene(rng), { zone: true }];
        for (const [i, j, d] of AROUND) {
          const at = d <= far ? putUp(out, plot, scene, { x: p.x + i, z: p.z + j, yaw }, rules, src) : null;
          if (at && src === 'osm') {
            const [off, text] = [Math.hypot(at.x - p.x, at.z - p.z), [name, form.text].filter(Boolean).join(': ')];
            labelAll(out, { text: { en: off > 1.5 ? `${text}, mapped ${Math.round(off)} m away` : text }, kind: 'point', src, form: 'modelled' }, scene, at);
          }
          if (at || d > far) return at;
        }
        return null;
      };
      there = put(NEAR, 'osm');
      // Only the first of them is on the map.
      for (let k = 0; there && k < (form.more ?? 0); k++) put(NEAR + 10, 'modelled');
    }
    if (!there && name) out.labels.push({ text: { en: name }, x: p.x, y: out.level(p.x, p.z) + 1.6, z: p.z, kind: 'point', src: 'osm' });
  }
}
