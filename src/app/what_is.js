// "What is this?": says of the thing in the middle of the picture what is on a map, what is published, what was worked out and
// what was made up. The classes are those of docs/ARCHITECTURE.md, section 2.
//
// Every solid carries a tag that says what kind of thing it is. A sentence here has to be true of every thing of its kind;
// where one rests on more than the others, the record behind it says so: the house, the street, the statements of a landmark.

import { WORLD } from '../shared/world_config.js';
import { SHOP_WORDS, STRINGS } from '../signage/catalogue.js';
import { REACH } from '../stream/planner.js';
import { mapTags } from './map_tags.js';

/** @typedef {[string, string]} Line class in words, and what belongs to it */
/** @typedef {{title: string, lines: Line[]}} Answer */

export const MAP = 'On the map';
export const TRACED = 'Traced by a machine from satellite images';
export const PUBLISHED = 'Published';
export const WORKED = 'Worked out';
export const MADE = 'Made up';

/** Classes of the statements that landmarks make about their parts, in the order in which they are shown. */
const CLASSES = Object.freeze({ osm: MAP, overture: TRACED, official: PUBLISHED, published: PUBLISHED, derived: WORKED, modelled: MADE });
const DATASETS = Object.freeze({ google_open_buildings: 'Google Open Buildings', microsoft: 'Microsoft' });

const USES = Object.freeze({
  hotel: 'Hotel', hospital: 'Hospital', commercial: 'Business', religious: 'Temple or monastery', industrial: 'Workshop or store',
  civic: 'Office', transport: 'Building of the railway', residential: 'House',
});
/** Tags that hang things on a house, by their first part. */
const PARTS = Object.freeze({
  steps: 'Steps of a house', verandah: 'Verandah of a house', awning: 'Awning of a shop', goods: 'Goods in front of a shop',
  bench: 'Bench in front of a house', building: 'House', seller: 'Place of the seller in a shop',
});
/** Where the name in the tag is not what one would say. */
const THINGS = Object.freeze({
  stall_post: 'Stall', shut_cabin: 'Shut kiosk', cabin: 'Kiosk', bench_back: 'Bench', household: 'Household things', packed: 'Goods packed up',
  repair: 'Repair stand for bicycles', cart: 'Handcart', parked_cart: 'Handcart', chair_stack: 'Stack of chairs', shed_post: 'Shed',
  feeder_pillar: 'Switch box for electricity', power_pole: 'Power pole', bins: 'Rubbish bins', nuts: 'Coconuts', chain_post: 'Post with a chain',
  barricades: 'Barricades', barricade_plaza: 'Barricades', rail: 'Railway track', buffer_stop: 'Buffer stop', bamboo_barricade: 'Barricade of bamboo', tarp_pole: 'Pole of a tarpaulin', umbrella: 'Sunshade', mat: 'Goods on the ground',
  display: 'Display board', tank_leg: 'Water tank', hoarding: 'Hoarding', drums: 'Drums', sacks: 'Sacks', pots: 'Pots', sand: 'Heap of sand', tap: 'Water tap', luggage: 'Luggage', wares: 'Wares',
  leaf: 'Gate', stub: 'Wall', grille: 'Fence', sheet: 'Fence of metal sheets', wire: 'Wire fence', tulsi: 'Altar with a tulsi plant',
  cycle: 'Bicycle', column: 'Column of an unfinished house', washing: 'Washing line', tank: 'Water tank', heap: 'Heap', kerb: 'Kerb', shed: 'Shed',
});
const ROADS = Object.freeze({
  trunk: 'Main road', primary: 'Main road', secondary: 'Main street', tertiary: 'Street', unclassified: 'Street', residential: 'Lane',
  living_street: 'Lane', service: 'Side lane', pedestrian: 'Street for walking', footway: 'Footpath',
});
const WIDTHS = Object.freeze({
  'osm:width': [MAP, 'width'], 'osm:lanes': [WORKED, 'width, from the number of lanes on the map'], 'derived:lanes': [WORKED, 'width, from the number of lanes on the map'],
  'derived:clearance': [WORKED, 'width, from the room between the houses'], 'derived:continuation': [WORKED, 'width, from the street it continues'],
  'modelled:class': [MADE, 'width: the usual one for a street of this class'],
});

const words = (name) => {
  const text = name.replace(/[-_]/g, ' ');
  return text[0].toUpperCase() + text.slice(1);
};
const list = (items) => items.filter(Boolean).join(', ');

