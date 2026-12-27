// Contract between mobility and native traffic for passenger rides. Traffic owns the vehicles: their models, colliders,
// motion, and giving way to others. Mobility owns the player: who may board, where the ride may go, where one gets off.
//
// There is deliberately no implementation here. tests/support/synthetic_host.mjs is a stand-in for tests only.

/**
 * @typedef {object} HostVehicle
 * @property {string} id           its collider must carry the tag `vehicle:<id>`
 * @property {string} mode         id in MODES
 * @property {number} x            centre of the body
 * @property {number} y            ground under it
 * @property {number} z
 * @property {number} yaw          as in frame.js: 0 faces +z, growing to the left
 * @property {number} speed        m/s
 * @property {boolean} forHire     may be boarded: standing by and without passenger
 * @property {'idle' | 'held' | 'driving' | 'blocked' | 'arrived'} phase
 *   held: waits for this player and does not move. blocked: a ride is under way but something is in front.
 *   arrived: standing at the end of the plan.
 * @property {string | null} [blockedBy]
 * @property {{x: number, z: number, yaw: number} | null} [exit] it waits in a bay off the street: where its way out joins the
 *   lane. A plan begins there, and the host drives the way out by itself first
 */

/**
 * @typedef {object} RideHost
 * @property {(x: number, z: number, radius: number) => HostVehicle[]} vehiclesNear every vehicle, hireable or not
 * @property {(id: string) => HostVehicle | null} state null when the vehicle no longer exists. While held or ridden it
 *   must never be recycled, moved to another place, or thinned out by level of detail.
 * @property {(id: string) => boolean} hold keep it standing for the player; false when it is not available.
 *   Also called on a vehicle the player rides in and that stands still: it ends the ride so that the player can get off.
 * @property {(id: string) => void} release give it back to traffic
 * @property {(id: string, plan: object) => boolean} start drive `plan.path` from its beginning to its end, continuously,
 *   no faster than `plan.speed.at(s)`, giving way at `plan.yields`, stopping for whatever is in front. The profile falls
 *   to zero at the very end, so the phase becomes 'arrived' within 0.3 m of it. Called again during a ride it replaces
 *   the plan; the new path begins where the vehicle is and its speed carries over.
 */

const METHODS = ['vehiclesNear', 'state', 'hold', 'release', 'start'];

/** Problems as strings; empty when the object offers the whole contract. */
export const checkHost = (host) => METHODS.filter((m) => typeof host?.[m] !== 'function').map((m) => `ride host lacks ${m}()`);
