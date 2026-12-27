// Where things stand on the platforms of Puri station: the arms of the mapped outline and the concourse across their heads, the rows of
// posts that carry the roofs, and what stands between the posts.
//
// The outline is mapped (OSM). Form and height of the roofs, one row of posts, benches and boards follow photographs of 2015 and 2019
// (docs/references/landmarks.md); how far the roofs reach and where every single thing stands is MODELLED.

import { closestOnLine, pointAlong, withWinding } from '../shared/polygon.js';
import { Rng } from '../shared/rng.js';
import { dist, Frame, isRing, mix, range } from './geom.js';

const WIDEST_END = 12; // m; every longer edge of the outline is a side

/** Metres. Heights are those above the platform; bay: between two posts, 8.8 m on the photograph of 2015. */
export const SHED = Object.freeze({ bay: 9, inset: 0.6, eave: 3.65, ridge: 4.8, low: 3.25, first: 3.5, tail: 2.6 });
/** The roof across the heads of the platforms: higher, so that the others begin under its eave. */
export const HALL = Object.freeze({ inset: 0.6, wall: 0.45, eave: 5.0, ridge: 6.2, low: 4.6, ends: 12 });
/** Nothing stands nearer than this to an edge of an arm. */
export const FREE = 2;

/** Bays with a roof on each arm, from the north-west on. */
const ROOFED = [36, 34, 30];
/** What stands in each of these bays: b, B one or two pairs of benches, k kiosk, t water taps, l litter bins, c luggage trolley. */
const BAYS = [
  'b.B.kl.bb.t.B..bl..b.B.c..bb.l.B.t.b',
  '.bB..l.b.kB..t.bb..lB...b.c.bl.B.b',
  'c.l.b..t..kl..b..l.b..t.c.l..b',
];

/**
 * @typedef {object} End free end of a platform
 * @property {Frame} frame origin in the middle of the edge, +z away from the platform
 * @property {number} half half the length of the edge
 * @property {-1 | 0 | 1} building the side (local x) on which the station building ends, 0 where it does not
 * @property {[number, number]} lean how far the two edges of the platform, at -half and at +half, would run on to the side per metre outwards
 * @property {number} corner index of its first corner in the outline with positive winding
 */

const around = (ring) => (i) => ring[((i % ring.length) + ring.length) % ring.length];
/** Angle by which an outline turns at a corner; positive at one that sticks out. */
function turnAt(at, i) {
  const [o, p, q] = [at(i - 1), at(i), at(i + 1)];
  return Math.atan2((p[0] - o[0]) * (q[1] - p[1]) - (p[1] - o[1]) * (q[0] - p[0]), (p[0] - o[0]) * (q[0] - p[0]) + (p[1] - o[1]) * (q[1] - p[1]));
}

/**
 * Ends of the arms of an outline: short edges between two corners that both turn the outline back on itself.
 * @param {Array<[number, number]>} outline @param {Array<[number, number]> | null} building @returns {End[]}
 */
