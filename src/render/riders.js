// Who sits on the vehicles: drivers, pullers and passengers. Their hands hold the bar and their feet turn the pedals, solved
// anew from the state of the vehicle (src/people/ride.js). That costs some 50 microseconds each, so far riders get it less
// often, and never more than a few in one frame.

import { CAST, CHARACTERS } from '../people/cast.js';
import { skinMatrices } from '../people/drape.js';
import { ridePose, seatMatrix } from '../people/ride.js';
import { riderFor } from '../people/riders.js';
import { JOINT_COUNT, Pose, RIGS } from '../people/skeleton.js';
import { compose } from './vehicles.js';

/** Metres up to which a rider is posed in every frame, every third, and otherwise every twelfth. */
const EVERY = [[22, 1], [60, 3], [Infinity, 12]];
/** Poses solved in one frame when all is well. */
const MOST = 14;
/** Seconds in which feet go from the pedals or boards to the ground and back. */
const SETTLE = 0.4;

export class Riders {
  /** @param {Record<string, any>} specs SPECS of the traffic module */
  constructor(specs) {
    this.specs = specs;
    /** Last pose of every seat, by slot of the vehicle * 16 + seat. @type {Map<number, any>} */
    this.kept = new Map();
    /** How far a vehicle has come to rest for those who sit on it, 0..1, and when that was. @type {Map<number, {still: number, time: number}>} */
    this.rest = new Map();
    this.poses = new Map();
    this.world = new Float64Array(12);
    this.frame = 0;
    this.solved = 0;
    /** Grows when more riders are near than can be posed in every frame. */
    this.load = 1;
    /** Greatest distance by which a hand or foot missed its place, for tests. */
    this.short = 0;
  }

  begin() {
    this.frame++;
    this.load = Math.max(1, Math.ceil((this.load * this.solved) / MOST));
    this.solved = 0;
  }

  #seat(key, type, seat, look, crew) {
    let c = this.kept.get(key);
    if (c?.look === look && c.type === type && c.crew === crew) return c;
    const who = riderFor(type, seat, look, crew);
    const { rig } = CAST[CHARACTERS[who.character]];
    if (!this.poses.has(rig)) this.poses.set(rig, new Pose(RIGS[rig]));
    c = { look, type, crew, who, pose: this.poses.get(rig), matrices: c?.matrices ?? new Float32Array(JOINT_COUNT * 12), place: new Float64Array(12), fresh: false };
    seatMatrix(this.specs[type].seats[seat], false, c.place);
    this.kept.set(key, c);
    return c;
  }

  /** Feet do not jump to the ground when a vehicle stops. */
  #still(slot, target, time) {
    let r = this.rest.get(slot);
    if (!r) this.rest.set(slot, (r = { still: target, time }));
    const most = Math.abs(time - r.time) / SETTLE;
    r.still += Math.min(most, Math.max(-most, target - r.still));
    r.time = time;
    return r.still;
  }

  /**
   * Everybody on one vehicle.
   * @param {import('./people.js').People} people
   * @param {object} v
   * @param {number} v.slot @param {string} v.type @param {number} v.crew bit per seat @param {number} v.look
   * @param {ArrayLike<number>} v.root world matrix of the vehicle @param {any} v.state see Traffic.stateOf()
   * @param {number} v.lean @param {number} v.time seconds @param {number} v.distance
   */
  draw(people, { slot, type, crew, look, root, state, lean, time, distance }) {
    const { specs, world } = this;
    const { seats } = specs[type];
    const every = EVERY.find(([d]) => distance < d)[1] * this.load;
    const still = this.#still(slot, state.still ?? 0, time);
    for (let seat = 0; seat < seats.length; seat++) {
      if (!(crew & (1 << seat))) continue;
      const key = slot * 16 + seat;
      const c = this.#seat(key, type, seat, look, crew);
      if (!c.fresh || (this.frame + key) % every === 0) {
        // Everybody breathes and looks about in his own time.
        const phase = (time / 9 + ((look * 7919 + seat * 104729) % 997) / 997) % 1;
        const { short, sideways } = ridePose(c.pose, type, specs[type], seat, { ...state, still, lean, phase }, c.who);
        skinMatrices(c.pose, c.matrices);
        seatMatrix(seats[seat], sideways, c.place);
        this.short = Math.max(this.short, short);
        c.fresh = true;
        this.solved++;
      }
      const at = people.place(c.who.character, c.who.look ?? look, compose(root, c.place, world));
      if (at >= 0) people.data.set(c.matrices, at);
    }
  }
}
