// What each vehicle type is: size, wheels, seats, performance, paint. Generic types, not products.
//
// Sizes follow the sources listed in docs/references/traffic.md; everything else (performance, paint, seats) is MODELLED.
// Those that the player can use match what src/mobility/modes.js says of them: length, width and height within 0.12 m, the
// wheelbase within 5 cm, and a seat where it puts the player.
// Units: metres, seconds, radians. Vehicle frame: origin on the ground under the middle of the body, +z ahead, +x LEFT.

const kmh = (v) => v / 3.6;

/**
 * @typedef {object} Seat
 * @property {string} id
 * @property {'driver' | 'passenger'} role
 * @property {[number, number, number]} at   where the hips rest: middle of the cushion surface, or of the saddle
 * @property {number} yaw                    facing, relative to the vehicle (pi = backwards)
 * @property {string} posture                'bars' (hands on handlebars, feet on a floor), 'cycle' (feet on pedals), 'ride'
 *   (astride, feet on pegs), 'wheel' (car seat, steering wheel), 'bench' (passenger), 'pillion', 'push' (walking behind)
 * @property {[number, number, number][]} [hands] left, right: palm positions
 * @property {[number, number, number][]} [feet]  left, right: ball of the foot; for 'cycle' the centre line of the pedals
 * @property {number} [torso]                forward inclination of the back
 *
 * @typedef {object} VehicleSpec
 * @property {string} label
 * @property {boolean} motor
 * @property {number} length @property {number} width without mirrors @property {number} height
 * @property {number} axleFront @property {number} axleRear z of the axles
 * @property {number} wheelFront @property {number} wheelRear tyre radius
 * @property {number} span      width that traffic keeps free: the body with mirrors
 * @property {number} turning   smallest radius of the path of the middle of the body
 * @property {boolean} leans    two-wheeler
 * @property {number} cruise @property {number} accel @property {number} brake comfortable @property {number} headway
 * @property {number} gap       distance kept to a standing vehicle in front
 * @property {number} street    least width of a street that this type uses in mixed two-way traffic
 * @property {Array<[number, number]>} tints  [0xRRGGBB, weight] for material car_paint
 * @property {{pivot: [number, number, number], axis: [number, number, number]}} [steering]  steering head of everything with
 *   handlebars: the bars and the hands on them, the fork and the front wheel turn about this axis; positive to the left
 * @property {Seat[]} seats
 */

