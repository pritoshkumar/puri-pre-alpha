// Travel modes. Every number is MODELLED for a plausible feel unless a comment names a source; none was measured in Puri.
// `evidence` refers to ids in docs/references/mobility_evidence.json. Units: metres, seconds, radians.

import { WORLD } from './native.js';

const kmh = (v) => v / 3.6;

/**
 * @typedef {'foot' | 'cycle' | 'cycle_rickshaw' | 'auto_rickshaw' | 'two_wheeler'} TravelClass what access rules talk about;
 *   battery rickshaws count as auto-rickshaws
 *
 * @typedef {object} VehicleMode
 * @property {string} id
 * @property {TravelClass} cls
 * @property {'passenger' | 'rider'} role passenger: traffic drives, the player sits. rider: the player steers and brakes.
 * @property {boolean} motor
 * @property {boolean} available
 * @property {string} label
 * @property {string[]} evidence
 * @property {{length: number, width: number, height: number}} body
 * @property {number} minWidth   free width a street must offer
 * @property {number} cruise     normal speed on an open street
 * @property {number} max
 * @property {number} accel
 * @property {number} brake      comfortable braking
 * @property {number} lateral    sideways acceleration accepted in bends
 * @property {{left: number, ahead: number, up: number, eye: number}} seat  place of the feet, and the eye height above it
 * @property {number} reach      how close to the boarding point one has to walk
 */

export const FOOT = Object.freeze({
  id: 'foot',
  cls: 'foot',
  label: 'On foot',
  paces: Object.freeze({ walk: WORLD.player.walkSpeed, brisk: WORLD.player.briskSpeed, run: WORLD.player.runSpeed }),
});

const passenger = (m) => Object.freeze({ role: 'passenger', available: true, reach: 1.5, ...m });
const rider = (m) => Object.freeze({ role: 'rider', available: true, reach: 1.2, ...m });

/** @type {Record<string, VehicleMode>} */
export const MODES = Object.freeze({
  cycle_rickshaw: passenger({
    id: 'cycle_rickshaw',
    cls: 'cycle_rickshaw',
    motor: false,
    label: 'Cycle rickshaw (pedalled)',
    evidence: ['RICK-CYCLE-GUIDES', 'RICK-CYCLE-TROLLEY-2020'],
    body: { length: 2.6, width: 1.1, height: 1.9 },
    minWidth: 1.9,
    cruise: kmh(10),
    max: kmh(13),
    accel: 0.35,
    brake: 1.4,
    lateral: 0.9,
    seat: { left: 0, ahead: -0.55, up: 0.75, eye: 0.85 },
  }),

  auto_rickshaw: passenger({
    id: 'auto_rickshaw',
    cls: 'auto_rickshaw',
    motor: true,
    label: 'Auto-rickshaw',
    evidence: ['AUTO-PURI', 'SPEED-2018'],
    body: { length: 2.7, width: 1.35, height: 1.8 },
    minWidth: 2.3,
    cruise: kmh(26),
    max: kmh(38), // the 2018 notification lists 50 km/h for three-wheelers; town traffic is slower
    accel: 1.1,
    brake: 2.2,
    lateral: 1.8,
    seat: { left: 0.2, ahead: -0.45, up: 0.4, eye: 0.85 },
  }),

  battery_rickshaw: passenger({
    id: 'battery_rickshaw',
    cls: 'auto_rickshaw',
    motor: true,
    label: 'Battery rickshaw',
    evidence: ['E-RICKSHAW-PURI'],
    body: { length: 2.79, width: 1, height: 1.76 },
    minWidth: 1.9,
    cruise: kmh(18),
    max: kmh(25), // the limit for e-rickshaws in the Central Motor Vehicles Rules
    accel: 0.7,
    brake: 1.8,
    lateral: 1.2,
    seat: { left: 0.22, ahead: -0.65, up: 0.4, eye: 0.85 },
  }),

  bicycle: rider({
    id: 'bicycle',
    cls: 'cycle',
    motor: false,
    label: 'Bicycle',
    evidence: ['BICYCLE-GUIDES'],
    body: { length: 1.75, width: 0.6, height: 1.05 },
    minWidth: 1.2,
    cruise: kmh(15),
    max: kmh(24), // only while sprinting
    accel: 0.8,
    brake: 3.0,
    lateral: 2.5,
    seat: { left: 0, ahead: -0.05, up: 0.05, eye: 1.62 },
    handling: { wheelbase: 1.05, maxSteer: 0.7, steerRate: 2.6, coast: 0.25 },
  }),

  scooter: rider({
    id: 'scooter',
    cls: 'two_wheeler',
    motor: true,
    label: 'Scooter',
    evidence: ['TWO-WHEELER-RENTAL', 'SPEED-2018'],
    body: { length: 1.8, width: 0.7, height: 1.15 },
    minWidth: 1.4,
    cruise: kmh(38),
    max: kmh(38),
    accel: 1.9,
    brake: 4.5,
    lateral: 3.2,
    seat: { left: 0, ahead: -0.06, up: 0.1, eye: 1.43 },
    handling: { wheelbase: 1.25, maxSteer: 0.6, steerRate: 1.9, coast: 0.5 },
  }),

  motorcycle: rider({
    id: 'motorcycle',
    cls: 'two_wheeler',
    motor: true,
    label: 'Motorcycle',
    evidence: ['TWO-WHEELER-RENTAL', 'SPEED-2018'],
    body: { length: 2.05, width: 0.78, height: 1.1 },
    minWidth: 1.5,
    cruise: kmh(45),
    max: kmh(45),
    accel: 2.6,
    brake: 5.5,
    lateral: 3.6,
    seat: { left: 0, ahead: -0.02, up: 0.1, eye: 1.46 },
    handling: { wheelbase: 1.32, maxSteer: 0.5, steerRate: 1.6, coast: 0.6 },
  }),

  // Listed so that a request for it gets an honest answer instead of silence. See evidence RICK-HAND-*.
  hand_pulled_rickshaw: Object.freeze({
    id: 'hand_pulled_rickshaw',
    cls: 'cycle_rickshaw',
    role: 'passenger',
    motor: false,
    available: false,
    label: 'Hand-pulled rickshaw',
    evidence: ['RICK-HAND-PURI', 'RICK-HAND-SC-2025'],
    unavailableBecause: 'No contemporary public evidence of hand-pulled passenger rickshaws in Puri was found. The pedalled cycle rickshaw is offered instead.',
  }),
});

/** Speed caps in m/s by street class: MODELLED town speeds, not posted limits. */
export const STREET_CAP = Object.freeze({
  trunk: kmh(45), primary: kmh(45), secondary: kmh(40), tertiary: kmh(35), unclassified: kmh(30), road: kmh(25),
  residential: kmh(22), living_street: kmh(12), service: kmh(15), track: kmh(15), pedestrian: kmh(8), cycleway: kmh(18),
});

/** Share of the normal speed on a surface; anything not listed counts as 1. */
export const SURFACE_FACTOR = Object.freeze({ stone_paving: 0.7, paver: 0.85, earth: 0.6, sand: 0.3 });

export function streetCap(seg, mode) {
  const cap = Math.min(STREET_CAP[seg.cls] ?? kmh(20), mode.max);
  return cap * (SURFACE_FACTOR[seg.surface] ?? 1);
}
