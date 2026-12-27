// Vehicles of Puri: models, traffic, parked vehicles, and rides for the player.
//
//   const traffic = new Traffic({ roads, graph, zones, seed: 1, density: 1, world, pedestrians: () => crowd });
//   if (!traffic.ready) show(traffic.reason);                      // nothing moves without the restriction data
//   traffic.settle({ x, z });                                      // while loading: spreads the traffic, warms up the code
//   every frame:  traffic.update(dt, { x, z, lookX, lookZ });      // player position and direction of view
//
// OUTPUT: one entry per slot 0 .. traffic.capacity - 1 in these typed arrays. Skip slots whose `active` is 0.
//   type       index into VEHICLE_TYPES                      tint    0xRRGGBB, multiplies material car_paint only
//   x y z      ground under the middle of the body           crew    bit k: somebody sits on SPECS[type].seats[k]
//   yaw        heading, 0 = +z, grows turning left           look    random 16 bits, e.g. to pick clothes
//   pitch      nose up positive                              parked  1 while it is standing by the road
//   lean       two-wheelers, to the RIGHT positive           speed   m/s
//   steer      of the front wheel, to the RIGHT positive
//   front rear crank   turn of wheels and pedals, radians, forwards positive
//
// Root matrix: T(x, y, z) Ry(yaw) Rx(-pitch) Rz(lean); writeRoot() does it. A vehicle is a still body and a few moving
// nodes: rigs[name](lod) -> {body, nodes}, see form.js. poseRig(rig, traffic.stateOf(slot)) gives the matrices of the nodes.
// prototypes[name](lod) is the same model merged into one list of parts at rest. crewRigs[name](lod, seat, look) are seated figures.

import { MODELLED } from './models.js';
import { SPECS, VEHICLE_TYPES, outlineOf } from './specs.js';
import { EMPTY, OBSTACLE, PERSON, PLAYER } from './sim/bodies.js';
import { Footing, TAKEN } from './sim/footing.js';
import { Network } from './sim/network.js';
import { RideHost } from './sim/ride_host.js';
import { planRoadside } from './sim/roadside.js';
import { Sight } from './sim/sight.js';
import { connect } from './sim/stand.js';
import { Unforeseen } from './sim/unforeseen.js';
import { Walls } from './sim/walls.js';
import { FRONT, LEAN, ODO, REAR, SPEED, STEER, STEP, Simulation, X, YAW, Z } from './sim/simulation.js';
import { FESTIVAL_ZONE, STANDING_ZONES, bindZones } from './sim/zones.js';

export { FESTIVAL_ZONE, SPECS, STANDING_ZONES, VEHICLE_TYPES, outlineOf };
export { mergeRig, poseRig } from './form.js';
export { MODELLED, pilotRigs, prototypes, rigs, crewRigs } from './models.js';

const SOLID_RANGE = 45; // m: vehicles this close to the player are in the collision world,
const SOLID_PARKED = 28; // and parked ones
const CRANK_RATIO = 2.1; // turns of the wheel per turn of the pedals
const BERTH = 0.3; // m that vehicles keep beside a thing in the street,
const BERTH_ANIMAL = 0.6; // beside an animal,
const BERTH_SOLID = 0.15; // and beside something built
const BODY = 0.24; // m, half the width of somebody on foot, if nothing else is known

