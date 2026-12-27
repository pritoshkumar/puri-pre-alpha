// Trains that stand in the station of Puri: which coach stands where.
//
//   trainsIn(tile, roads, ground) -> {instances, colliders}     of those whose middle lies in the tile
//
// Where they stand is derived: data/world/roads.json says in `tracks[].trains` on which metres of a track coaches stood one behind
// the other when the satellite pictures were taken. What kind they are, their colours and their order, and before which of them a
// locomotive stands, is MODELLED: thrown by dice from the id of the track, so that it is the same on every computer.

import { prism } from '../shared/colliders.js';
import { bounds, lineLength, pointAlong } from '../shared/polygon.js';
import { Rng } from '../shared/rng.js';
import { steps } from '../traffic/form.js';
import { segmentDistance, square } from './lines.js';
import { tileKeyAt } from './site.js';
import { TRAINS, TRAIN_TINTS } from './train_models.js';

/** Metres that stay free. */
export const CLEAR = Object.freeze({
  stop: 12, // to the beam of a buffer stop
  street: 1.2, // from the side of a coach to the edge of a street or of its sidewalk
  track: 3.6, // from the middle of a coach to that of another track
});
const BEAM = 1.7; // m from the end of a line back to the beam of its buffer stop: see BUFFER in src/ground/rails.js
const SIDE = 1.62; // m, half the width of a coach
const STEP = 0.5; // m along a track from one look at its surroundings to the next
const BENT = 0.3; // m that the track may lie beside the middle of a coach between its bogies: more is a kink in the data, not a curve
const LEAST = 2; // coaches of a train
const FOOT = 0.3; // m above the ground at which a coach begins to be solid
const [BUFFERS, BELLOWS] = [1.22, 0.62]; // m, half the width of what stands out at an end before which no other vehicle stands

const LOCOMOTIVE = 'street_locomotive';
/** The coaches of a kind of train. Every second train is of the newer kind. */
const KINDS = Object.freeze([
  { name: 'old', plain: 'street_coach_old', cooled: 'street_coach_old_cooled', van: 'street_coach_old_van' },
  { name: 'new', plain: 'street_coach_new', cooled: 'street_coach_new_cooled', van: 'street_coach_new_van' },
]);

/**
 * @typedef {{proto: string, x: number, z: number, yaw: number, tint: number, s: number, track: string, turned: boolean}} Vehicle
 *   s: metres along the track to its middle; turned: its front points back along the track, yaw counts that
 * @typedef {{track: string, kind: string, vehicles: Vehicle[]}} Train
 */

/** The parts of [from, to] on which nothing is in the way, as the middle of a coach sees it. */
function freeParts(from, to, free) {
  const parts = [];
  const n = Math.max(1, Math.ceil((to - from) / STEP));
  let start = null;
  for (let i = 0; i <= n; i++) {
    const s = from + ((to - from) * i) / n;
    if (free(s)) start ??= s;
    else if (start !== null) {
      parts.push([start, from + ((to - from) * (i - 1)) / n]);
      start = null;
    }
  }
  if (start !== null) parts.push([start, to]);
  return parts;
}

/** Where a vehicle stands whose middle is s metres along the track: both pivots of its bogies lie on the line. */
function onTrack(line, s, pivot) {
  let half = pivot;
  let [a, b] = [];
  for (let k = 0; k < 4; k++) {
    [a, b] = [pointAlong(line, s - half), pointAlong(line, s + half)];
    half *= (2 * pivot) / Math.hypot(b.x - a.x, b.z - a.z);
  }
  const [x, z] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
  const middle = pointAlong(line, s);
  return { x, z, yaw: Math.atan2(b.x - a.x, b.z - a.z), off: Math.hypot(middle.x - x, middle.z - z) };
}

/** The line along its middle, from one end of its buffers to the other. */
function axis({ proto, x, z, yaw }) {
  const { reach } = TRAINS[proto];
  const [dx, dz] = [Math.sin(yaw) * reach, Math.cos(yaw) * reach];
  return [[x - dx, z - dz], [x + dx, z + dz]];
}

/** What a train is made of, from its first vehicle to its last: as many as fit into `room` metres. @returns {string[]} */
function madeUp(kind, room, rng) {
  const length = (name) => 2 * TRAINS[name].reach;
  const engine = room > length(LOCOMOTIVE) + 3 * length(kind.plain) && rng.chance(0.45);
  const n = Math.floor((room - (engine ? length(LOCOMOTIVE) : 0)) / length(kind.plain));
  if (n < LEAST) return [];
  const coaches = new Array(n).fill(kind.plain);
  // A van at one end, in long trains at both; the cooled coaches stand together.
  coaches[0] = kind.van;
  if (n > 8) coaches[n - 1] = kind.van;
  const cooled = n > 2 ? Math.max(1, Math.round(n * rng.range(0.15, 0.35))) : 0;
  const at = rng.int(1, n - cooled - (n > 8 ? 1 : 0));
  coaches.fill(kind.cooled, at, at + cooled);
  if (engine) coaches.push(LOCOMOTIVE);
  return rng.chance(0.5) ? coaches : coaches.reverse();
}

const plans = new WeakMap();

/** Every train of the town. @returns {Train[]} */
export function planTrains(roads) {
  let plan = plans.get(roads);
  if (!plan) plans.set(roads, (plan = (roads.tracks ?? []).flatMap((track) => trainsOn(track, roads))));
  return plan;
}

