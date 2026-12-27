// Puts vehicles into the scene: every type is a still body and a few turning parts, each drawn as instances. Poses come from
// the traffic simulation and, for the player's own two-wheeler, from the mobility module.

import { packParts } from '../stream/pack.js';
import { Copies } from './scene.js';
import { Undersides } from './undersides.js';

/** Metres outside what is seen from which on a vehicle cannot throw a shadow into the picture either. */
const OUTSIDE = 20;
/** Metres from the eye up to which the finest and the middle level of detail are shown. */
const rangeOf = ({ leans, length }) => (leans ? [20, 80] : length > 5 ? [42, 170] : [28, 120]);
/** A level is kept a little beyond its range, so that nobody who walks to and fro sees it change to and fro. */
const KEPT = 1.12;
/** Seconds in which one level of detail gives way to the next. */
const CHANGE = 0.3;

/** Row-major 3 x 4 of T(x, y, z) Ry(yaw) Rx(-pitch) Rz(lean); vehicle frame: +z ahead, +x left, lean positive to the right. */
export function rootMatrix(x, y, z, yaw, pitch, lean, out) {
  const [sy, cy] = [Math.sin(yaw), Math.cos(yaw)];
  const [sp, cp] = [Math.sin(-pitch), Math.cos(-pitch)];
  const [sl, cl] = [Math.sin(lean), Math.cos(lean)];
  out[0] = cy * cl + sy * sp * sl;
  out[1] = -cy * sl + sy * sp * cl;
  out[2] = sy * cp;
  out[3] = x;
  out[4] = cp * sl;
  out[5] = cp * cl;
  out[6] = -sp;
  out[7] = y;
  out[8] = -sy * cl + cy * sp * sl;
  out[9] = sy * sl + cy * sp * cl;
  out[10] = cy * cp;
  out[11] = z;
  return out;
}

/** a * b for row-major 3 x 4 matrices. */
export function compose(a, b, out) {
  for (let r = 0; r < 12; r += 4) {
    for (let c = 0; c < 4; c++) out[r + c] = a[r] * b[c] + a[r + 1] * b[4 + c] + a[r + 2] * b[8 + c] + (c === 3 ? a[r + 3] : 0);
  }
  return out;
}

export class Vehicles {
  /**
   * @param {WebGL2RenderingContext} gl
   * @param {import('./scene.js').Scene} scene
   * @param {object} models from src/traffic/index.js
   * @param {Record<string, ((lod: number, look: number) => any) & {looks?: number}>} models.rigs looks: how many different ones
   *   there are of a type; a vehicle has the one with the number `look % looks`
   * @param {(rig: any, state: any) => ArrayLike<number>[]} models.poseRig
   * @param {string[]} models.types names by type index
   * @param {typeof models.rigs} [models.own] by type, what the player's own two-wheelers are drawn with instead: bicycle pilot
   * @param {Record<string, {tints: Array<[number, number]>, wheelFront: number, wheelRear: number, length: number, leans?: boolean}>} models.specs
   */
  constructor(gl, scene, { rigs, poseRig, types, specs, own = {} }) {
    // Models of his own have a name that no type has.
    this.ownName = new Map(Object.keys(own).map((type) => [type, `own ${type}`]));
    rigs = { ...rigs, ...Object.fromEntries(Object.entries(own).map(([type, make]) => [this.ownName.get(type), make])) };
    Object.assign(this, { gl, scene, rigs, poseRig, types, specs });
    /** By type, look and level. @type {Map<string, Array<Array<{rig: any, body: Copies | null, nodes: Array<Copies | null>}>>>} */
    this.models = new Map();
    this.waiting = [...types.filter((t) => rigs[t]), ...this.ownName.values()].flatMap((t) => Array.from({ length: rigs[t].looks ?? 1 }, (_, look) => [0, 1, 2].map((lod) => [t, look, lod])).flat());
    this.total = this.waiting.length;
    this.ranges = new Map(types.map((t) => [t, rangeOf(specs[t])]));
    /** Types without a finished model: they are simulated but not drawn, and that is reported. */
    this.missing = types.filter((t) => !rigs[t]);
    this.root = new Float64Array(12);
    this.part = new Float64Array(12);
    /** Metres rolled by the player's own two-wheelers, for their wheels. @type {Map<string, number>} */
    this.rolled = new Map();
    /** What the player sits on, see under(), and where he sits on vehicles of a type. @type {any} */
    this.mine = null;
    this.places = new Map(types.map((t) => [t, specs[t].leans ? 0 : specs[t].seats?.findIndex(({ role, yaw, at }) => role === 'passenger' && !yaw && at[0] > 0) ?? -1]));
    /** Which level each vehicle is shown in, which one it had before, and how far it has changed over. */
    this.level = new Uint8Array(0);
    this.before = new Uint8Array(0);
    this.share = new Float32Array(0);
    /** Whose these are: places in the simulation are used again. @type {any[]} */
    this.owners = [];
    /** What darkens the ground under them, for the renderer. */
    this.undersides = new Undersides();
  }

