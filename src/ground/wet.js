// Water that has been poured out at tea stalls, taps and before doors: a dark spot of uneven outline, the trickle that runs
// from it towards the street, and mud around both. Whatever is laid there is drawn darker, so nothing lies in the plane of
// anything else; the mud is a strip of cards (cards.js). In some of the spots the water still stands: a puddle, cut out of the
// ground, too shallow to matter to anybody's feet. Only level 0. All MODELLED.

import { strip } from './cards.js';
import { hash } from './partition.js';
import { blob, carve, insideLoop, regionBox } from './regions.js';
import { planar } from './sheets.js';

/** Share of the lots with a house behind them that have one before the door, by the kind of street. */
const WET = { grand: 0.2, major: 0.2, lane: 0.16, path: 0.08 };
/** On Grand Road as many again are wet where stalls stand behind the parked vehicles, if nobody says where the stalls are. */
const STALLS = { share: 0.25, from: 3.2, to: 5.6 }; // m from the edge of the road
/** Street furniture (src/street) at which water is poured out: how large the place is in metres, and how often water stands there. */
const POURED = { street_tea_stall: [0.9, 0.3], street_tap: [0.9, 0.75], street_hand_pump: [1.1, 0.8], street_cane_press: [0.75, 0.2] };
const STANDS = 0.3; // share of the other spots with a puddle
const CORE = 0.6; // the inner part of a spot that is quite dark
/** A film of water over mud: a dark ground under a smooth coat, which only the material of painted bodywork has. */
const PUDDLE = Object.freeze({ material: 'car_paint', finish: { r: 0.29, g: 0.265, b: 0.24 } });
const SOAKED = 0.72; // sRGB factor: wet concrete and soil reflect about half as much
const MUD = { min: 0.16, max: 0.46, tone: 0.6 };

/** @typedef {{ring: number[][], core: number[][], box: object, x: number, z: number, edges: number[][], stands?: boolean, dry?: boolean}} Spot dry: counted and cut like the others, so that nothing else changes, but not wet */

/**
 * What is wet around the street furniture of a tile.
 * @param {Array<{proto: string, x: number, z: number, dry?: boolean}>} furniture dry: what stood there has been left out
 * @returns {Spot[]}
 */
export function wetPlaces(furniture) {
  return furniture.flatMap(({ proto, x, z, dry }) => {
    if (!(proto in POURED)) return [];
    const pick = (salt) => hash(Math.round(x * 100), Math.round(z * 100), salt);
    const [size, stands] = POURED[proto];
    const spots = poured(x, z, size * (0.75 + 0.5 * pick(354)), 2 * Math.PI * pick(356), pick, stands);
    return dry ? spots.map((s) => ({ ...s, stands: false, dry })) : spots;
  });
}

/**
 * What is wet on a region of ground.
 * @param {import('./dressing.js').Env} env `wet` in it are the places that are known already
 * @param {import('./fronts.js').Lot | null} lot all parts of one get the same
 * @returns {Spot[]}
 */
export function wetSpots({ sheets, wet }, loops, lot) {
  const area = regionBox(loops, {});
  const whole = lot && (lot.whole ?? lot);
  const own = whole ? (whole.spots ??= spotsOf(whole, sheets.ease, wet !== null)) : [];
  return [...(wet ?? []), ...own].filter(({ box }) => !apart(box, area));
}

function spotsOf({ street, side, s0, s1, front, type, pick }, ease, known) {
  const luck = pick(350) * ease;
  const atStall = luck > WET[type];
  const { half } = street;
  if (front === null || (atStall && (known || type !== 'grand' || luck > WET.grand + STALLS.share || front - half < STALLS.to + 2))) return [];
  const t = (atStall ? half + STALLS.from + (STALLS.to - STALLS.from) * pick(351) : Math.max(half + 0.5, front - 0.6 - 1.2 * pick(351))) * side;
  const s = s0 + 0.8 + (s1 - s0 - 1.6) * pick(353);
  const leg = street.legAt(s);
  const d = s - street.start - leg.s0;
  // It runs towards the street, more or less.
  const down = Math.atan2(-side * leg.ux, side * leg.uz) + 0.7 * (pick(356) - 0.5);
  return poured(leg.ox + leg.ux * d - leg.uz * t, leg.oz + leg.uz * d + leg.ux * t, 0.35 + 0.55 * pick(354), down, pick, STANDS);
}

/** A spot of about r metres with a lobe on one side, and a trickle in the direction `down`. @param {number} stands share of puddles */
function poured(x, z, r, down, pick, stands) {
  const aside = 2 * Math.PI * pick(348);
  const run = 0.7 + 1.3 * pick(355); // half the length of the trickle
  return [
    { ...spot(x, z, r, r * (0.55 + 0.35 * pick(357)), Math.PI * pick(358), (i) => pick(360 + i), 11), stands: pick(352) < stands },
    spot(x + Math.cos(aside) * r * 0.75, z + Math.sin(aside) * r * 0.75, r * 0.75, r * (0.35 + 0.3 * pick(349)), Math.PI * pick(347), (i) => pick(380 + i), 7),
    spot(x + Math.cos(down) * run * 0.95, z + Math.sin(down) * run * 0.95, run * 1.1, 0.13 + 0.16 * pick(359), down, (i) => pick(370 + i), 8),
  ];
}

