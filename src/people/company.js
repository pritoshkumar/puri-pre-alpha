// Who comes: the people of a group, by the kind of place. All are invented, and all kinds of people are everywhere.

import { CAST, CHARACTERS } from './cast.js';
import { clamp } from './mathx.js';
import { KIND } from './places.js';

/** Who one meets where: residents, visitors, pilgrims, in shares. */
const ROLES = {
  [KIND.LANE]: [['resident', 8], ['visitor', 1], ['pilgrim', 1]],
  [KIND.STREET]: [['resident', 7], ['visitor', 2], ['pilgrim', 1.5]],
  [KIND.TEMPLE]: [['resident', 3], ['visitor', 3.5], ['pilgrim', 6]],
  [KIND.MARKET]: [['resident', 7], ['visitor', 2.5], ['pilgrim', 2]],
  [KIND.BEACH]: [['resident', 3], ['visitor', 7], ['pilgrim', 1.5]],
  [KIND.CALM_BEACH]: [['resident', 2], ['visitor', 7], ['pilgrim', 0.5]],
  [KIND.COURT]: [['resident', 2], ['visitor', 2], ['pilgrim', 8]],
  [KIND.GRAND]: [['resident', 5.5], ['visitor', 2.5], ['pilgrim', 3]],
  [KIND.STATION]: [['traveller', 7], ['resident', 2], ['visitor', 1], ['pilgrim', 1]],
  [KIND.GATE]: [['resident', 2.5], ['visitor', 4], ['pilgrim', 6]],
  [KIND.ROUND]: [['resident', 3], ['visitor', 3.5], ['pilgrim', 6]],
};

/**
 * Group sizes: MODELLED between Moussaid et al. 2010 (55 to 70 % of people walk in groups, mostly of two to four) and
 * Bansal et al. 2019 (Chandigarh: 63 % alone); parties of five or six where people come from far away. `family`: share of groups of adults with children. `stay`: share of groups that
 * stand or sit somewhere on open ground; in streets less than half of that.
 */
export const COMPANY = {
  [KIND.LANE]: { sizes: [[1, 72], [2, 22], [3, 5]], family: 0.1, stay: 0.2 },
  [KIND.STREET]: { sizes: [[1, 66], [2, 24], [3, 8]], family: 0.1, stay: 0.24 },
  [KIND.TEMPLE]: { sizes: [[1, 32], [2, 30], [3, 18], [4, 12], [5, 5], [6, 3]], family: 0.26, stay: 0.55 },
  [KIND.MARKET]: { sizes: [[1, 52], [2, 29], [3, 12], [4, 4], [5, 1.2], [6, 0.6]], family: 0.13, stay: 0.5 },
  [KIND.BEACH]: { sizes: [[1, 18], [2, 30], [3, 20], [4, 16], [5, 7], [6, 4]], family: 0.42, stay: 0.65 },
  [KIND.CALM_BEACH]: { sizes: [[1, 28], [2, 42], [3, 14], [4, 6], [5, 2]], family: 0.28, stay: 0.55 },
  [KIND.COURT]: { sizes: [[1, 48], [2, 32], [3, 10]], family: 0.14, stay: 0.3 },
  [KIND.GRAND]: { sizes: [[1, 43], [2, 31], [3, 15], [4, 6], [5, 1.8], [6, 0.8]], family: 0.14, stay: 0.55 },
  [KIND.STATION]: { sizes: [[1, 42], [2, 28], [3, 14], [4, 7], [5, 2.5], [6, 1]], family: 0.3, stay: 0.7 },
  [KIND.GATE]: { sizes: [[1, 27], [2, 32], [3, 20], [4, 13], [5, 5], [6, 3]], family: 0.32, stay: 0.66 },
  [KIND.ROUND]: { sizes: [[1, 20], [2, 35], [3, 22], [4, 15], [5, 4], [6, 2]], family: 0.36, stay: 0.32 },
};

/** Chance per metre walked over open ground that a group stops for a while. */
export const PAUSE = {
  [KIND.LANE]: 0.0024, [KIND.STREET]: 0.003, [KIND.TEMPLE]: 0.0125, [KIND.MARKET]: 0.0085, [KIND.BEACH]: 0.019, [KIND.CALM_BEACH]: 0.013, [KIND.COURT]: 0.007, [KIND.GRAND]: 0.0125, [KIND.STATION]: 0.016, [KIND.GATE]: 0.0125, [KIND.ROUND]: 0.0045,
};

export const CHILDREN = CHARACTERS.filter((n) => CAST[n].parts.includes('child'));
const known = new Map();
/** Characters that play a part, with their weights. `test` narrows the choice; `key` is its name. */
export function casting(role, key = '', test = () => true) {
  const id = `${role} ${key}`;
  if (!known.has(id)) known.set(id, CHARACTERS.filter((n) => CAST[n].parts.includes(role) && !CHILDREN.includes(n) && test(CAST[n])).map((n) => [n, CAST[n].weight]));
  return known.get(id);
}
/** Whoever leads a child by the hand has the build that the clips are made for, and both hands free. */
const leads = (c) => c.manner === 'plain' && (c.rig === 'man' || c.rig === 'woman');

