// Who sits on which vehicle. MODELLED: a choice by clothes and reach, not a statement about who does what in Puri.
//
//   const r = riderFor('cycle_rickshaw', 1, traffic.look[i], traffic.crew[i]);
//   const { short, sideways } = ridePose(pose, type, SPECS[type], 1, traffic.stateOf(i), r);
//
// Left out: whoever has something in his hands or on his back (bags, stick, basket, rucksack), and on every seat those whose
// arms or legs are too short for it (tests/people/ride.test.mjs measures that). So the high saddle of the cycle rickshaw and
// the motorcycle are ridden by men, bicycles, scooters and cars by women as well.

import { hash32 } from '../shared/rng.js';
import { SPECS, VEHICLE_TYPES } from '../traffic/specs.js';
import { CAST, CHARACTERS } from './cast.js';
import { bearingOf } from './clips.js';

/** At the handlebar or the wheel, with the number of times each is seen. */
const DRIVERS = {
  auto_rickshaw: { driver_man: 6, man_shirt: 3, man_cap: 2, man_rolled: 1 },
  battery_rickshaw: { driver_man: 4, man_shirt: 3, man_cap: 2, man_rolled: 2, woman_kameez: 1 },
  cycle_rickshaw: { rickshaw_man: 6, man_rolled: 2 },
  hand_cart: { rickshaw_man: 4, man_lungi: 3, man_rolled: 2, man_shirt: 1 },
  bicycle: { man_shirt: 5, man_rolled: 4, man_cap: 3, man_tee: 2, man_kurta: 1, elder_shirt: 2, rickshaw_man: 1, woman_kameez: 3 },
  motorcycle: { man_shirt: 6, man_rolled: 4, man_cap: 4, man_kurta: 1, driver_man: 1 },
  scooter: { man_shirt: 5, man_rolled: 3, man_cap: 2, man_kurta: 1, elder_shirt: 1, woman_kameez: 5 },
  hatchback: { man_shirt: 5, man_rolled: 3, man_kurta: 1, elder_shirt: 1, woman_kameez: 3, woman_sari: 1 },
  saloon: { man_shirt: 5, man_rolled: 3, man_kurta: 1, elder_shirt: 1, woman_kameez: 3 },
  jeep: { man_shirt: 5, man_rolled: 3, driver_man: 2, man_cap: 1 },
  minibus: { driver_man: 4, man_shirt: 3, man_rolled: 2 },
  goods_carrier: { driver_man: 4, man_shirt: 3, man_cap: 2 },
};

const MEN = { man_shirt: 8, man_rolled: 6, man_cap: 3, man_kurta: 5, man_lungi: 2, elder_shirt: 3 };
const WOMEN = { woman_sari: 10, woman_kameez: 7, woman_kurti: 4, elder_sari: 3 };
const PILLION = { woman_sari: 7, woman_kameez: 7, woman_kurti: 4, man_shirt: 5, man_rolled: 3, man_cap: 3, man_kurta: 1, elder_sari: 1 };
const CHILDREN = { boy: 1, girl: 1 };
const SMALL = { boy: 3, girl: 3, small_boy: 2, small_girl: 2 };

/** Two who share a bench: a grown-up, whoever sits beside, and how often. */
const PARTIES = [[WOMEN, MEN, 5], [WOMEN, WOMEN, 3], [MEN, MEN, 2], [WOMEN, 'child', 3], [MEN, 'child', 1.5]];

const table = (weights) => {
  let sum = 0;
  const list = Object.entries(weights).map(([name, w]) => {
    const character = CHARACTERS.indexOf(name);
    if (character < 0) throw new Error(`riders: no character "${name}"`);
    return [(sum += w), character];
  });
  return { sum, list };
};
const tables = new Map();
function choose(weights, u) {
  if (!tables.has(weights)) tables.set(weights, table(weights));
  const { sum, list } = tables.get(weights);
  return (list.find(([upTo]) => u * sum < upTo) ?? list[list.length - 1])[1];
}

/** Benches of a type: pairs of seat numbers next to each other. */
const benches = new Map(VEHICLE_TYPES.map((type) => {
  const seats = SPECS[type].seats.map((seat, k) => ({ seat, k })).filter(({ seat }) => seat.posture === 'bench');
  return [type, seats.map(({ seat, k }) => ({ k, beside: seats.find((q) => q.k !== k && Math.abs(q.seat.at[2] - seat.at[2]) < 0.1)?.k ?? -1 }))];
}));

/** Feet of small children do not reach the footboard of the high bench of a cycle rickshaw. */
const childrenOn = (type) => (type === 'cycle_rickshaw' ? CHILDREN : SMALL);

const known = new Map();

/**
 * Who sits on a seat: always the same person for the same arguments.
 * @param {string} type one of VEHICLE_TYPES
 * @param {number} seat index into SPECS[type].seats
 * @param {number} look 16 bits that belong to the vehicle, such as traffic.look[i]
 * @param {number} [crew] seats that are taken, bit k for seat k, such as traffic.crew[i]. Children sit only beside a
 *   grown-up: without this number, or when the place beside is free, a grown-up sits there instead.
 * @returns {Readonly<{character: number, look: number, skirt: boolean, stoop: number, manner: number}>} character: index into
 *   CHARACTERS; look: seed for paletteOf(); the others are options of ridePose()
 */
export function riderFor(type, seat, look, crew = 0) {
  const key = `${type} ${seat} ${look} ${crew}`;
  let rider = known.get(key);
  if (rider) return rider;
  const { role, posture } = SPECS[type].seats[seat];
  const draw = (...what) => hash32('rider', type, look, ...what) / 4294967296;
  let character;
  if (role === 'driver') character = choose(DRIVERS[type], draw(seat));
  else if (posture === 'pillion') character = choose(PILLION, draw(seat));
  else {
    const { beside } = benches.get(type).find((q) => q.k === seat);
    const bench = Math.min(seat, beside < 0 ? seat : beside);
    const total = PARTIES.reduce((sum, p) => sum + p[2], 0);
    let u = draw(bench, 'party') * total;
    const [first, second] = PARTIES.find((p) => (u -= p[2]) < 0) ?? PARTIES[0];
    const mine = (draw(bench, 'side') < 0.5) === (seat === bench) ? first : second;
    if (mine !== 'child') character = choose(mine, draw(seat));
    else character = beside >= 0 && (crew >> beside) & 1 ? choose(childrenOn(type), draw(seat)) : choose(first === WOMEN ? MEN : WOMEN, draw(seat));
  }
  const name = CHARACTERS[character];
  rider = Object.freeze({
    character, look: hash32('rider look', type, look, seat) & 65535, skirt: CAST[name].wrapped, stoop: bearingOf(CAST[name].rig).stoop, manner: hash32('rider manner', look, seat) % 3,
  });
  if (known.size > 5000) known.clear();
  known.set(key, rider);
  return rider;
}
