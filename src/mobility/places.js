// Where a person may get off and where a two-wheeler may be left.

import { WORLD, closestOnLine, lineLength } from './native.js';
import { forwardOf, leftOf, toWorld } from './frame.js';

/** MODELLED distances in metres and times in seconds. */
const BODY_GAP = 0.12;
const KERB_REACH = 1.5; // getting off on the carriageway is fine only this close to its edge
const THREAT_HORIZON = 3;
const WALK_PAST = 1.2; // free width a parked vehicle must leave for people
const PARK_EDGE = 1.0;
const PARK_JUNCTION = 5; // from the edge of a crossing street

/**
 * Closest approach of a moving vehicle to a point within the next seconds.
 * @param {{x: number, z: number, yaw: number, speed: number}} v
 */
export function approach(v, x, z, horizon = THREAT_HORIZON) {
  const [fx, fz] = forwardOf(v.yaw);
  const along = Math.max(0, Math.min(v.speed * horizon, (x - v.x) * fx + (z - v.z) * fz));
  return Math.hypot(x - v.x - fx * along, z - v.z - fz * along);
}

const inWay = (v, x, z) => v.speed > 0.3 && approach(v, x, z) < (v.width ?? 1.6) / 2 + WORLD.player.radius + 0.4;

/** Does the carriageway end, or a wall begin, within reach in this direction? */
function edgeWithin(world, x, y, z, dx, dz, reach) {
  for (let d = 0.25; d <= reach + 1e-9; d += 0.25) {
    const surface = world.surfaceAt(x + dx * d, z + dz * d);
    if (surface === null || surface.kind !== 'roadway') return true;
  }
  return world.free(x, y, z, dx, dz, reach) < reach;
}

/**
 * Best place to get off a standing vehicle: left first (traffic keeps left, so that is the kerb side); right only onto
 * ground that is not carriageway.
 * @param {object} input
 * @param {import('./world_port.js').WorldPort} input.world
 * @param {{x: number, y: number, z: number, yaw: number}} input.pose vehicle, y = ground under it
 * @param {import('./modes.js').VehicleMode} input.mode
 * @param {string} input.ownTag collider tag of the vehicle itself
 * @param {Array<{x: number, z: number, yaw: number, speed: number, width?: number}>} [input.traffic]
 * @returns {{ok: true, x: number, y: number, z: number, side: 'left' | 'right'} | {ok: false, reason: string, tried: Record<string, number>}}
 */
export function findExit({ world, pose, mode, ownTag, traffic = [] }) {
  const tried = {};
  const reject = (reason) => (tried[reason] = (tried[reason] ?? 0) + 1);
  const near = mode.body.width / 2 + WORLD.player.radius + BODY_GAP;
  const [lx, lz] = leftOf(pose.yaw);
  for (const side of [1, -1]) {
    for (const extra of [0, 0.2, 0.4, 0.7]) {
      for (const shift of [0, 0.4, -0.4, 0.9, -0.9]) {
        const ahead = mode.seat.ahead + shift;
        const [x, z] = toWorld(pose, side * (near + extra), ahead);
        const surface = world.surfaceAt(x, z);
        if (surface?.kind === 'water' || surface?.kind === 'rail') reject(surface.kind);
        else {
          const y = world.standAt(x, z, pose.y);
          if (y === null) reject('no-room');
          else if (Math.abs(y - pose.y) > WORLD.player.stepUp) reject('height');
          else if (surface?.kind === 'roadway' && (side < 0 || !edgeWithin(world, x, y, z, lx, lz, KERB_REACH))) reject('open-traffic');
          else if (traffic.some((v) => inWay(v, x, z))) reject('vehicle-approaching');
          else {
            const [sx, sz] = toWorld(pose, side * 0.05, ahead);
            if (!world.clearWay({ x: sx, y: pose.y, z: sz }, { x, y, z }, ownTag)) reject('way-blocked');
            else return { ok: true, x, y, z, side: side > 0 ? 'left' : 'right' };
          }
        }
      }
    }
  }
  const reason = Object.keys(tried).sort((a, b) => tried[b] - tried[a])[0];
  return { ok: false, reason: tried['vehicle-approaching'] ? 'vehicle-approaching' : reason, tried };
}

/** Place beside a vehicle from which one gets on: its left side, level with the seat. */
export function boardingPoint(pose, mode) {
  const [x, z] = toWorld(pose, mode.body.width / 2 + WORLD.player.radius + BODY_GAP, mode.seat.ahead);
  return { x, z };
}

/**
 * May a two-wheeler be left standing here?
 * @param {object} input
 * @param {boolean} [input.ridden] it stands here already, with its rider: whatever may have come to touch it, that is no reason
 *   to keep the rider on it
 * @returns {{ok: boolean, reason: string | null}}
 */
export function checkParking({ world, policy, pose, mode, ridden = false }) {
  const no = (reason) => ({ ok: false, reason });
  if (!policy.ready) return no('restriction-data-missing');
  if (policy.zoneUnder(pose, mode)) return no('restricted-zone');
  const hw = mode.body.width / 2;
  const hl = mode.body.length / 2;
  let roadway = null;
  for (const [left, ahead] of [[0, 0], [hw, hl], [-hw, hl], [hw, -hl], [-hw, -hl]]) {
    const [x, z] = toWorld(pose, left, ahead);
    const y = world.groundY(x, z);
    if (y === null) return no('ground-not-loaded');
    if (Math.abs(y - pose.y) > 0.25) return no('uneven');
    const surface = world.surfaceAt(x, z);
    if (surface?.kind === 'roadway') roadway = surface;
    else if (surface?.kind !== 'earth') return no('surface');
  }
  if (!ridden && world.bodyHits(pose, pose.y, mode)) return no('no-room');
  const [lx, lz] = leftOf(pose.yaw);
  if (roadway) {
    const [ax, az] = toWorld(pose, hw, 0);
    const [bx, bz] = toWorld(pose, -hw, 0);
    if (!edgeWithin(world, ax, pose.y, az, lx, lz, PARK_EDGE) && !edgeWithin(world, bx, pose.y, bz, -lx, -lz, PARK_EDGE)) return no('in-the-carriageway');
    if (roadway.seg === null) return no('junction');
    const seg = policy.segments.get(roadway.seg);
    if (seg) {
      const along = closestOnLine(pose.x, pose.z, seg.line).along;
      for (const [node, d] of [[seg.n0, along], [seg.n1, lineLength(seg.line) - along]]) {
        if (policy.isJunction(node) && d - hl < policy.crossing(node, seg) + PARK_JUNCTION) return no('junction');
      }
    }
  }
  const [sx, sz] = toWorld(pose, hw, 0);
  const [tx, tz] = toWorld(pose, -hw, 0);
  if (Math.max(world.free(sx, pose.y, sz, lx, lz, 3), world.free(tx, pose.y, tz, -lx, -lz, 3)) < WALK_PAST) return no('blocks-the-way');
  return { ok: true, reason: null };
}
