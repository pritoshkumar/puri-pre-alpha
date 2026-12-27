// Traces of weather on masonry, carried by vertex colours: dirt that has gathered on ledges and runs down from them, courses and
// blocks of a slightly different stone. Deterministic, and nothing here changes an outline.

import { hash32 } from '../shared/rng.js';

const lerp = (a, b, t) => a + (b - a) * t;

/** Even noise 0..1 for a pair of whole numbers. */
export function grain(seed, i, j = 0) {
  let h = seed ^ Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Colour multipliers (sRGB) of the dirt at its thickest. */
const DIRT = Object.freeze({
  lime: Object.freeze([0.42, 0.41, 0.38]), // black-grey algae on limewash
  stone: Object.freeze([0.36, 0.36, 0.38]), // black crust on khondalite
});
/** Lichen and iron stains on single stones of the dark walls: towards ochre. */
const OCHRE = Object.freeze([1, 0.91, 0.74]);

/**
 * @typedef {object} Wear how a skin() weathers
 * @property {number} seed
 * @property {number} column width in metres of the strips a face is cut into, so that dirt can run down unevenly
 * @property {number} streak strength of the runs, 0..1
 * @property {boolean} patchy dirt gathers in few places and leaves the rest nearly clean
 * @property {number} patch how far single strips of a course may differ in brightness
 * @property {number} ochre share of strips with an ochre stain
 * @property {readonly number[]} dirt
 */

/** @returns {Wear} */
const wear = (kind, key, { column, streak = 1, patch, ochre = 0, patchy = false }) => ({ seed: hash32('wear', key), column, streak, patch, ochre, patchy, dirt: DIRT[kind] });

/** Limewashed masonry. column: Infinity keeps every face in one piece. */
export const limeWear = (key, { column = 0.9, streak = 1, patchy = false } = {}) => wear('lime', key, { column, streak, patch: 0.07, patchy });
/** Bare weathered stone. */
export const stoneWear = (key, { column = 0.7, streak = 1, patch = 0.2, ochre = 0.1 } = {}) => wear('stone', key, { column, streak, patch, ochre });

/**
 * Multiplier for the colour of one corner, written into out[at..at+2] as bytes.
 * @param {Wear} w
 * @param {number} strip strip of the wall; the same all the way up, so that runs line up under one another
 * @param {number} course
 * @param {number} soil 0..1 dirt that gathers at this height
 */
export function soiled(w, strip, course, soil, out) {
  // Where dirt gathers in patches, a slow wave along the wall says where, and the strip how much.
  const g = grain(w.seed, strip);
  const run = w.patchy ? Math.max(0.1, Math.min(1.35, 4.2 * (0.45 * g + 0.55 * lerp(grain(w.seed, strip >> 3, 9), grain(w.seed, (strip >> 3) + 1, 9), (strip & 7) / 8) - 0.38))) : 0.35 + 0.95 * g;
  const a = Math.min(1, soil * (1 - w.streak + w.streak * run));
  const tone = 1 - w.patch * grain(w.seed + 1, strip, course);
  const stain = w.ochre && grain(w.seed + 2, strip >> 1, course) < w.ochre ? 0.75 : 0;
  for (let c = 0; c < 3; c++) out.push(Math.round(255 * tone * (1 - a * (1 - w.dirt[c])) * (1 - stain * (1 - OCHRE[c]))));
}