/** The other tracks and the streets around some points, piece by piece, each with the room it takes from the middle of a coach. */
function around(points, track, roads) {
  const { minX, minZ, maxX, maxZ } = bounds(points);
  const out = [];
  const add = (line, room) => {
    const far = room + 2; // m, for coaches that lie beside the line in a curve
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      if (Math.max(a[0], b[0]) > minX - far && Math.min(a[0], b[0]) < maxX + far && Math.max(a[1], b[1]) > minZ - far && Math.min(a[1], b[1]) < maxZ + far) out.push({ a, b, room });
    }
  };
  for (const t of roads.tracks) if (t !== track) add(t.line, CLEAR.track);
  for (const { line, width, sidewalk, bridge, tunnel } of roads.segments ?? []) if (!bridge && !tunnel) add(line, width / 2 + Math.max(sidewalk?.l ?? 0, sidewalk?.r ?? 0) + SIDE + CLEAR.street);
  return out;
}

function trainsOn(track, roads) {
  const { id, line, trains = [], buffers = [] } = track;
  const length = lineLength(line);
  const [first, last] = [buffers[0] ? BEAM + CLEAR.stop : 0, length - (buffers[1] ? BEAM + CLEAR.stop : 0)];
  return trains.flatMap(([from, to], i) => {
    const [a, b] = [Math.max(from, first), Math.min(to, last)];
    if (b - a < 1) return [];
    const inTheWay = around(steps(a, b, Math.ceil((b - a) / 10)).map((s) => { const { x, z } = pointAlong(line, s); return [x, z]; }), track, roads);
    const free = (s) => {
      const { x, z } = pointAlong(line, s);
      return inTheWay.every((o) => square(x, z, o.a, o.b) >= o.room * o.room);
    };
    const fits = (v) => {
      const [p, q] = axis(v);
      return inTheWay.every((o) => segmentDistance(p, q, o.a, o.b) >= o.room);
    };
    return freeParts(a, b, free).flatMap(([start, end], k) => {
      const rng = new Rng('train', id, i, k);
      const kind = rng.pick(KINDS);
      const names = madeUp(kind, end - start, rng);
      const spare = end - start - names.reduce((sum, name) => sum + 2 * TRAINS[name].reach, 0);
      const tint = rng.pick(TRAIN_TINTS[kind.name]);
      let s = start + spare * rng.float();
      /** Vehicles that follow one another without a gap. @type {Vehicle[][]} */
      const groups = [[]];
      for (const proto of names) {
        const { reach, pivot } = TRAINS[proto];
        s += reach;
        const { x, z, yaw, off } = onTrack(line, s, pivot);
        const turned = rng.chance(0.5);
        const v = { proto, x, z, yaw: yaw + (turned ? Math.PI : 0), tint: proto === LOCOMOTIVE ? rng.pick(TRAIN_TINTS.locomotive) : tint, s, track: id, turned };
        if (off <= BENT && fits(v)) groups.at(-1).push(v);
        else groups.push([]);
        s += reach;
      }
      return groups.filter((g) => g.filter((v) => v.proto !== LOCOMOTIVE).length >= LEAST).map((vehicles) => ({ track: id, kind: kind.name, vehicles }));
    });
  });
}

/**
 * Outline of the solid of a vehicle: its body, and what stands out at a free end. Between coupled ones it is closed over the whole
 * width: whoever walks along a platform beside the train would fall into the gap there and not get out again.
 * @param {boolean[]} coupled before it along the track, behind it
 */
function outlineOf(v, coupled) {
  const { half, reach, halfX } = TRAINS[v.proto];
  const loose = v.proto.includes('_new') ? BELLOWS : BUFFERS;
  const [c, s] = [Math.cos(v.yaw), Math.sin(v.yaw)];
  const [front, back] = (v.turned ? coupled.toReversed() : coupled).map((there) => (there ? [[halfX, reach]] : [[halfX, half], [loose, reach]]));
  const ring = [...front.toReversed(), ...back.map(([x, z]) => [x, -z]), ...back.toReversed().map(([x, z]) => [-x, -z]), ...front.map(([x, z]) => [-x, z])];
  return ring.map(([x, z]) => [v.x + c * x + s * z, v.z - s * x + c * z]);
}

/** Vehicles by the tile in which their middle lies. */
const byTile = new WeakMap();
function standing(roads) {
  let tiles = byTile.get(roads);
  if (tiles) return tiles;
  byTile.set(roads, (tiles = new Map()));
  for (const { vehicles } of planTrains(roads)) vehicles.forEach((v, i) => {
    const key = tileKeyAt(v.x, v.z);
    const one = { ...v, ring: outlineOf(v, [i + 1 < vehicles.length, i > 0]) };
    if (tiles.has(key)) tiles.get(key).push(one);
    else tiles.set(key, [one]);
  });
  return tiles;
}

/**
 * @param {{key: string}} tile
 * @param {{tracks?: Array<{id: string, line: Array<[number, number]>, buffers?: boolean[], trains?: Array<[number, number]>}>, segments?: any[]}} roads
 * @param {(x: number, z: number) => number} [ground] height of the ground: see groundOf() in site.js
 */
export function trainsIn(tile, roads, ground = () => 0) {
  const out = { instances: [], colliders: [] };
  for (const { proto, x, z, yaw, tint, ring } of standing(roads).get(tile.key) ?? []) {
    const y = ground(x, z);
    out.instances.push({ proto, x, y, z, yaw, tint, src: 'modelled' });
    out.colliders.push(prism(ring, y + FOOT, y + TRAINS[proto].height, 'prop:train'));
  }
  return out;
}