/** A convex spot that dries from its edge: an ellipse as blob() makes it, and the same smaller inside. */
function spot(x, z, a, b, turn, pick, n) {
  const ring = blob(x, z, a, b, turn, pick, n);
  const core = ring.map(([px, pz]) => [x + (px - x) * CORE, z + (pz - z) * CORE]);
  // Per edge the form that is 0 at the middle of the spot and 1 on the edge.
  const edges = ring.map(([px, pz], i) => {
    const [qx, qz] = ring[(i + 1) % n];
    const far = (pz - z) * (qx - px) - (px - x) * (qz - pz);
    return [-(qz - pz) / far, (qx - px) / far];
  });
  return { ring, core, box: regionBox([ring.flatMap(([px, pz]) => [px, pz, 0])], {}), x, z, edges };
}

/** 0 at the middle of a spot, 1 on its outline, more beyond it. */
function outwards({ edges, x, z }, px, pz) {
  let out = 0;
  for (const [a, b] of edges) out = Math.max(out, a * (px - x) + b * (pz - z));
  return out;
}

/** How wet a place is, 0 on the outlines of all spots and beyond, 1 in their cores. */
function wetness(spots, x, z) {
  let most = 0;
  for (const s of spots) if (!s.dry) most = Math.max(most, (1 - outwards(s, x, z)) / (1 - CORE));
  return Math.min(1, most);
}

/**
 * Whatever is laid on a lot, drawn darker where it is wet.
 * @param {Pick<import('./sheets.js').Sheets, 'ease' | 'region'>} sheets
 * @param {Spot[]} spots
 * @returns {Pick<import('./sheets.js').Sheets, 'ease' | 'region'>}
 */
export function soaked(sheets, spots) {
  if (spots.length === 0) return sheets;
  const damp = (field) => (x, z, out) => {
    if (field) field(x, z, out);
    else out.fill(1);
    const k = 1 - (1 - SOAKED) * wetness(spots, x, z);
    for (let i = 0; i < 3; i++) out[i] *= k;
  };
  return {
    ease: sheets.ease,
    region(material, loops, lift, uv, finish) {
      const area = regionBox(loops, {});
      let dry = [loops];
      for (const { ring, core, box, stands } of spots) {
        if (apart(box, area)) continue;
        const next = [];
        for (const part of dry) {
          const wet = carve(part, ring, next);
          if (wet.length === 0) continue;
          const look = { ...finish, field: damp(finish.field) };
          const fringe = [];
          const middle = carve(wet, core, fringe);
          if (middle.length) {
            if (stands) sheets.region(PUDDLE.material, middle, lift, planar(), PUDDLE.finish);
            else sheets.region(material, middle, lift, uv, look);
          }
          for (const piece of fringe) if (piece.length) sheets.region(material, piece, lift, uv, look);
        }
        dry = next;
      }
      for (const part of dry) sheets.region(material, part, lift, uv, finish);
    },
  };
}

/**
 * The mud that feet have carried out of it, on those parts of the outlines that lie outside the other spots. It runs out at
 * both ends of such a part.
 * @param {import('./dressing.js').Env} env
 * @param {number[][]} loops the ground on which it may lie
 */
export function mud({ sheets, lift, later }, loops, spots) {
  const area = regionBox(loops, {});
  const inside = (x, z) => loops.reduce((odd, l) => (insideLoop(x, z, l) ? !odd : odd), false);
  for (const own of spots) {
    if (apart(own.box, area)) continue;
    const ring = own.ring.flatMap(([x, z], i, all) => { // and the middle of every edge, because the mud is wider here and narrower there
      const [qx, qz] = all[(i + 1) % all.length];
      return [[x, z], [(x + qx) / 2, (z + qz) / 2]];
    });
    const n = ring.length;
    const out = ring.map(([px, pz], i) => { // away from the edges on both sides
      const [a, b] = [ring[(i + n - 1) % n], ring[(i + 1) % n]];
      const l = Math.hypot(b[1] - a[1], b[0] - a[0]);
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    });
    const point = (i) => {
      const [[x, z], [dx, dz]] = [ring[i % n], out[i % n]];
      return { x, z, dx, dz, reach: MUD.min + (MUD.max - MUD.min) * hash(Math.round(x * 20), Math.round(z * 20), 177) ** 1.5, u: -i * 0.28, ao: 0.9 };
    };
    const lies = (i) => {
      const [p, q] = [point(i), point(i + 1)];
      const [mx, mz] = [(p.x + q.x) / 2, (p.z + q.z) / 2];
      return [p, q].every((e) => inside(e.x, e.z) && inside(e.x + e.dx * e.reach, e.z + e.dz * e.reach)) && !spots.some((other) => other !== own && outwards(other, mx, mz) < 1);
    };
    const kept = ring.map((_, i) => lies(i));
    const first = kept.indexOf(false);
    // Runs of edges, counted from one that is left out, so that none begins in the middle of a run.
    for (let i = 0, run = []; i <= n; i++) {
      const at = Math.max(0, first) + i;
      if (i < n && kept[at % n]) {
        if (run.length === 0) run.push(point(at));
        run.push(point(at + 1));
      } else if (run.length) {
        const points = run.reverse(); // its displacement has to lie on the left of the way it runs
        if (first >= 0) for (const end of [points[0], points.at(-1)]) end.reach = 0.03;
        later.push({ turn: 0, cost: 2 * (points.length - 1), draw: (share) => share > 0.2 && !own.dry && strip(sheets, lift, 'sand', points, MUD.tone) });
        run = [];
      }
    }
  }
}

const apart = (a, b) => a.minX > b.maxX || a.maxX < b.minX || a.minZ > b.maxZ || a.maxZ < b.minZ;