export class Traffic {
  /**
   * @param {object} o
   * @param {{segments: object[]} | object[]} o.roads   roads.json
   * @param {{edges: object[]}} [o.graph]               graph.json: nobody parks on its walking lines. Without it only the middles
   *   of streets and footpaths are kept free.
   * @param {object[]} o.zones                          zones.json. Without it nothing moves; see `reason`.
   * @param {boolean} [o.festival]                      also close grand-road-festival
   * @param {readonly string[]} [o.requiredZones]       ids that must be there; for synthetic towns pass []
   * @param {string | number} [o.seed] @param {number} [o.density] 1 = ordinary day @param {number} [o.parking] 1 = ordinary
   * @param {number} [o.maxMoving] @param {number} [o.maxParked] @param {number} [o.maxPeople]
   * @param {number} [o.radius]                         moving traffic exists this far around the player
   * @param {object[]} [o.landmarks]                    landmarks.json: no parking in front of them
   * @param {Array<{x: number, z: number, r?: number}>} [o.keepClear] entrances and other places to keep free of parked vehicles
   * @param {Array<{x: number, z: number, types: string[], name?: string}>} [o.ranks] rickshaws to wait near these points, MODELLED;
   *   the first of each list stands in front. See `ranks` and `rankProblems` for what became of them.
   * @param {ReadonlyArray<import('./sim/stand.js').Stand>} [o.stands] bays off the streets where rickshaws wait, see sim/stand.js
   * @param {(x: number, z: number) => number | null} [o.groundAt]  height of the carriageway
   * @param {(x: number, z: number) => boolean} [o.canSee]  could the camera see something at this place now?
   * @param {() => {count: number, x: ArrayLike<number>, z: ArrayLike<number>, vx?: ArrayLike<number>, vz?: ArrayLike<number>,
   *   active?: ArrayLike<number>, radius?: ArrayLike<number>, used?: number}} [o.pedestrians]   slots 0 .. used - 1, or count - 1
   * @param {{movers: any}} [o.world]                   CollisionWorld: vehicles near the player are kept in its `movers`, and
   *   vehicles are parked only where its solids leave room, once they have been loaded
   * @param {readonly string[]} [o.modelled]            types that can be drawn: nobody bumps into the others
   * @param {{streets: Record<string, number[][]>} | null} [o.walls] walls.json, what of houses and the like stands in the streets. Without
   *   it vehicles go by RoadSegment.clear, and drive through some corners.
   */
  constructor({
    roads, graph = null, zones, festival = false, requiredZones = STANDING_ZONES, seed = 1, density = 1, parking = 1, maxMoving = 300, maxParked = 700, maxPeople = 900,
    radius = 260, landmarks = [], keepClear = [], ranks = [], stands = [], groundAt = null, canSee = null, pedestrians = null, world = null, modelled = MODELLED, walls = null,
  }) {
    const segments = Array.isArray(roads) ? roads : roads.segments;
    const bound = bindZones(zones, { festival, required: requiredZones });
    /** Whether traffic runs, and if not, why. */
    this.ready = bound.ok;
    this.reason = bound.reason;
    this.capacity = maxMoving + maxParked;
    this.pedestrians = pedestrians;
    this.groundAt = groundAt;
    this.world = world;
    this.modelled = new Set(modelled);
    this.solids = new Map();
    this.time = 0;
    this.rest = 0;

    const S = this.capacity;
    const f = () => new Float32Array(S);
    Object.assign(this, { x: f(), y: f(), z: f(), yaw: f(), pitch: f(), lean: f(), steer: f(), speed: f(), front: f(), rear: f(), crank: f() });
    this.active = new Uint8Array(S);
    this.type = new Uint8Array(S);
    this.parked = new Uint8Array(S);
    this.crew = new Uint16Array(S);
    this.look = new Uint16Array(S);
    this.tint = new Uint32Array(S);
    this.shown = new Array(S).fill(null);

    /** @type {Simulation | null} */
    this.sim = null;
    /** per wish in `ranks`: {x, z, name, vehicles: [{type, x, z, yaw, dist}]} */
    this.ranks = [];
    /** vehicles of ranks that found no place, and those in a stand without a way to the street: {x, z, name, types, reason} */
    this.rankProblems = [];
    if (bound.ok) {
      const known = new Set(segments.map((s) => s.id));
      const built = new Walls(walls?.streets ?? {}, (id) => known.has(id));
      const inTheWay = built.count > 0 ? built : null;
      const { spots: planned, ranks: placed, problems } = planRoadside({ segments, nogo: bound.nogo, walls: inTheWay, graph, landmarks, keepClear, ranks, stands, beside: walls?.beside ?? null, seed, density: parking });
      this.ranks = placed;
      const network = new Network({ segments, nogo: bound.nogo, spots: planned, walls: inTheWay });
      const spots = planned.filter((spot) => !network.obstructing.has(spot));
      this.rankProblems = [...problems, ...connect(stands, spots, network)];
      const sight = new Sight(segments, canSee);
      const footing = typeof world?.collect === 'function' ? new Footing(world) : null;
      this.sim = new Simulation({ network, spots, sight, nogo: bound.nogo, walls: inTheWay, footing, groundAt, seed, density, maxMoving, maxParked, maxPeople, radius });
    }
    this.unforeseen = this.sim?.walls && typeof world?.collect === 'function' ? new Unforeseen(this.sim, world, (name, pose) => this.#solid(name, pose)) : null;
    /** RideHost for the mobility module, or null while traffic does not run. */
    this.host = this.sim && new RideHost(this.sim, (v) => this.#pose(v));
  }

  // --- time ------------------------------------------------------------------------------------------------------------

  /**
   * @param {number} dt seconds
   * @param {{x: number, z: number, lookX?: number, lookZ?: number, inside?: string | null,
   *   body?: {length: number, width: number, yaw: number} | null}} player
   *   inside: id of the vehicle the player sits in (found by itself during rides); body: outline when riding a two-wheeler
   */
  update(dt, player) {
    const { sim } = this;
    if (!sim) return this;
    this.time += dt;
    this.rest = Math.min(this.rest + dt, 0.25); // after a hitch, do not try to catch up for long
    this.#look(player);
    if (!sim.filled) {
      // The first picture must not be empty.
      this.#follow(player, STEP);
      this.#people();
      this.unforeseen?.finish();
      sim.step();
    }
    // The next step is worked out while the last two are being drawn, a part of it in every update.
    while (this.rest >= STEP || !sim.open) {
      this.rest = Math.max(0, this.rest - STEP);
      sim.finish();
      this.#follow(player, STEP);
      this.#people();
      this.unforeseen?.step();
      sim.begin();
    }
    sim.bodies.x[sim.playerBody] = player.x;
    sim.bodies.z[sim.playerBody] = player.z;
    sim.work((this.rest + dt) / STEP);
    this.#write();
    this.#solidify(player);
    return this;
  }

  /** Let time pass before anybody looks, for example while the world loads. Takes about 0.3 s for 20 s of traffic. */
  settle(player, seconds = 20) {
    for (let t = 0; t < seconds; t += STEP) this.update(STEP, player);
    return this;
  }

  #look(player) {
    const p = this.sim.player;
    // Put down somewhere else altogether: that place needs its traffic at once.
    if (p.present && Math.hypot(player.x - p.x, player.z - p.z) > 60) {
      for (const v of this.sim.live.slice()) if (!v.ridden) this.sim.remove(v);
      this.sim.filled = false;
      p.present = false;
    }
    p.lookX = player.lookX;
    p.lookZ = player.lookZ;
  }

  /** The player as an obstacle, with a velocity smoothed over a few steps. */
  #follow(player, h) {
    const { sim } = this;
    const p = sim.player;
    if (p.present) {
      p.vx += ((player.x - p.x) / h - p.vx) * 0.25;
      p.vz += ((player.z - p.z) / h - p.vz) * 0.25;
    } else p.vx = p.vz = 0;
    p.x = player.x;
    p.z = player.z;
    p.present = true;
    p.inside = player.inside ?? null;
    if (!p.inside) {
      for (const v of sim.live) if (v.ridden && v.mode !== 'held' && Math.hypot(v.x - p.x, v.z - p.z) < v.hl) p.inside = v.id;
    }
    const b = sim.bodies;
    const i = sim.playerBody;
    b.kind[i] = PLAYER;
    b.x[i] = p.x;
    b.z[i] = p.z;
    b.vx[i] = p.vx;
    b.vz[i] = p.vz;
    const { body } = player;
    b.hl[i] = body ? body.length / 2 : 0.28;
    b.hw[i] = body ? body.width / 2 : 0.28;
    b.sin[i] = body ? Math.sin(body.yaw) : 0;
    b.cos[i] = body ? Math.cos(body.yaw) : 1;
  }

