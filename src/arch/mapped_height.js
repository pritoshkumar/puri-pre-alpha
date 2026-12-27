// Exact buildings with a mapped height and floor count. Where the storeys as modelled (ground floor and upper floors
// untouched) leave room for a parapet under the mapped height, only the drawn parapet is lowered to meet it. Where they do
// not, nothing changes: no storey is squeezed. OSM values, not surveyed ones; the lowered parapet is our interpretation.
// way/1364539647 is left out on purpose: its rail parapet cannot be lowered this way without wires floating above it.

const SITES = new Map([
  ['way/1364539653', { height: 6, levels: 2 }],
  ['way/1364539646', { height: 8, levels: 3 }],
  ['way/1364539662', { height: 8, levels: 3 }],
]);

/** Lowest parapet the program draws anywhere (a slab edge), metres. */
const LEAST = 0.12;

/** @returns {number | null} drawn parapet height that puts its top at the mapped height, or null to leave the house as it is */
export function mappedCap(building, { roof, plinth, first, upper, levels, parapet }) {
  const site = SITES.get(building.id);
  if (!site || building.src !== 'osm' || roof !== 'terrace') return null;
  if (building.height !== site.height || building.levels !== site.levels || levels !== site.levels) return null;
  if (building.tags?.height !== String(site.height) || building.tags?.['building:levels'] !== String(site.levels)) return null;
  const cap = site.height - plinth - first - (levels - 1) * upper;
  return cap >= LEAST && cap < parapet ? cap : null;
}

/** The one listed site whose parapet is in fact lowered; the others above do not fit. */
const FITTED = 'way/1364539653';

/** @returns {number | null} for that exact record, the height tag that its drawn parapet is fitted to; for any other, null */
export function fittedHeightTag(building) {
  const site = SITES.get(FITTED);
  if (building?.id !== FITTED || building.src !== 'osm') return null;
  if (building.height !== site.height || building.levels !== site.levels) return null;
  if (building.tags?.height !== String(site.height) || building.tags?.['building:levels'] !== String(site.levels)) return null;
  return site.height;
}
