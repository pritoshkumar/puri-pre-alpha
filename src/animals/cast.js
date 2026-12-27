// Who there is: the figures, their colours, their triangles and their movements.

import { BIRD_TRIANGLES, bird, birdFigure, birdPalette } from './bird.js';
import { makeFigure } from './body.js';
import { cattle, cattlePalette } from './cattle.js';
import { AnimalClips as Clips } from './clips.js';
import { dog, dogPalette } from './dog.js';
import { postureOf } from './postures.js';

/**
 * Figures: name, kind of animal, posture it is modelled in (null: standing). An animal is another figure when it lies than when it stands, so that
 * legs are really folded and nothing is bent out of shape; see postures.js. For the same reason a bird that flies is another one than a bird that stands.
 */
const FIGURES = Object.freeze([
  ['cow', 'cow', null], ['cow_lying', 'cow', 'lying'], ['bull', 'bull', null], ['bull_lying', 'bull', 'lying'], ['calf', 'calf', null], ['calf_lying', 'calf', 'lying'],
  ['dog', 'dog', null], ['dog_lying', 'dog', 'lying'], ['dog_curled', 'dog', 'curled'], ['dog_side', 'dog', 'side'], ['dog_sitting', 'dog', 'sitting'],
  ['puppy', 'puppy', null],
  ['crow', 'crow', null], ['crow_flying', 'crow', 'flying'], ['pigeon', 'pigeon', null], ['pigeon_flying', 'pigeon', 'flying'],
]);
/** Names of the figures. */
export const CHARACTERS = Object.freeze(FIGURES.map(([name]) => name));

const KINDS = { cow: [cattle, cattlePalette], bull: [cattle, cattlePalette], calf: [cattle, cattlePalette], dog: [dog, dogPalette], puppy: [dog, dogPalette], crow: [bird, birdPalette], pigeon: [bird, birdPalette] };
const BIRD = /^(crow|pigeon)/;
const entry = (name) => {
  const it = FIGURES.find(([n]) => n === name);
  if (!it) throw new Error(`There is no animal "${name}"`);
  return it;
};

/** Triangles of a figure at most, by level of detail. */
export const TRIANGLES = Object.freeze(Object.fromEntries(FIGURES.map(([name, kind]) => [name, { calf: [3600, 1200, 280, 90], dog: [3000, 900, 220, 70], puppy: [2200, 700, 200, 70], crow: BIRD_TRIANGLES, pigeon: BIRD_TRIANGLES }[kind] ?? [4500, 1400, 300, 90]])));

/** Animals described, not yet covered with triangles. */
const described = new Map();
/** @param {string} name of a figure @returns {{animal: any, posture: import('./rig.js').Pose | null}} */
export function describe(name) {
  let it = described.get(name);
  if (!it) {
    const [, kind, posture] = entry(name);
    const animal = KINDS[kind][0](kind, posture === 'flying');
    it = { animal, posture: posture && !BIRD.test(kind) ? postureOf(kind, posture, animal) : null };
    described.set(name, it);
  }
  return it;
}

/** The last two figures made: levels of detail are asked for one by one. */
const made = new Map();

/** @param {string} name @param {{lod?: number}} [o] @returns {import('../people/skinned_mesh.js').SkinnedPart[]} */
export function buildAnimal(name, { lod = 0 } = {}) {
  let levels = made.get(name);
  if (!levels) {
    const { animal, posture } = describe(name);
    levels = BIRD.test(name) ? birdFigure(animal) : makeFigure(animal, posture);
    made.set(name, levels);
    if (made.size > 2) made.delete(made.keys().next().value);
  }
  return levels[lod];
}

/** @param {string} name @param {number} look @returns {number[]} eight colours 0xRRGGBB, by slot */
export function paletteOf(name, look) {
  const [, kind] = entry(name);
  return KINDS[kind][1](kind, look);
}

/** Poses of all figures. `base`: rows of the table it will stand behind. */
export class AnimalClips extends Clips {
  constructor({ base = 0 } = {}) {
    super({ characters: CHARACTERS, figure: describe, base });
  }
}