/** @type {Record<string, VehicleSpec>} */
export const SPECS = {
  auto_rickshaw: {
    label: 'Auto-rickshaw', motor: true,
    length: 2.7, width: 1.35, height: 1.78, axleFront: 1.06, axleRear: -0.92, wheelFront: 0.21, wheelRear: 0.21,
    span: 1.42, turning: 2.9, leans: false,
    cruise: kmh(26), accel: 1.1, brake: 2.0, headway: 1.1, gap: 1.0, street: 3.6,
    tints: [[0xe8b21c, 8], [0x1f7a45, 2], [0x1c5d9c, 1]],
    steering: { pivot: [0, 0.5, 0.98], axis: [0, 0.94, -0.342] },
    seats: [
      { id: 'driver', role: 'driver', at: [0, 0.7, 0.13], yaw: 0, posture: 'bars', hands: [[0.27, 0.99, 0.6], [-0.27, 0.99, 0.6]], feet: [[0.17, 0.38, 0.62], [-0.17, 0.38, 0.62]], torso: 0.1 },
      { id: 'left', role: 'passenger', at: [0.27, 0.66, -0.74], yaw: 0, posture: 'bench', feet: [[0.36, 0.35, -0.3], [0.18, 0.35, -0.3]], torso: -0.12 },
      { id: 'right', role: 'passenger', at: [-0.27, 0.66, -0.74], yaw: 0, posture: 'bench', feet: [[-0.18, 0.35, -0.3], [-0.36, 0.35, -0.3]], torso: -0.12 },
    ],
  },
  battery_rickshaw: {
    label: 'Battery rickshaw', motor: true,
    length: 2.79, width: 0.99, height: 1.76, axleFront: 1.11, axleRear: -0.92, wheelFront: 0.234, wheelRear: 0.234,
    span: 1.08, turning: 3.0, leans: false,
    cruise: kmh(18), accel: 0.7, brake: 1.6, headway: 1.2, gap: 0.9, street: 3.0,
    tints: [[0xb3231f, 4], [0x1d4f9a, 3], [0x1f7a45, 2], [0xe3e5e6, 2], [0xd9a316, 1]],
    steering: { pivot: [0, 0.55, 1.05], axis: [0, 0.95, -0.312] },
    seats: [
      { id: 'driver', role: 'driver', at: [0, 0.73, 0.4], yaw: 0, posture: 'bars', hands: [[0.27, 1.0, 0.82], [-0.27, 1.0, 0.82]], feet: [[0.16, 0.4, 0.88], [-0.16, 0.4, 0.88]], torso: 0.08 },
      { id: 'front_left', role: 'passenger', at: [0.22, 0.7, -0.12], yaw: Math.PI, posture: 'bench', feet: [[0.14, 0.38, -0.5], [0.3, 0.38, -0.5]], torso: -0.08 },
      { id: 'front_right', role: 'passenger', at: [-0.22, 0.7, -0.12], yaw: Math.PI, posture: 'bench', feet: [[-0.3, 0.38, -0.5], [-0.14, 0.38, -0.5]], torso: -0.08 },
      { id: 'rear_left', role: 'passenger', at: [0.22, 0.7, -1.02], yaw: 0, posture: 'bench', feet: [[0.3, 0.38, -0.62], [0.14, 0.38, -0.62]], torso: -0.1 },
      { id: 'rear_right', role: 'passenger', at: [-0.22, 0.7, -1.02], yaw: 0, posture: 'bench', feet: [[-0.14, 0.38, -0.62], [-0.3, 0.38, -0.62]], torso: -0.1 },
    ],
  },
  cycle_rickshaw: {
    label: 'Cycle rickshaw', motor: false,
    length: 2.6, width: 1.12, height: 1.92, axleFront: 0.92, axleRear: -0.83, wheelFront: 0.356, wheelRear: 0.356,
    span: 1.16, turning: 2.2, leans: false,
    cruise: kmh(9.5), accel: 0.35, brake: 1.3, headway: 1.1, gap: 0.8, street: 2.8,
    tints: [[0xb8252a, 4], [0x1d5aa0, 3], [0x1f7a45, 2], [0xd9a316, 1]],
    steering: { pivot: [0, 0.8, 0.72], axis: [0, 0.93, -0.367] },
    seats: [
      { id: 'driver', role: 'driver', at: [0, 0.98, 0.1], yaw: 0, posture: 'cycle', hands: [[0.26, 1.04, 0.56], [-0.26, 1.04, 0.56]], feet: [[0.1, 0.3, 0.3], [-0.1, 0.3, 0.3]], torso: 0.3 },
      { id: 'left', role: 'passenger', at: [0.2, 0.86, -0.72], yaw: 0, posture: 'bench', feet: [[0.28, 0.47, -0.27], [0.12, 0.47, -0.27]], torso: -0.1 },
      { id: 'right', role: 'passenger', at: [-0.2, 0.86, -0.72], yaw: 0, posture: 'bench', feet: [[-0.12, 0.47, -0.27], [-0.28, 0.47, -0.27]], torso: -0.1 },
    ],
  },
  bicycle: {
    label: 'Bicycle', motor: false,
    length: 1.79, width: 0.6, height: 1.06, axleFront: 0.525, axleRear: -0.525, wheelFront: 0.356, wheelRear: 0.356,
    span: 0.66, turning: 1.7, leans: true,
    cruise: kmh(12), accel: 0.5, brake: 1.8, headway: 0.9, gap: 0.6, street: 1.8,
    tints: [[0x1b1c1e, 6], [0x6b1f1f, 2], [0x1d3f6b, 2], [0x1f5a3a, 1]],
    steering: { pivot: [0, 0.78, 0.33], axis: [0, 0.927, -0.375] },
    seats: [
      { id: 'driver', role: 'driver', at: [0, 0.93, -0.27], yaw: 0, posture: 'cycle', hands: [[0.25, 1.0, 0.17], [-0.25, 1.0, 0.17]], feet: [[0.1, 0.29, -0.07], [-0.1, 0.29, -0.07]], torso: 0.2 },
    ],
  },
  motorcycle: {
    label: 'Motorcycle', motor: true,
    length: 2.05, width: 0.76, height: 1.1, axleFront: 0.69, axleRear: -0.61, wheelFront: 0.305, wheelRear: 0.305,
    span: 0.8, turning: 2.1, leans: true,
    cruise: kmh(32), accel: 1.6, brake: 2.6, headway: 0.9, gap: 0.6, street: 1.8,
    tints: [[0x17181a, 3], [0x8e1b1e, 2], [0x1b3f86, 1], [0x5b6066, 1], [0x2c2c2c, 2], [0x74302d, 1], [0x3a4f74, 1], [0x6b6c6a, 1]],
    steering: { pivot: [0, 0.82, 0.42], axis: [0, 0.899, -0.438] },
    seats: [
      { id: 'driver', role: 'driver', at: [0, 0.79, -0.12], yaw: 0, posture: 'ride', hands: [[0.31, 1.0, 0.33], [-0.31, 1.0, 0.33]], feet: [[0.17, 0.33, 0.1], [-0.17, 0.33, 0.1]], torso: 0.12 },
      { id: 'pillion', role: 'passenger', at: [0, 0.82, -0.45], yaw: 0, posture: 'pillion', feet: [[0.19, 0.38, -0.3], [-0.19, 0.38, -0.3]], torso: 0.08 },
    ],
  },
  scooter: {
    label: 'Scooter', motor: true,
    length: 1.83, width: 0.69, height: 1.16, axleFront: 0.65, axleRear: -0.61, wheelFront: 0.233, wheelRear: 0.217,
    span: 0.76, turning: 1.9, leans: true,
    cruise: kmh(29), accel: 1.4, brake: 2.6, headway: 0.9, gap: 0.6, street: 1.8,
    tints: [[0xd8dadb, 2], [0x232427, 2], [0x7d1a20, 1], [0x24507f, 1], [0x8a8f94, 1], [0xbfbcb1, 2], [0x3a3a3a, 1], [0x6c3434, 1], [0x446079, 1], [0x86867f, 1]],
    steering: { pivot: [0, 0.72, 0.46], axis: [0, 0.891, -0.454] },
    seats: [
      { id: 'driver', role: 'driver', at: [0, 0.765, -0.2], yaw: 0, posture: 'bars', hands: [[0.28, 0.98, 0.29], [-0.28, 0.98, 0.29]], feet: [[0.11, 0.3, 0.26], [-0.11, 0.3, 0.26]], torso: 0.05 },
      { id: 'pillion', role: 'passenger', at: [0, 0.79, -0.5], yaw: 0, posture: 'pillion', feet: [[0.2, 0.36, -0.36], [-0.2, 0.36, -0.36]], torso: 0.05 },
    ],
  },
  hatchback: {
    label: 'Small hatchback', motor: true,
    length: 3.64, width: 1.6, height: 1.55, axleFront: 1.11, axleRear: -1.28, wheelFront: 0.285, wheelRear: 0.285,
    span: 1.8, turning: 4.5, leans: false,
    cruise: kmh(30), accel: 1.3, brake: 2.3, headway: 1.3, gap: 1.3, street: 5.0,
    tints: [[0xeceeee, 6], [0xb9bdc0, 4], [0x8d1c20, 2], [0x27476f, 2], [0x4b4f53, 2]],
    seats: [
      { id: 'driver', role: 'driver', at: [-0.35, 0.52, -0.02], yaw: 0, posture: 'wheel', hands: [[-0.21, 0.88, 0.36], [-0.49, 0.88, 0.36]], feet: [[-0.25, 0.3, 0.72], [-0.42, 0.3, 0.72]], torso: -0.35 },
    ],
  },
  saloon: {
    label: 'Compact saloon', motor: true,
    length: 3.995, width: 1.735, height: 1.525, axleFront: 1.24, axleRear: -1.21, wheelFront: 0.31, wheelRear: 0.31,
    span: 1.92, turning: 4.8, leans: false,
    cruise: kmh(30), accel: 1.3, brake: 2.3, headway: 1.3, gap: 1.4, street: 5.0,
    tints: [[0xeef0f0, 8], [0xbabec1, 3], [0x3a3d41, 2], [0x5a2427, 1], [0x2b4a72, 1]],
    seats: [
      { id: 'driver', role: 'driver', at: [-0.37, 0.5, 0.02], yaw: 0, posture: 'wheel', hands: [[-0.23, 0.86, 0.42], [-0.51, 0.86, 0.42]], feet: [[-0.27, 0.28, 0.78], [-0.44, 0.28, 0.78]], torso: -0.35 },
    ],
  },
  jeep: {
    label: 'Utility vehicle', motor: true,
    length: 3.995, width: 1.745, height: 1.88, axleFront: 1.375, axleRear: -1.305, wheelFront: 0.352, wheelRear: 0.352,
    span: 1.95, turning: 5.4, leans: false,
    cruise: kmh(30), accel: 1.2, brake: 2.2, headway: 1.4, gap: 1.5, street: 5.2,
    tints: [[0xeceeee, 6], [0xb5b9bc, 3], [0x54585c, 2], [0x6d2a24, 1]],
    seats: [
      { id: 'driver', role: 'driver', at: [-0.38, 0.82, 0.16], yaw: 0, posture: 'wheel', hands: [[-0.24, 1.14, 0.56], [-0.52, 1.14, 0.56]], feet: [[-0.28, 0.55, 0.86], [-0.46, 0.55, 0.86]], torso: -0.2 },
    ],
  },
  minibus: {
    label: 'Tourist minibus', motor: true,
    length: 5.5, width: 1.95, height: 2.5, axleFront: 1.83, axleRear: -1.52, wheelFront: 0.352, wheelRear: 0.352,
    span: 2.2, turning: 6.2, leans: false,
    cruise: kmh(27), accel: 0.8, brake: 1.8, headway: 1.6, gap: 1.6, street: 6.0,
    tints: [[0xf1f2f1, 8], [0xc9ccce, 1], [0xe7dfc8, 1]],
    seats: [
      { id: 'driver', role: 'driver', at: [-0.48, 1.0, 1.42], yaw: 0, posture: 'wheel', hands: [[-0.32, 1.33, 1.82], [-0.64, 1.33, 1.82]], feet: [[-0.38, 0.68, 2.08], [-0.58, 0.68, 2.08]], torso: -0.1 },
    ],
  },
  goods_carrier: {
    label: 'Small goods carrier', motor: true,
    length: 3.8, width: 1.5, height: 1.845, axleFront: 1.2, axleRear: -0.9, wheelFront: 0.27, wheelRear: 0.27,
    span: 1.68, turning: 4.3, leans: false,
    cruise: kmh(27), accel: 0.9, brake: 2.0, headway: 1.4, gap: 1.3, street: 4.6,
    tints: [[0xeceeec, 6], [0xd7b13a, 2], [0x2c5b8c, 1]],
    seats: [
      { id: 'driver', role: 'driver', at: [-0.33, 0.84, 0.6], yaw: 0, posture: 'wheel', hands: [[-0.19, 1.13, 0.98], [-0.47, 1.13, 0.98]], feet: [[-0.23, 0.5, 1.2], [-0.42, 0.5, 1.2]], torso: -0.08 },
    ],
  },
  hand_cart: {
    label: 'Hand cart', motor: false, // 2.07 m of cart and the person who pushes it
    length: 2.9, width: 1.08, height: 0.98, axleFront: 1.0, axleRear: -0.12, wheelFront: 0.3, wheelRear: 0.3,
    span: 1.12, turning: 2.0, leans: false,
    cruise: 0.95, accel: 0.4, brake: 1.0, headway: 1.0, gap: 0.8, street: 2.8,
    tints: [[0x2d6a8f, 3], [0x8a3b2a, 2], [0x3b7a4b, 2], [0xc79a35, 1]],
    seats: [
      { id: 'driver', role: 'driver', at: [0, 0.88, -1.08], yaw: 0, posture: 'push', hands: [[0.26, 0.95, -0.64], [-0.26, 0.95, -0.64]], feet: [[0.1, 0, -1.08], [-0.1, 0, -1.08]], torso: 0.2 },
    ],
  },
};