  /** Build one more model. @returns {number} share that is ready */
  prepare() {
    const next = this.waiting.shift();
    if (!next) return 1;
    const [type, look, lod] = next;
    const rig = this.rigs[type](lod, look);
    const copies = (parts) => {
      const packed = packParts(parts, [0, 0, 0], { painted: 'car_paint' });
      if (!packed.bounds) return null;
      const c = new Copies(this.gl, packed);
      c.reach = 10;
      c.sway = -1; // the fourth byte of the colour says how much of it is there
      this.scene.movers.add(c);
      return c;
    };
    if (!this.models.has(type)) this.models.set(type, []);
    (this.models.get(type)[look] ??= [])[lod] = { rig, body: copies(rig.body), nodes: rig.nodes.map((n) => copies(n.parts)) };
    return 1 - this.waiting.length / this.total;
  }

  #each(visit) {
    for (const m of [...this.models.values()].flat(2)) {
      if (!m) continue;
      if (m.body) visit(m.body);
      for (const n of m.nodes) if (n) visit(n);
    }
  }

  /** Which level of detail a vehicle at this distance is shown in; a new one takes over little by little, one after the other. */
  #change(slot, owner, type, distance, dt) {
    const { level, before, share, owners } = this;
    const [near, far] = this.ranges.get(type);
    const known = owners[slot] === owner;
    const was = known ? level[slot] : 1;
    const wanted = distance < near * (was === 0 ? KEPT : 1) ? 0 : distance < far * (was === 2 ? 1 : KEPT) ? 1 : 2;
    if (!known) {
      owners[slot] = owner;
      level[slot] = wanted;
      share[slot] = 1;
    } else if (share[slot] < 1) share[slot] = Math.min(1, share[slot] + dt / CHANGE);
    else if (level[slot] !== wanted) {
      before[slot] = level[slot];
      level[slot] = wanted;
      share[slot] = 0;
    }
  }

  /** @param {number} slot whose detail #change() has settled; `this.root` is where it stands */
  #draw(slot, type, look, state, tint, anchor) {
    const looks = this.models.get(type);
    if (!looks) return;
    const { root, share, level, before } = this;
    root[3] -= anchor[0];
    root[7] -= anchor[1];
    root[11] -= anchor[2];
    const lods = looks[this.rigs[type].pick?.(look) ?? look % looks.length]; // some looks are common, some rare
    const coming = Math.round(127 * share[slot]);
    this.#put(lods[level[slot]], state, tint, 128 + coming);
    if (coming < 127) this.#put(lods[before[slot]], state, tint, 127 - coming);
  }

  #put(model, state, tint, there) {
    if (!model) return;
    const { root, part } = this;
    model.body?.push(root, tint, there);
    if (!model.nodes.length) return;
    const poses = this.poseRig(model.rig, state);
    model.nodes.forEach((copies, k) => copies?.push(compose(root, poses[k], part), tint, there));
  }

  /** Where one of the player's own two-wheelers stands, and how its parts are turned. */
  #own(parked, ridden, dt) {
    const { x, y, z, yaw } = ridden ?? parked;
    const type = parked.mode.id;
    const spec = this.specs[type];
    const lean = ridden?.lean ?? 0;
    const rolled = (this.rolled.get(parked.id) ?? 0) + (ridden ? ridden.speed * dt : 0);
    this.rolled.set(parked.id, rolled);
    const state = { steer: -(ridden?.steer ?? 0), front: rolled / spec.wheelFront, rear: rolled / spec.wheelRear, crank: rolled / spec.wheelRear / 2.1, still: ridden && ridden.speed > 0.3 ? 0 : 1 };
    return { id: parked.id, type, seat: 0, root: rootMatrix(x, y, z, yaw, 0, lean, new Float64Array(12)), state, lean };
  }

  /**
   * What the player sits on: his two-wheeler, or the vehicle that takes him somewhere. Asked for before update(), because where
   * the camera is depends on it.
   * @returns {{type: string, seat: number, root: Float64Array, state: any, lean: number} | null}
   */
  under(traffic, mobility, dt) {
    this.mine = null;
    if (mobility.state === 'driving') {
      const parked = mobility.bikes.get(mobility.bikeId);
      this.mine = parked && mobility.bike ? this.#own(parked, mobility.bike, dt) : null;
      return this.mine;
    }
    if (mobility.state !== 'riding' && mobility.state !== 'seated') return null;
    const i = traffic.shown.findIndex((v) => v?.id === mobility.vehicle?.id);
    const type = i < 0 ? null : this.types[traffic.type[i]];
    const seat = this.places.get(type) ?? -1;
    if (seat < 0) return null;
    const lean = traffic.lean[i];
    return { type, seat, root: rootMatrix(traffic.x[i], traffic.y[i], traffic.z[i], traffic.yaw[i], traffic.pitch[i], lean, new Float64Array(12)), state: { ...traffic.stateOf(i) }, lean };
  }

  /**
   * Once per frame, after the simulation.
   * @param {import('../traffic/index.js').Traffic} traffic
   * @param {import('../mobility/mobility.js').Mobility} mobility
   * @param {{eye: number[], yaw: number, fovY?: number, aspect?: number}} view
   * @param {number} dt
   * @param {{people: import('./people.js').People, riders: import('./riders.js').Riders} | null} [crews] draws who sits on them
   */
  update(traffic, mobility, { eye, yaw, fovY = 0, aspect = 1 }, dt, crews = null) {
    const anchor = [Math.round(eye[0]), 0, Math.round(eye[2])];
    this.#each((c) => c.clear(anchor));
    this.undersides.begin(eye);
    const [lookX, lookZ] = [-Math.sin(yaw), -Math.cos(yaw)];
    // Looking up or down widens the strip of ground in the picture; a quarter more covers that.
    const wide = fovY ? Math.tan(fovY / 2) * aspect * 1.25 : Infinity;
    const hidden = (x, z) => {
      const [dx, dz] = [x - eye[0], z - eye[2]];
      const ahead = dx * lookX + dz * lookZ;
      return ahead < -OUTSIDE || Math.abs(dx * lookZ - dz * lookX) > OUTSIDE + Math.max(0, ahead) * wide;
    };
    const { root } = this;
    if (this.level.length < traffic.capacity + mobility.bikes.size) {
      const size = traffic.capacity + mobility.bikes.size + 8;
      Object.assign(this, { level: new Uint8Array(size), before: new Uint8Array(size), share: new Float32Array(size), owners: [] });
    }
    for (let i = 0; i < traffic.capacity; i++) {
      if (!traffic.active[i]) continue;
      const type = this.types[traffic.type[i]];
      const distance = Math.hypot(traffic.x[i] - eye[0], traffic.z[i] - eye[2]);
      this.#change(i, traffic.shown[i], type, distance, dt);
      if (hidden(traffic.x[i], traffic.z[i])) continue;
      rootMatrix(traffic.x[i], traffic.y[i], traffic.z[i], traffic.yaw[i], traffic.pitch[i], traffic.lean[i], root);
      const state = traffic.stateOf(i);
      // Without its vehicle nobody is drawn either: people do not sit in the air.
      if (crews && traffic.crew[i] && this.models.has(type) && crews.people.sees(traffic.x[i], traffic.z[i])) {
        crews.riders.draw(crews.people, { slot: i, type, crew: traffic.crew[i], look: traffic.look[i], root, state, lean: traffic.lean[i], time: traffic.time, distance });
      }
      this.undersides.add(type, traffic.x[i], traffic.y[i], traffic.z[i], traffic.yaw[i], distance);
      this.#draw(i, type, traffic.look[i], state, traffic.tint[i], anchor);
    }
    let slot = traffic.capacity;
    for (const parked of mobility.bikes.values()) {
      const ridden = mobility.bikeId === parked.id && mobility.bike ? mobility.bike : null;
      const b = ridden ?? parked;
      const d = Math.hypot(b.x - eye[0], b.z - eye[2]);
      this.#change(slot++, parked, parked.mode.id, d, dt);
      if (hidden(b.x, b.z)) continue;
      const { tints } = this.specs[parked.mode.id];
      const own = this.mine?.id === parked.id ? this.mine : this.#own(parked, ridden, dt);
      root.set(own.root);
      this.undersides.add(own.type, b.x, b.y, b.z, b.yaw, d);
      // The new model is black by itself: so are the further levels, which take the paint.
      const name = this.ownName.get(own.type);
      this.#draw(slot - 1, name ?? own.type, 0, own.state, (name ? null : tints[1]?.[0]) ?? tints[0][0], anchor);
    }
    this.mine = null;
    this.#each((c) => c.upload());
  }
}