  #people() {
    const { sim } = this;
    const list = this.pedestrians?.();
    const b = sim.bodies;
    // Behind the people the crowd keeps what they have with them, up to its `count`.
    const n = list ? list.used ?? list.count ?? list.x.length : 0;
    let k = 0;
    for (let j = 0; j < n && k < sim.maxPeople; j++) {
      if (list.active && !list.active[j]) continue;
      const i = sim.people0 + k++;
      b.kind[i] = PERSON;
      b.x[i] = list.x[j];
      b.z[i] = list.z[j];
      b.vx[i] = list.vx ? list.vx[j] : 0;
      b.vz[i] = list.vz ? list.vz[j] : 0;
      b.hl[i] = b.hw[i] = list.radius ? list.radius[j] : BODY;
    }
    for (let i = sim.people0 + k; i < sim.people0 + sim.people; i++) b.kind[i] = EMPTY;
    sim.people = k;
  }

  /**
   * Something on the street that is not traffic's own, such as a bicycle the player has left there, or an animal; null removes
   * it. May be called in every frame: how fast it moves is worked out from that. Vehicles go round what stands there, and
   * keep further away from animals (`animal:<n>`).
   * @param {string} id @param {{x: number, z: number, yaw?: number, length: number, width: number} | null} pose
   */
  setObstacle(id, pose) {
    const { sim } = this;
    if (!sim) return;
    const b = sim.bodies;
    let i = sim.obstacles.get(id);
    if (pose === null) {
      if (i !== undefined) b.kind[i] = EMPTY;
      sim.obstacles.delete(id);
      return;
    }
    const { x, z, yaw = 0 } = pose;
    if (i === undefined) {
      for (i = sim.obstacle0; i < sim.people0 && b.kind[i] !== EMPTY; i++);
      if (i === sim.people0) throw new Error('Traffic: too many obstacles');
      sim.obstacles.set(id, i);
      b.kind[i] = OBSTACLE;
      b.vx[i] = b.vz[i] = 0;
      b.berth[i] = id.startsWith('animal:') ? BERTH_ANIMAL : id.startsWith('solid:') ? BERTH_SOLID : BERTH;
      Object.assign(sim.whereabouts[i - sim.obstacle0], { x, z, yaw: Infinity, time: this.time });
    }
    const was = sim.whereabouts[i - sim.obstacle0];
    if (was.yaw !== yaw) {
      was.yaw = yaw;
      b.sin[i] = Math.sin(yaw);
      b.cos[i] = Math.cos(yaw);
    }
    b.hl[i] = pose.length / 2;
    b.hw[i] = pose.width / 2;
    b.x[i] = x;
    b.z[i] = z;
    const t = this.time - was.time;
    if (t < 0.2) return;
    const [vx, vz] = [(x - was.x) / t, (z - was.z) / t];
    const real = Math.hypot(vx, vz) < 6; // else it is another one with the same name
    b.vx[i] = real ? vx : 0;
    b.vz[i] = real ? vz : 0;
    was.x = x;
    was.z = z;
    was.time = this.time;
  }

  /** The same for something that will stay for good. */
  #solid(name, pose) {
    this.setObstacle(name, pose);
    if (pose !== null) this.sim.stays(this.sim.obstacles.get(name));
  }

  // --- output ----------------------------------------------------------------------------------------------------------

  /** Between the last two steps of the simulation. */
  #pose(v) {
    const t = this.rest / STEP;
    const { p, q } = v;
    const x = p[X] + (q[X] - p[X]) * t;
    const z = p[Z] + (q[Z] - p[Z]) * t;
    return { x, y: this.groundAt?.(x, z) ?? 0, z, yaw: p[YAW] + (q[YAW] - p[YAW]) * t };
  }

  #write() {
    const { vehicles } = this.sim;
    const t = this.rest / STEP;
    for (let i = 0; i < this.capacity; i++) {
      const v = vehicles[i];
      if (!v) {
        this.active[i] = 0;
        this.shown[i] = null;
        continue;
      }
      const fresh = this.shown[i] !== v;
      if (fresh) {
        this.shown[i] = v;
        this.active[i] = 1;
        this.type[i] = v.code;
        this.tint[i] = v.tint;
        this.look[i] = v.look;
      }
      this.crew[i] = v.crew;
      this.parked[i] = v.standing ? 1 : 0;
      if (!v.awake && !fresh) continue;
      const { p, q } = v;
      const x = p[X] + (q[X] - p[X]) * t;
      const z = p[Z] + (q[Z] - p[Z]) * t;
      const yaw = p[YAW] + (q[YAW] - p[YAW]) * t;
      this.x[i] = x;
      this.z[i] = z;
      this.yaw[i] = yaw;
      this.lean[i] = p[LEAN] + (q[LEAN] - p[LEAN]) * t;
      this.steer[i] = p[STEER] + (q[STEER] - p[STEER]) * t;
      this.speed[i] = q[SPEED];
      const odo = p[ODO] + (q[ODO] - p[ODO]) * t;
      const { wheelFront, wheelRear } = v.spec;
      this.front[i] = (odo / wheelFront) % (2 * Math.PI);
      this.rear[i] = (odo / wheelRear) % (2 * Math.PI);
      this.crank[i] = (odo / wheelRear / CRANK_RATIO) % (2 * Math.PI);
      if (this.groundAt) {
        const { axleRear, wheelbase } = v.spec;
        const a = p[FRONT] + (q[FRONT] - p[FRONT]) * t;
        const b = p[REAR] + (q[REAR] - p[REAR]) * t;
        this.y[i] = b + ((a - b) * -axleRear) / wheelbase;
        this.pitch[i] = Math.atan2(a - b, wheelbase);
      }
    }
  }

  /**
   * Keep the vehicles around the player in the collision world, each tagged `vehicle:<id>`. What cannot be drawn is not
   * solid either, except the vehicle the player sits in.
   */
  #solidify(player) {
    const movers = this.world?.movers;
    if (!movers) return;
    const { byId } = this.sim;
    const wanted = (v, slack) => v.ridden || (Math.hypot(v.x - player.x, v.z - player.z) < (v.awake ? SOLID_RANGE : SOLID_PARKED) + slack && this.modelled.has(v.type));
    for (const [id, solid] of this.solids) {
      const v = byId.get(id);
      if (v && wanted(v, 5)) continue;
      movers.remove(solid.mover);
      this.solids.delete(id);
    }
    for (let i = 0; i < this.capacity; i++) {
      const v = this.shown[i];
      if (!v || !wanted(v, 0)) continue;
      let solid = this.solids.get(v.id);
      if (!solid) {
        solid = { mover: movers.add({ ring: outlineOf(v.type), y1: v.spec.height }, `vehicle:${v.id}`), x: Infinity, z: 0, yaw: 0 };
        this.solids.set(v.id, solid);
      }
      if (solid.x === this.x[i] && solid.z === this.z[i] && solid.yaw === this.yaw[i]) continue;
      solid.x = this.x[i];
      solid.z = this.z[i];
      solid.yaw = this.yaw[i];
      movers.move(solid.mover, solid.x, this.y[i], solid.z, solid.yaw);
    }
  }

  /** Angles for poseRig() and crew figures. */
  stateOf(i) {
    return { steer: -this.steer[i], front: this.front[i], rear: this.rear[i], crank: this.crank[i], still: this.speed[i] < 0.3 ? 1 : 0 };
  }

  /** Root matrix of a slot, column-major 4 x 4 as WebGL and Three.js store it. */
  writeRoot(i, out, at = 0) {
    const [sy, cy] = [Math.sin(this.yaw[i]), Math.cos(this.yaw[i])];
    const [sp, cp] = [Math.sin(-this.pitch[i]), Math.cos(-this.pitch[i])];
    const [sl, cl] = [Math.sin(this.lean[i]), Math.cos(this.lean[i])];
    out[at] = cy * cl + sy * sp * sl;
    out[at + 1] = cp * sl;
    out[at + 2] = -sy * cl + cy * sp * sl;
    out[at + 3] = 0;
    out[at + 4] = -cy * sl + sy * sp * cl;
    out[at + 5] = cp * cl;
    out[at + 6] = sy * sl + cy * sp * cl;
    out[at + 7] = 0;
    out[at + 8] = sy * cp;
    out[at + 9] = -sp;
    out[at + 10] = cy * cp;
    out[at + 11] = 0;
    out[at + 12] = this.x[i];
    out[at + 13] = this.y[i];
    out[at + 14] = this.z[i];
    out[at + 15] = 1;
    return out;
  }

  /** May a vehicle of this size stop here, or is something parked in the way? For the planner of the mobility module. */
  canStop({ x, z, yaw }, { length, width }) {
    const { sim } = this;
    if (!sim) return false;
    const [sn, cs] = [Math.sin(yaw), Math.cos(yaw)];
    for (const spot of sim.spotsNear(x, z, length + 3)) {
      if (spot.room === TAKEN) continue; // nothing stands there
      const dx = spot.x - x;
      const dz = spot.z - z;
      const spec = SPECS[spot.type];
      const c = Math.abs(Math.cos(spot.yaw - yaw));
      const s = Math.abs(Math.sin(spot.yaw - yaw));
      if (Math.abs(dx * sn + dz * cs) < length / 2 + (spec.length * c + spec.width * s) / 2 + 1 && Math.abs(dx * cs - dz * sn) < width / 2 + (spec.length * s + spec.width * c) / 2 + 0.1) return false;
    }
    return true;
  }
}