for (const [name, s] of Object.entries(SPECS)) {
  Object.assign(s, { name, wheelbase: s.axleFront - s.axleRear });
  Object.freeze(s);
}
Object.freeze(SPECS);

/** Type codes used in the typed arrays: index into this list. */
export const VEHICLE_TYPES = Object.freeze(Object.keys(SPECS));

/** Outline seen from above, for colliders: at most 8 corners, facing +z, a little inside the mirrors. */
const OUTLINES = {
  auto_rickshaw: [[0.24, 1.35], [0.52, 0.72], [0.66, 0.1], [0.66, -1.24], [0.55, -1.35]],
  battery_rickshaw: [[0.2, 1.39], [0.46, 0.95], [0.495, 0.6], [0.495, -1.33], [0.42, -1.395]],
  cycle_rickshaw: [[0.09, 1.3], [0.3, 0.55], [0.3, -0.02], [0.56, -0.42], [0.56, -1.24]],
  bicycle: [[0.05, 0.89], [0.28, 0.24], [0.28, 0.02], [0.135, -0.5], [0.05, -0.895]],
  motorcycle: [[0.07, 1.025], [0.36, 0.42], [0.36, 0.2], [0.2, -0.55], [0.1, -1.025]],
  scooter: [[0.1, 0.915], [0.33, 0.4], [0.33, 0.18], [0.24, -0.6], [0.1, -0.915]],
  hatchback: [[0.55, 1.82], [0.77, 1.5], [0.8, 1.0], [0.8, -1.5], [0.66, -1.82]],
  saloon: [[0.58, 1.9975], [0.83, 1.64], [0.8675, 1.1], [0.8675, -1.5], [0.68, -1.9975]],
  jeep: [[0.7, 1.9975], [0.84, 1.8], [0.8725, 1.4], [0.8725, -1.8], [0.8, -1.9975]],
  minibus: [[0.68, 2.75], [0.9, 2.4], [0.975, 1.9], [0.975, -2.6], [0.86, -2.75]],
  goods_carrier: [[0.5, 1.9], [0.7, 1.6], [0.75, 1.2], [0.75, -1.88], [0.74, -1.9]],
  hand_cart: [[0.54, 1.44], [0.54, -0.4], [0.3, -0.66]],
};

