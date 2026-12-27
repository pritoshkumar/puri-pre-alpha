// What to call the place where somebody stands, without ever making up a name.
//
// A name is only shown where the map (OpenStreetMap, data/world/roads.json) gives it to the very street one is on: 253 of the 2844
// pieces have one, 24 of them in Odia as well. Every other street is called unnamed, and what is said besides is the nearest thing
// that does have a mapped name, with the distance to it. The same place always gives the same answer: no time, no chance, no web.

import { closestOnLine, pointInRing } from '../shared/polygon.js';

/** Metres beside the edge of a carriageway that still count as being on that street: its pavement and shops. */
export const BESIDE = 8;
/** A street farther away than this says nothing about the place, not even that it is unnamed. */
const NO_STREET = 30;
/** Farther than this nothing is called near. */
export const NEAR = 250;
/** Width of ways of which the data has none. */
const USUAL_WIDTH = 4;

/** What stands in for a name, by the kind of the edge in graph.json. */
const UNNAMED = Object.freeze({ street: 'Unnamed road', path: 'Unnamed path', steps: 'Unnamed steps', area: 'Open ground', access: 'Open ground' });
const NO_ROAD = 'Off the road';

/** A quarter has no edge one could be near to; the corridor is laid out by us, not mapped. */
const VAGUE = new Set(['quarter', 'corridor']);

/**
 * @typedef {object} Named something with a name on the map
 * @property {string} en          as mapped
 * @property {string | null} or   as mapped, null where the map has none
 * @property {string} source      the element of OpenStreetMap that carries the name
 * @property {'street' | 'landmark'} what
 * @property {string} kind        class of the street or kind of the landmark
 *
 * @typedef {object} PlaceLabel
 * @property {{en: string, or: string | null, named: boolean, source: string | null}} street named: false for a stand-in
 * @property {(Named & {metres: number}) | null} near only where the street itself has no name; null: nothing with a name within NEAR
 */

/** The element of the map a piece of street was cut from: way/123#4 -> way/123. */
const wayOf = (id) => id.split('#')[0];

/** Landmarks whose name and place are both on the map. @param {any[]} landmarks @returns {Array<Named & {id: string, x: number, z: number, rings: any[]}>} */
export function namedLandmarks(landmarks) {
  return landmarks.filter((l) => l.src === 'osm' && l.inside !== false && l.name?.en && !l.nameSrc && !VAGUE.has(l.kind) && l.osm?.length)
    .map((l) => ({ what: 'landmark', id: l.id, kind: l.kind, en: l.name.en, or: l.name.or ?? null, source: l.osm.join(', '), x: l.x, z: l.z, rings: l.rings ?? [] }));
}

/** Metres to the outline of a landmark, 0 inside it; to its point where the map has no outline. */
export function metresTo({ x: mx, z: mz, rings }, x, z) {
  if (!rings.length) return Math.hypot(x - mx, z - mz);
  let best = Infinity;
  for (const ring of rings) {
    const at = closestOnLine(x, z, ring, true);
    best = Math.min(best, Math.hypot(at.x - x, at.z - z));
  }
  // Holes follow their outline in the list: an odd number of rings around a point means that it lies inside.
  return rings.filter((ring) => pointInRing(x, z, ring)).length % 2 ? 0 : best;
}

export class StreetLabels {
  /**
   * @param {import('../core/nav.js').NavGraph} nav
   * @param {any[]} segments of roads.json: also those with a name on which one cannot walk, which the network lacks
   * @param {any[]} landmarks of landmarks.json
   */
  constructor(nav, segments, landmarks) {
    this.nav = nav;
    this.streets = segments.filter((s) => s.name?.en || s.name?.or).map((s) => {
      const [xs, zs] = [0, 1].map((k) => s.line.map((p) => p[k]));
      return { line: s.line, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], en: s.name.en ?? s.name.or, or: s.name.en ? (s.name.or ?? null) : null, kind: s.cls, source: wayOf(s.id) };
    });
    this.marks = namedLandmarks(landmarks);
    this.x = NaN;
    this.z = NaN;
    /** @type {PlaceLabel | null} */
    this.last = null;
  }

  /** @param {number} x @param {number} z @returns {PlaceLabel} */
  at(x, z) {
    if (x !== this.x || z !== this.z || this.last === null) {
      this.x = x;
      this.z = z;
      this.last = this.#look(x, z);
    }
    return this.last;
  }

  #look(x, z) {
    const { nav } = this;
    const snap = nav.nearest(x, z, { maxDist: NO_STREET });
    const edge = snap && nav.edges[snap.edge];
    const open = edge !== null && (edge.kind === 'area' || edge.kind === 'access');
    const on = edge !== null && (open || snap.dist <= (edge.seg?.width ?? USUAL_WIDTH) / 2 + BESIDE);
    if (on && edge.name) {
      const { en, or } = edge.name;
      return { street: { en: en ?? or, or: en ? or : null, named: true, source: wayOf(edge.seg.id) }, near: null };
    }
    return { street: { en: on ? (UNNAMED[edge.kind] ?? UNNAMED.street) : NO_ROAD, or: null, named: false, source: null }, near: this.#near(x, z) };
  }

  /** The nearest named street or landmark; of two at the same distance the street, of two landmarks the first of the list. */
  #near(x, z) {
    let best = null;
    for (const { line, box: [x0, z0, x1, z1], en, or, kind, source } of this.streets) {
      const far = best?.metres ?? NEAR;
      if (x < x0 - far || x > x1 + far || z < z0 - far || z > z1 + far) continue;
      const metres = closestOnLine(x, z, line).dist;
      if (metres <= NEAR && metres < (best?.metres ?? Infinity)) best = { what: 'street', kind, en, or, source, metres };
    }
    for (const mark of this.marks) {
      const metres = metresTo(mark, x, z);
      if (metres <= NEAR && metres < (best?.metres ?? Infinity)) best = { what: 'landmark', kind: mark.kind, en: mark.en, or: mark.or, source: mark.source, metres };
    }
    return best;
  }
}
