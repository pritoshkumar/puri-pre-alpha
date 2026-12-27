// The player's own body on a vehicle: hands on the bar and feet on the pedals of a two-wheeler, or hands on the thighs on the bench
// of a rickshaw, with a shadow, and the camera where this body has its eyes. Heads are closed and show their outside only, so from
// within nothing of one is in the picture.

import { CAST, CHARACTERS } from '../people/cast.js';
import { skinMatrices } from '../people/drape.js';
import { ridePose, seatMatrix } from '../people/ride.js';
import { JOINT, JOINT_COUNT, Pose, RIGS } from '../people/skeleton.js';
import { compose } from './vehicles.js';

/** MODELLED: somebody in shirt and trousers. */
const WHO = 'man_shirt';
const COLOURS = 1207;
/** Eyes above and before the joint on which the head turns, metres, for a stature of 1.65 m. */
const EYES = [0.055, 0.085];
/** Seconds in which the camera moves over to these eyes and back, and the share of that at which the body begins to be seen. */
const TAKE = 0.35;
const SEEN = 0.55;
/** Seconds in which feet go from the pedals or boards to the ground and back. */
const SETTLE = 0.4;
/** Share of the sway of pedalling that the camera takes part in: necks even out the rest. */
const SWAY = 0.35;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export class OwnBody {
  /** @param {Record<string, any>} specs SPECS of the traffic module */
  constructor(specs) {
    this.specs = specs;
    const rig = RIGS[CAST[WHO].rig];
    this.pose = new Pose(rig);
    this.size = rig.stature / 1.65;
    this.matrices = new Float32Array(JOINT_COUNT * 12);
    this.seat = new Float64Array(12);
    this.world = new Float64Array(12);
    this.head = new Float64Array(12);
    /** How far the camera has moved over, how far the vehicle has come to rest, whose eyes these are. */
    this.share = 0;
    this.still = 1;
    this.on = null;
    /** How far the camera was from where the simulation has it. */
    this.away = [0, 0, 0];
    /** Greatest distance by which a hand or foot missed its place, for tests. */
    this.short = 0;
  }

  /**
   * Where the camera is in this frame.
   * @param {{type: string, seat: number, root: ArrayLike<number>, state: any, lean: number} | null} under from Vehicles.under()
   * @param {number[]} eye where the simulation has it
   * @param {{look: number, bob: number}} how look: radians to the left that the head is turned; bob: 0 for a calm picture
   * @param {number} dt seconds @returns {number[]}
   */
  follow(under, eye, { look, bob }, dt) {
    const changed = under && this.on && (under.type !== this.on.type || under.seat !== this.on.seat);
    this.share = changed ? 0 : clamp(this.share + (under ? dt : -dt) / TAKE, 0, 1);
    if (under) {
      const { type, seat, state, root, lean } = under;
      const spec = this.specs[type];
      const rest = state.still ?? 0;
      this.still = this.on ? this.still + clamp(rest - this.still, -dt / SETTLE, dt / SETTLE) : rest;
      const turned = (look * 180) / Math.PI;
      const eyes = (crank) => {
        const { short, sideways } = ridePose(this.pose, type, spec, seat, { ...state, crank, still: this.still, lean, phase: 0, look: turned });
        this.short = Math.max(this.short, short);
        seatMatrix(spec.seats[seat], sideways, this.seat);
        const at = JOINT.head * 12;
        const h = compose(this.seat, this.pose.world.subarray(at, at + 12), this.head);
        return [0, 4, 8].map((r) => h[r + 3] + (h[r + 1] * EYES[0] + h[r + 2] * EYES[1]) * this.size);
      };
      // Half a turn of the pedals away the body sways to the other side: the middle of both is where the eyes are without that.
      const { crank = 0 } = state;
      const other = spec.seats[seat].posture === 'cycle' && this.still < 1 ? eyes(crank + Math.PI) : null;
      const now = eyes(crank);
      const [x, y, z] = other ? now.map((v, i) => (v + other[i]) / 2 + ((v - other[i]) / 2) * SWAY * bob) : now;
      for (let i = 0; i < 3; i++) this.away[i] = root[i * 4] * x + root[i * 4 + 1] * y + root[i * 4 + 2] * z + root[i * 4 + 3] - eye[i];
    }
    this.on = under;
    if (!this.share) return eye;
    const s = this.share * this.share * (3 - 2 * this.share);
    return eye.map((v, i) => v + this.away[i] * s);
  }

  /** @param {import('./people.js').People} people between begin() and end() */
  draw(people) {
    const { on, share } = this;
    const there = (share - SEEN) / (1 - SEEN);
    if (!on || there <= 0) return;
    skinMatrices(this.pose, this.matrices);
    const at = people.place(CHARACTERS.indexOf(WHO), COLOURS, compose(on.root, this.seat, this.world), there);
    if (at >= 0) people.data.set(this.matrices, at);
  }
}