const VAGUE = new Set(['unknown', 'none', 'no', 'yes']);
const plain = (v) => (typeof v === 'string' && /^[a-z][a-z_]*$/.test(v) && !VAGUE.has(v) ? v : null);

/**
 * The religion that the map gives for a place of worship, or null when it gives none or none that is clear. The building's own
 * tag wins, whatever it says; else that of the mapped point which gave the use. Never from a name or from how it is drawn.
 * @param {any} b record of a house @returns {{value: string, own: boolean} | null}
 */
export function religionOf(b) {
  if (b?.use !== 'religious') return null;
  const own = b.tags?.religion;
  const value = plain(own !== undefined ? own : b.useReligion?.src && b.useReligion.src === b.useSrc ? b.useReligion.value : null);
  return value && { value, own: own !== undefined };
}

/** @param {any} b record of a house, null when it was not found @param {string} kind first part of the tag @returns {Answer} */
function house(kind, b) {
  const lines = [];
  const mapped = b?.src === 'osm';
  const tags = mapTags(b);
  if (mapped) lines.push([MAP, `${list(['outline', b.name && 'name', b.use && 'use', ...(tags?.values ?? [])])}${tags ? '; these values are map tags, not a survey' : ''}`]);
  else if (b) lines.push([TRACED, `outline (${DATASETS[b.src.split(':')[1]] ?? b.src}). Nobody has compared it with the place`]);
  if (b && !mapped && b.use) lines.push([MAP, 'a point inside the outline that gives the use']);
  const religion = religionOf(b);
  const other = religion !== null && religion.value !== 'hindu';
  if (other) lines.push([MAP, `religion "${religion.value}", ${religion.own ? 'a tag of the building' : 'a tag of the point inside the outline, not of the building'}`]);
  for (const text of [tags?.conflict, tags?.drawn]) if (text) lines.push([WORKED, text]);
  const own = kind === 'building' ? '' : 'this part of the house; ';
  lines.push([MADE, `${own}${list([!b?.levels && !b?.height && 'height', 'front', tags?.colours ? 'colour shades as drawn' : 'colours', tags?.roofColour ? 'roof (a tagged roof colour may not show)' : 'roof', 'shops and their boards', 'how a long outline is divided into houses'])}`]);
  if (other) lines.push([MADE, 'its form: a generic model that may be wrong for this place of worship']);
  const title = kind === 'building' ? (b?.name?.en ?? (other ? 'Place of worship' : USES[b?.use]) ?? PARTS.building) : PARTS[kind];
  return { title, lines: joined(lines) };
}

/** @param {any} seg record of a street @returns {Answer} */
function street(seg, kind) {
  const [cls, what] = WIDTHS[seg.widthSrc] ?? [MADE, 'width'];
  const lines = [[MAP, list(['course and class of the street', seg.name && 'its name'])], [cls, what], [seg.surfaceSrc === 'osm' ? MAP : MADE, 'surface']];
  if (kind === 'sidewalk') lines.push([MADE, 'the footway beside it']);
  return { title: seg.name?.en ?? seg.name?.or ?? ROADS[seg.cls] ?? 'Street', lines: joined(lines) };
}

/** Lines of the same class in one, in the order of CLASSES. */
function joined(lines) {
  return [...new Set(Object.values(CLASSES))].flatMap((cls) => {
    const all = lines.filter(([c]) => c === cls).map(([, text]) => text);
    return all.length ? [/** @type {Line} */ ([cls, all.join('; ')])] : [];
  });
}

const GROUND = Object.freeze({
  earth: { title: 'Open ground', lines: [[MADE, 'what covers it: no map says what lies between the houses']] },
  grass: { title: 'Grass', lines: [[WORKED, 'outline'], [MADE, 'the grass itself']] },
  roadway: { title: 'Street', lines: [[MAP, 'course of the street'], [MADE, 'surface']] },
  sidewalk: { title: 'Footway', lines: [[MADE, 'place, width and surface']] },
  plaza: { title: 'Square', lines: [[WORKED, 'outline'], [MADE, 'paving']] },
  beach: { title: 'Beach', lines: [[MAP, 'beach and coastline'], [WORKED, 'where the water stands, from the tide at the next harbour with figures'], [MADE, 'slope and sand']] },
  water: { title: 'Water', lines: [[MAP, 'shore'], [MADE, 'level and waves']] },
  rail: { title: 'Railway', lines: [[MAP, 'course of the tracks'], [MADE, 'rails and ballast']] },
  platform: { title: 'Railway platform', lines: [[MAP, 'outline'], [MADE, 'height, surface, ramps and steps']] },
});