/**
 * Of those with both hands free, how many have something in the right hand: a cloth or plastic bag, a tiffin carrier, an
 * umbrella, a covered basket. With those whose figures come with a bag it is a third and more in busy streets. MODELLED.
 */
const CARRIES = {
  [KIND.LANE]: 0.24, [KIND.STREET]: 0.28, [KIND.TEMPLE]: 0.17, [KIND.MARKET]: 0.42, [KIND.BEACH]: 0.12, [KIND.CALM_BEACH]: 0.1, [KIND.COURT]: 0.1, [KIND.GRAND]: 0.34, [KIND.STATION]: 0.3, [KIND.GATE]: 0.2, [KIND.ROUND]: 0.16,
};
const carries = (c) => c.rig === 'woman' || c.rig === 'elder_man' || (c.rig === 'man' && !c.wrapped);
/** Shares of those with both hands free who pull a suitcase, and of those on their own who walk with a telephone at the ear. */
const CASES = { [KIND.STATION]: 0.52, [KIND.STREET]: 0.012, [KIND.GRAND]: 0.02 };
const CALLS = 0.11;
/** Of those with both hands free, how many bring flowers for the temple, and whose clips are made for it. */
const OFFERS = { [KIND.TEMPLE]: 0.24, [KIND.COURT]: 0.16, [KIND.GRAND]: 0.02, [KIND.GATE]: 0.12, [KIND.ROUND]: 0.08 };
const brings = (c) => c.rig === 'elder_woman' || (c.rig === 'woman' && c.wrapped) || (c.rig === 'man' && !c.wrapped);
/** Skirts that reach the ground and age keep people from suitcases and telephones: those clips are made for others. */
const light = (c) => (c.rig === 'man' || c.rig === 'woman') && !c.wrapped && c.age < 60;

/** @returns {Array<{name: string, manner: string, of?: number}>} the people of a group; `of`: whose hand a child holds */
export function compose(rng, kind) {
  const people = gather(rng, kind);
  for (const p of people) {
    if (p.manner !== 'plain') continue;
    const c = CAST[p.name];
    if (OFFERS[kind] && brings(c) && rng.chance(OFFERS[kind])) p.manner = 'offering';
    else if (light(c) && rng.chance(CASES[kind] ?? 0)) p.manner = 'case';
    else if (carries(c) && rng.chance(CARRIES[kind])) p.manner = 'bag';
    else if (!light(c)) continue;
    else if (people.length === 1 && rng.chance(CALLS)) p.manner = 'phone';
  }
  return people;
}

function gather(rng, kind) {
  const company = COMPANY[kind];
  const role = rng.weighted(ROLES[kind]);
  if (rng.chance(company.family)) {
    const people = [{ name: rng.weighted(casting(role, 'leads', leads)), manner: 'lead' }];
    people.push({ name: rng.pick(CHILDREN), manner: 'held', of: 0 });
    if (rng.chance(0.7)) {
      const other = !CAST[people[0].name].male;
      const more = rng.chance(0.4);
      const name = rng.weighted(casting(role, `leads ${other}`, (c) => leads(c) && c.male === other));
      people.push({ name, manner: more ? 'lead' : 'plain' });
      if (more) people.push({ name: rng.pick(CHILDREN), manner: 'held', of: 2 });
      // Often a grandparent comes along.
      if (rng.chance(kind === KIND.TEMPLE || kind === KIND.COURT || kind === KIND.GATE || kind === KIND.ROUND ? 0.35 : 0.12)) {
        const old = rng.weighted(casting(role, 'old', (c) => /^elder/.test(c.rig)));
        people.push({ name: old, manner: CAST[old].manner });
      }
    }
    return people;
  }
  const size = rng.weighted(company.sizes);
  const people = [];
  for (let k = 0; k < size; k++) {
    // Whoever carries a load on the head walks alone.
    const draw = () => rng.weighted(size === 1 ? casting(role) : casting(role, 'together', (c) => c.manner !== 'load'));
    let name = draw();
    // Friends seldom wear the same.
    if (people.some((p) => p.name === name)) name = draw();
    people.push({ name, manner: CAST[name].manner });
  }
  return people;
}

/** Comfortable speed on foot in m/s. Indian adults: 1.27 +- 0.16 on their own (Chattaraj et al. 2009); strolling is slower. */
export function paceOf(rng, people, kind) {
  let pace = rng.gaussian(1.2, 0.13) - 0.04 * (people.length - 1);
  if (kind === KIND.BEACH || kind === KIND.CALM_BEACH || kind === KIND.COURT) pace *= 0.82;
  if (kind === KIND.TEMPLE || kind === KIND.MARKET || kind === KIND.GATE || kind === KIND.ROUND) pace *= 0.9;
  for (const { name, manner } of people) {
    const { rig, wrapped } = CAST[name];
    if (wrapped) pace = Math.min(pace, 1.06);
    if (rig === 'elder_man' || rig === 'elder_woman') pace = Math.min(pace, manner === 'stick' ? 0.68 : 0.82);
    if (rig === 'small_child') pace = Math.min(pace, 0.85);
    if (rig === 'child') pace = Math.min(pace, 1.0);
  }
  return clamp(pace, 0.45, 1.4);
}