export function platformEnds(outline, building) {
  const at = around(withWinding(outline));
  return range(outline.length).filter((i) => dist(at(i), at(i + 1)) < WIDEST_END && turnAt(at, i) > Math.PI / 4 && turnAt(at, i + 1) > Math.PI / 4).map((i) => {
    const [p, q] = [at(i), at(i + 1)];
    const touches = (c) => isRing(building) && closestOnLine(...c, building, true).dist < 1;
    // Seen from outside the outline runs from right to left.
    const frame = new Frame((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, q[1] - p[1], p[0] - q[0]);
    const lean = [[at(i + 2), q], [at(i - 1), p]].map(([a, b]) => {
      const [[ax, az], [bx, bz]] = [frame.in(a), frame.in(b)];
      return (bx - ax) / (bz - az);
    });
    return { frame, half: dist(p, q) / 2, building: touches(p) ? 1 : touches(q) ? -1 : 0, lean, corner: i };
  });
}

/**
 * @typedef {object} Hall the strip between the building and the heads of the tracks
 * @property {Frame} frame origin beside one end of the building, in the middle of the roof; +z along the building, +x towards the tracks
 * @property {number} length @property {number} half half the width of the roof
 * @property {number} wall x of the building's wall @property {number} edge x of the edge at the tracks
 * @property {number} from @property {number} to @property {number[]} posts
 */

/** Null where the outline does not touch the building at two ends. */
function strip(ends, ring) {
  const both = ends.filter((e) => e.building);
  if (both.length !== 2) return null;
  let [a, b] = both.map((e) => e.frame.out([e.building * e.half, 0]));
  const side = (p, q) => new Frame(p[0], p[1], q[0] - p[0], q[1] - p[1]);
  if (Math.max(...ring.map((p) => side(a, b).in(p)[0])) < 1) [a, b] = [b, a];
  const along = side(a, b);
  const width = Math.min(...ring.map((p) => along.in(p)[0]).filter((x) => x > 3));
  const half = (width - HALL.inset - HALL.wall) / 2;
  return { frame: along.at(HALL.wall + half, 0), length: dist(a, b), half, wall: -HALL.wall - half, edge: half + HALL.inset };
}

/** Posts of the roof over the concourse: one in line with those of every arm, one between two arms, one more beyond the last. */
function postsAcross(hall, arms) {
  const heads = arms.map((a) => hall.frame.in([a.frame.x, a.frame.z])[1]).sort((p, q) => p - q);
  const posts = heads.flatMap((z, i) => (i ? [(heads[i - 1] + z) / 2, z] : [z]));
  const bay = posts.length > 1 ? (posts.at(-1) - posts[0]) / (posts.length - 1) : 10;
  return [posts[0] - bay, ...posts, posts.at(-1) + bay].filter((z) => z > HALL.ends && z < hall.length - HALL.ends);
}

/**
 * @typedef {object} Arm a platform with a track on either side
 * @property {Frame} frame origin in the middle of its head at the concourse, +z outwards, +x to the north-west
 * @property {[number, number]} numbers of the platforms on its +x and its -x side
 * @property {(z: number) => number} half half its width there, on the straight part
 * @property {number} length of its shorter side
 * @property {number} from where the roof begins @property {number} to where it ends @property {number[]} posts
 * @property {(s: number) => {frame: Frame, half: number}} at the middle at a distance along it, beyond the bends as well
 * @property {[Array<[number, number]>, Array<[number, number]>]} sides its two edges, from the concourse outwards
 * @property {End} end
 */

/** @returns {{arms: Arm[], hall: Hall | null}} the arms from the north-west to the south-east */
export function platformPlan(outline, building) {
  const ring = withWinding(outline);
  const ends = platformEnds(outline, building);
  const hall = strip(ends, ring);
  const arms = armsOf(ends.filter((e) => !e.building), ring, hall);
  if (!hall || !arms.length) return { arms, hall: null };
  const posts = postsAcross(hall, arms);
  return { arms, hall: { ...hall, posts, from: posts[0] - 5, to: posts.at(-1) + 5 } };
}

function armsOf(ends, ring, hall) {
  const at = around(ring);
  const arms = ends.map((end) => {
    // Along both sides back to the corners where the arm leaves the concourse.
    const side = (from, step) => {
      const line = [at(from)];
      for (let i = from + step; line.length < ring.length; i += step) {
        line.unshift(at(i));
        if (turnAt(at, i) < -Math.PI / 4) break;
      }
      return line;
    };
    const [a, b] = [side(end.corner, -1), side(end.corner + 1, 1)];
    const way = (line) => [(line[1][0] - line[0][0]) / dist(line[0], line[1]), (line[1][1] - line[0][1]) / dist(line[0], line[1])];
    const [da, db] = [way(a), way(b)];
    const head = mix(a[0], b[0], 0.5);
    const frame = new Frame(head[0], head[1], da[0] + db[0], da[1] + db[1]);
    const lines = [a, b].map((line) => [frame.in(line[0]), frame.in(line[1])]);
    const half = (z) => Math.min(...lines.map(([p, q]) => Math.abs(p[0] + ((q[0] - p[0]) * (z - p[1])) / (q[1] - p[1]))));
    const straight = Math.min(...lines.map(([, q]) => q[1]));
    const lengths = [a, b].map((line) => line.slice(1).reduce((sum, p, i) => sum + dist(line[i], p), 0));
    const middle = (s) => {
      const p = pointAlong(a, s);
      const q = closestOnLine(p.x, p.z, b);
      return { frame: new Frame((p.x + q.x) / 2, (p.z + q.z) / 2, p.dx, p.dz), half: q.dist / 2 };
    };
    return { frame, half, straight, length: Math.min(...lengths), at: middle, sides: [a, b], end };
  });
  // The numbers count from the side of the siding, the north-west: on the photographs of 2019 platform 1 has that siding beside it.
  arms.sort((p, q) => p.frame.x + p.frame.z - (q.frame.x + q.frame.z));
  return arms.map(({ straight, ...arm }, k) => {
    const bays = Math.min(ROOFED[k] ?? 30, Math.floor((straight - SHED.first - SHED.tail) / SHED.bay));
    const under = hall ? hall.half - hall.frame.in([arm.frame.x, arm.frame.z])[0] - 0.4 : 0;
    return { ...arm, numbers: [2 * k + 1, 2 * k + 2], from: under, to: SHED.first + bays * SHED.bay + SHED.tail, posts: range(bays + 1, (i) => SHED.first + i * SHED.bay) };
  });
}

/**
 * What stands between the posts of an arm, all of it in the middle strip.
 * @returns {Array<{kind: 'benches' | 'kiosk' | 'taps' | 'bins' | 'trolley', z: number, turn: number, seed: number}>} turn: about the upright axis
 */
export function betweenPosts(arm, k) {
  const rng = new Rng('platform', arm.numbers[0]);
  const kinds = { k: 'kiosk', t: 'taps', l: 'bins', c: 'trolley' };
  return arm.posts.slice(0, -1).flatMap((z, i) => {
    const code = BAYS[k]?.[i] ?? '.';
    const middle = z + SHED.bay / 2;
    const put = (kind, dz, turn = 0) => ({ kind, z: middle + dz, turn, seed: rng.int(0, 1e6) });
    if (code === 'b') return [put('benches', rng.range(-1.6, 1.6))];
    if (code === 'B') return [put('benches', -1.4 + rng.range(-0.3, 0.1)), put('benches', 1.4 + rng.range(-0.1, 0.4))];
    if (code === '.') return [];
    return [put(kinds[code], code === 'k' ? 0 : rng.range(-1.2, 1.2), code === 'c' ? rng.range(-0.12, 0.12) : 0)];
  });
}

/** Beyond the roof: lamp posts, and here and there benches, wherever the platform is wide enough for both ways beside them. */
export function openPart(arm, benchHalf) {
  const rng = new Rng('open platform', arm.numbers[0]);
  const out = [];
  for (let s = arm.to + 14, i = 0; s < arm.length - 12; s += 38, i++) {
    out.push({ kind: 'lamp', ...arm.at(s) });
    const seat = arm.at(s + 11 + rng.range(-3, 3));
    if (i % 5 < 2 && seat.half - benchHalf >= FREE) out.push({ kind: 'benches', ...seat, seed: rng.int(0, 1e6) });
  }
  return out;
}
