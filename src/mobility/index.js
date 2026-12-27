// Public surface of the mobility module.

import { AccessPolicy } from './access.js';
import { Mobility } from './mobility.js';
import { MAY_RUN, PURI_RESTRICTIONS, bindRestrictions } from './restrictions.js';
import { RoutePlanner } from './route_planner.js';
import { WalkerPort } from './walker_port.js';
import { WorldPort } from './world_port.js';

export { AccessPolicy, MAY_RUN, Mobility, PURI_RESTRICTIONS, RoutePlanner, WalkerPort, WorldPort, bindRestrictions };
export { cameraYaw, vehicleYaw } from './walker_port.js';
export { FOOT, MODES } from './modes.js';
export { RiddenBike } from './ridden_bike.js';
export { checkHost } from './ride_host.js';

/**
 * Wire everything up.
 * @param {object} parts
 * @param {object[]} parts.segments RoadSegment[] of data/world/roads.json
 * @param {Record<string, {polygons: any[], src: string}>} parts.bindings ground of the Puri restrictions, by rule id
 * @param {string[]} [parts.events] festival closures in force
 * @param {object} parts.collisionWorld native CollisionWorld
 * @param {import('../core/walker.js').Walker} parts.walker the native Walker itself
 * @param {import('./ride_host.js').RideHost} parts.host
 * @param {import('./restrictions.js').RestrictionRule[]} [parts.rules]
 */
export function createMobility({ segments, bindings, events = [], collisionWorld, walker, host, rules = PURI_RESTRICTIONS }) {
  const policy = new AccessPolicy({ segments, ...bindRestrictions(rules, bindings, { events }) });
  const planner = new RoutePlanner({ segments, policy });
  return new Mobility({ world: new WorldPort(collisionWorld), walker: new WalkerPort(walker), host, planner, policy });
}