/** Convex outline of a type in its own frame, positive winding as in polygon.js, at most 8 corners. */
export function outlineOf(name) {
  const half = OUTLINES[name];
  // The mirror image closes the ring; for five corners per side drop the least telling one to stay within 8.
  const side = half.length > 4 ? half.filter((_, i) => i !== 2) : half;
  return [...side.map(([x, z]) => [-x, z]), ...side.slice().reverse()].reverse();
}

/** Speed caps by street class in m/s: MODELLED, the same as in the mobility module. */
export const STREET_SPEED = Object.freeze({
  motorway: kmh(60), trunk: kmh(45), primary: kmh(45), secondary: kmh(40), tertiary: kmh(35), unclassified: kmh(30), road: kmh(25),
  residential: kmh(22), living_street: kmh(12), service: kmh(15), track: kmh(15), pedestrian: kmh(8),
});
export const SURFACE_FACTOR = Object.freeze({ stone_paving: 0.7, paver: 0.85, earth: 0.6, sand: 0.3 });

/**
 * MODELLED share of each type on ordinary days. grand: Grand Road; main: other streets from trunk to tertiary; town: smaller ones.
 * No source gives counts for Puri; see docs/references/traffic.md.
 */
export const MIX = Object.freeze({
  grand: Object.freeze({ cycle_rickshaw: 20, battery_rickshaw: 19, motorcycle: 24, scooter: 14, bicycle: 8, auto_rickshaw: 9, hatchback: 1.6, saloon: 1.2, jeep: 1, minibus: 0.3, goods_carrier: 1, hand_cart: 1.2 }),
  main: Object.freeze({ motorcycle: 30, scooter: 17, auto_rickshaw: 15, battery_rickshaw: 13, bicycle: 6, cycle_rickshaw: 5, hatchback: 5, saloon: 4, jeep: 3, minibus: 1.5, goods_carrier: 2.5, hand_cart: 0.5 }),
  town: Object.freeze({ motorcycle: 32, scooter: 20, auto_rickshaw: 8, battery_rickshaw: 12, bicycle: 13, cycle_rickshaw: 6, hatchback: 4, saloon: 2, jeep: 1, minibus: 0.2, goods_carrier: 2, hand_cart: 1 }),
});
