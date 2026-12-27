// Planning a ride over the whole town takes 40 to 250 ms: too long for one frame. The page has it done by a worker with the
// same planner; tests and the headless tester plan on the spot.

import { AccessPolicy, MODES, PURI_RESTRICTIONS, RoutePlanner, bindRestrictions } from '../mobility/index.js';
import { Path, SpeedProfile } from '../mobility/path.js';

/** Ground of the Puri restrictions, by rule id. @param {Array<{id: string, polygons: any[], src: string}>} zones zones.json */
export const bindingsOf = (zones) => Object.fromEntries(zones.map((z) => [z.id, { polygons: z.polygons, src: z.src }]));

/** @returns {{policy: AccessPolicy, planner: RoutePlanner}} */
export function createPlanner(roads, zones, events = []) {
  const { segments } = roads;
  const policy = new AccessPolicy({ segments, ...bindRestrictions(PURI_RESTRICTIONS, bindingsOf(zones), { events }) });
  return { policy, planner: new RoutePlanner({ segments, policy }) };
}

const keyOf = ({ mode, from, to }) => `${mode.id ?? mode} ${[from.x, from.z, from.yaw, to.x, to.z].map((v) => v.toFixed(2)).join(' ')}`;

/** What a worker needs to know, as plain data. */
export const requestOf = ({ mode, from, to }) => ({ mode: mode.id ?? mode, from: { x: from.x, z: from.z, yaw: from.yaw, ...(from.exit && { exit: from.exit }) }, to: { x: to.x, z: to.z } });

/** In the worker. */
export const answerTo = (planner, { mode, from, to }) => planner.plan({ mode: MODES[mode], from, to });

/** Structured cloning keeps the numbers of a plan but not its classes. */
export function revive(plan) {
  if (!plan.ok) return plan;
  return { ...plan, path: Object.assign(Object.create(Path.prototype), plan.path), speed: Object.assign(Object.create(SpeedProfile.prototype), plan.speed) };
}

/** Stands in for the planner: hands out what was planned beforehand, and plans short stops itself. */
export class RideDesk {
  /** @param {RoutePlanner} planner */
  constructor(planner) {
    this.planner = planner;
    this.ready = null;
  }

  /** @param {object} request {mode, from, to} as it will be asked for @param {object} plan */
  prepare(request, plan) {
    this.ready = { key: keyOf(request), plan: revive(plan) };
  }

  has(request) {
    return this.ready?.key === keyOf(request);
  }

  plan(request) {
    if (request.to && this.has(request)) return this.ready.plan;
    return this.planner.plan(request);
  }
}