/** @param {any} mark record of a landmark @param {Array<{part: string, src: string}>} basis what its parts rest on @returns {Answer} */
function landmark(mark, basis, name) {
  const lines = joined(basis.map(({ part, src }) => [CLASSES[src.split(':')[0]] ?? MADE, part]));
  return { title: name ?? mark?.name?.en ?? 'Landmark', lines: lines.length ? lines : [[MADE, 'this part']] };
}

/**
 * @param {{tag: string, kind: string} | null} hit what the ray from the eye met, see CollisionWorld.raycast()
 * @param {object} [known] what is known about it
 * @param {any} [known.building] its record in the data of the tile
 * @param {any} [known.segment] the street under it
 * @param {any} [known.landmark] record @param {any[]} [known.basis] @param {string} [known.name] as the map of the page calls it
 * @param {{text: {en?: string}, kind: string, src?: string, form?: string, tags?: string[]} | null} [known.label] written nearest to the point
 * @param {string} [known.animal] name of its figure
 * @returns {Answer}
 */
export function whatIs(hit, { building = null, segment = null, landmark: mark = null, basis = [], name, label = null, animal } = {}) {
  if (!hit) return { title: 'Nothing near enough', lines: [] };
  const [kind, part = ''] = hit.tag.split(':');
  if (kind in PARTS) return house(kind, building);
  if (kind === 'landmark') return landmark(mark, basis, name);
  if (hit.kind !== 'solid' || kind === 'surface') return segment ? street(segment, hit.kind) : (GROUND[hit.kind === 'solid' ? part : hit.kind] ?? GROUND.earth);
  if (kind === 'limit') {
    return part === 'vehicles' ? { title: 'End of the way for vehicles', lines: [[WORKED, 'that vehicles are kept out here, from reports'], [MADE, 'that this holds on an ordinary day; the barrier itself']] }
      : { title: 'End of the model', lines: [[MADE, 'this barrier. The town goes on behind it']] };
  }
  if (kind === 'person') return { title: 'Somebody on the way', lines: [[MADE, 'this person: nobody here is a real one']] };
  if (kind === 'animal') return { title: animal ? words(animal) : 'Animal', lines: [[MADE, 'this animal and where it is']] };
  if (kind === 'vehicle') return { title: 'Vehicle', lines: [[MADE, 'this vehicle and whoever drives it; the kinds are those that are usual in Puri']] };
  if (kind === 'missing') return { title: 'Not built yet', lines: [] };
  if (part === 'train') return { title: 'Train', lines: [[WORKED, 'that coaches stand here, from their outlines on satellite pictures'], [MADE, 'that they stand here today, their kind, order and colours']] };
  // Everything else was put there by this project, some of it at a point on the map: such labels have a `form`, others are only names.
  const thing = part || kind;
  const mapped = label?.src === 'osm' && label.form ? label.text.en : null;
  const title = THINGS[thing] ?? words(thing);
  return {
    title: label?.kind === 'stall' && label.text.en ? label.text.en : title,
    lines: mapped ? [[MAP, `a point here: ${mapped}`], [MADE, 'shape and colour']] : [[MADE, 'that it stands here, its shape and its colour']],
  };
}

const READABLE = 60; // metres
const BEHIND = 0.15; // m that a board may lie behind the face of the solid house
/** On whose page the Odia was read. Address lines join two entries with a comma. */
const READ_ON = new Map([...Object.values(SHOP_WORDS).flat(), ...Object.values(STRINGS)].map(({ or, orSrc }) => [or, new URL(orSrc).host]));

/** The board of a shop that a ray meets first. Boards are no solids. @param {Iterable<any[]>} lists of labels */
export function boardAt(lists, eye, dir, far = READABLE) {
  let best = null;
  for (const labels of lists) {
    for (const l of labels) {
      if (l.kind !== 'sign' || !l.trade) continue;
      const n = [Math.sin(l.yaw), Math.cos(l.yaw)]; // out of the wall
      const facing = dir[0] * n[0] + dir[2] * n[1];
      if (facing > -0.05) continue;
      const dist = ((l.x - eye[0]) * n[0] + (l.z - eye[2]) * n[1]) / facing;
      if (dist < 0 || dist > (best?.dist ?? far)) continue;
      const along = (eye[0] + dir[0] * dist - l.x) * n[1] - (eye[2] + dir[2] * dist - l.z) * n[0];
      if (Math.abs(along) <= l.w / 2 && Math.abs(eye[1] + dir[1] * dist - l.y) <= l.h / 2) best = { dist, label: l };
    }
  }
  return best;
}

