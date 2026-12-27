// Where vehicles may not go in Puri: what is known, how well it is known, and which ground it applies to.
//
// These rules carry NO coordinates. The integration owner binds each one to rings from reconciled map data. As long as a
// standing rule is unbound, the access policy is not ready and every vehicle mode refuses to start: a missing
// restriction must never turn into an open road.

/**
 * @typedef {object} RestrictionRule
 * @property {string} id
 * @property {string} anchor     the ground the owner has to supply rings for
 * @property {'standing' | 'event'} when  standing rules always apply; event rules only when switched on
 * @property {'all' | import('./modes.js').TravelClass[]} blocks  vehicle classes kept out; people on foot are never blocked here
 * @property {boolean} [walkOnly] nobody standing here may get into or onto a vehicle either, not even one outside
 * @property {boolean} [mayRun] people on foot may run there although it is walkOnly; changes nothing for vehicles
 * @property {'documented' | 'conservative-default' | 'project-rule'} basis
 *   conservative-default: we keep vehicles out although no source shows that the rule holds on ordinary days
 *   project-rule: laid down for this simulation by its user, no statement about the real place
 * @property {string[]} evidence
 * @property {string} notice     what the player is told at the boundary
 */

/** @type {RestrictionRule[]} */
export const PURI_RESTRICTIONS = Object.freeze([
  {
    id: 'temple-precinct',
    anchor: 'Inside the outer wall of the Jagannath temple exactly as mapped, OSM way/90630369',
    when: 'standing',
    blocks: 'all',
    walkOnly: true,
    // Until 25 December 2026 one could only walk here. The user of this project then allowed running, and nothing else.
    mayRun: true,
    basis: 'project-rule',
    evidence: [],
    notice: 'On foot only inside the temple walls: no vehicles',
  },
  {
    id: 'parikrama-walks',
    anchor: 'Parikrama corridor from the temple wall outward up to and including the public convenience zone (north, west, south)',
    when: 'standing',
    blocks: 'all',
    basis: 'documented',
    evidence: ['PAR-ZONES', 'PAR-SIDES'],
    notice: 'Parikrama walks are for people on foot',
  },
  {
    id: 'parikrama-service-lanes',
    anchor: 'Parikrama service lane and shuttle/emergency lane (4.5 m each)',
    when: 'standing',
    blocks: 'all',
    basis: 'documented',
    evidence: ['PAR-ZONES', 'PAR-SHUTTLE'],
    notice: 'Lane reserved for service, shuttle and emergency vehicles',
  },
  {
    id: 'grand-road-temple-end',
    anchor: 'Grand Road between Market Square (Marichikote) and the Lion Gate, with the Lion Gate forecourt',
    when: 'standing',
    blocks: 'all',
    basis: 'conservative-default',
    evidence: ['NOVEH-NEWYEAR', 'NOVEH-SJTA', 'NOVEH-POLICE-LIST'],
    notice: 'No vehicles between Market Square and the Lion Gate',
  },
  {
    id: 'grand-road-festival',
    anchor: 'Whole of the Grand Road and the connecting streets named in the police advisory of the year',
    when: 'event',
    blocks: 'all',
    basis: 'documented',
    evidence: ['NOVEH-RATH-2026', 'NOVEH-RATH-2025'],
    notice: 'Grand Road is closed to vehicles for the festival',
  },
]);

/** Ids of the walk-only zones in which one may run, for Zones. */
export const MAY_RUN = Object.freeze(PURI_RESTRICTIONS.filter((rule) => rule.mayRun === true).map((rule) => rule.id));

/**
 * @param {RestrictionRule[]} rules
 * @param {Record<string, {polygons: Array<Array<Array<[number, number]>>>, src: string} | undefined>} bindings by rule id;
 *   polygons as [outer, ...holes]
 * @param {{events?: string[]}} [options] event rules to switch on
 * @returns {{zones: Zone[], missing: string[]}} missing: rules that should apply but have no ground
 */
export function bindRestrictions(rules, bindings, { events = [] } = {}) {
  const zones = [];
  const missing = [];
  for (const rule of rules) {
    if (rule.when === 'event' && !events.includes(rule.id)) continue;
    const bound = bindings[rule.id];
    const usable = bound?.polygons?.length > 0 && bound.polygons.every((rings) => rings.length > 0 && rings.every((r) => r.length >= 3)) && typeof bound.src === 'string';
    if (usable) zones.push({ id: rule.id, blocks: rule.blocks, walkOnly: rule.walkOnly === true, notice: rule.notice, basis: rule.basis, polygons: bound.polygons, src: bound.src });
    else missing.push(rule.id);
  }
  for (const id of events) if (!rules.some((r) => r.id === id && r.when === 'event')) missing.push(id);
  return { zones, missing };
}

/** @typedef {{id: string, blocks: 'all' | string[], walkOnly?: boolean, notice: string, basis: string, polygons: any[], src: string}} Zone */