/** What a board says, for those who cannot read it. @param {{text: {en: string, or?: string}}} label @returns {Answer} */
export function whatSays({ text: { en, or } }) {
  const lines = [];
  if (or) lines.push([PUBLISHED, `${or}, written like this on ${[...new Set(or.split(', ').map((word) => READ_ON.get(word)))].join(' and ')}. No fluent reader has checked it`]);
  lines.push([MADE, 'that this shop is here, its board and what the board says']);
  return { title: `Board: ${en}`, lines };
}

/** Looks along a ray and collects what is known about the first thing on it. @returns {Promise<Answer>} */
export async function lookAt({ sim, world, stream, places }, eye, dir) {
  const { collision, mobility, herd } = sim;
  const own = mobility.vehicle ? `vehicle:${mobility.vehicle.id}` : null;
  const near = collision.raycast(eye, dir, REACH.solid, { ignore: (tag) => tag === own });
  const board = boardAt(stream.labels.values(), eye, dir, Math.min(READABLE, (near?.dist ?? Infinity) + BEHIND));
  if (board) return whatSays(board.label);
  const hit = near ?? farLandmark(stream.scene?.pieces.values() ?? [], eye, dir);
  if (!hit) return whatIs(null);
  const [kind, id] = hit.tag.split(':');
  if (kind in PARTS) return whatIs(hit, { building: await findBuilding(world, hit.tag, hit.x, hit.z) });
  if (kind === 'landmark') {
    const mark = (await world.landmarks()).find((l) => l.id === id);
    return whatIs(hit, { landmark: mark, basis: stream.basis.get(id), name: places.find((p) => p.id === id)?.name });
  }
  const seg = hit.kind === 'solid' ? null : collision.surfaceAt(hit.x, hit.z)?.seg;
  return whatIs(hit, {
    segment: mobility.policy.segments.get(seg), label: nearestLabel(stream.labels.values(), hit),
    animal: herd?.beasts.find((b) => b.tag === hit.tag)?.kind,
  });
}

const OVER_ROOFS = 12; // metres above the street: what is seen up there from far away is not a house in between

/** A landmark beyond the solids, by the box around its picture. @param {Iterable<{id: string, origin: number[], bounds: number[]}>} pieces */
function farLandmark(pieces, eye, dir) {
  let best = null;
  for (const { id, origin, bounds } of pieces) {
    if (id[0] !== '@' || !bounds) continue;
    let [from, to] = [0, Infinity];
    for (let k = 0; k < 3; k++) {
      const [a, b] = [bounds[k], bounds[k + 3]].map((v) => (origin[k] + v - eye[k]) / (dir[k] || 1e-9));
      from = Math.max(from, Math.min(a, b));
      to = Math.min(to, Math.max(a, b));
    }
    if (from <= to && from < (best?.dist ?? Infinity) && eye[1] + dir[1] * from > OVER_ROOFS) best = { dist: from, tag: `landmark:${id.slice(1).split('/')[0]}`, kind: 'solid' };
  }
  return best;
}

/** The record of a house: from the tile in which it was met, or from one beside it. */
export async function findBuilding(world, tag, x, z) {
  const id = tag.slice(tag.indexOf(':') + 1).replace(/#[a-z].*$/, '');
  const [ix, iz] = [x, z].map((v) => Math.floor(v / WORLD.tileSize));
  const around = [0, -1, 1].flatMap((dx) => [0, -1, 1].map((dz) => `${ix + dx}_${iz + dz}`));
  for (const key of around) {
    if (!world.entries.has(key)) continue;
    const found = (await world.tile(key)).buildings.find((b) => b.id === id);
    if (found) return found;
  }
  return null;
}

/** The label written nearest to a point, within reach, that speaks of what was met there. @param {Iterable<any[]>} lists */
export function nearestLabel(lists, { x, y, z, tag }, reach = 1.5) {
  let best = null;
  for (const labels of lists) {
    for (const l of labels) {
      if (l.tags && !l.tags.includes(tag)) continue;
      const d = Math.hypot(l.x - x, l.z - z);
      if (d < (best?.d ?? reach) && Math.abs(l.y - y) < 3) best = { d, label: l };
    }
  }
  return best?.label ?? null;
}
