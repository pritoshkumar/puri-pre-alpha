// Connects what the planner wants with the workers that build it, and with everything that uses the result: the scene, the
// town map, the colliders. One update() per frame. No DOM, no GL of its own: scene, town and materials are passed in, or
// left out by the headless tester, which only needs solid ground.

import { JobPool } from './jobs.js';
import { Fades, Planner } from './planner.js';

/** Metres one may move before it is thought over again what is needed. */
const PACE = 1;

/** The one piece that is always there. */
const SEA = '~sea';

/** Something that cannot be built is tried this often, with these pauses in milliseconds, before it counts as lost. */
const TRIES = 3;
const PAUSES = [300, 1500];
/** What is lost is tried again now and then as long as it is wanted. */
const LATER = 30000;

/**
 * The circle that a landmark fills, from its mapped outlines or, where it consists of several areas, from those. Its reference
 * point is only where its name belongs: that of the corridor round the temple lies on one side of it.
 */
export function circleOf({ x, z, rings, strips }) {
  const points = rings?.length ? rings.flat() : (strips ?? []).flatMap((s) => s.polygons.flat(2));
  if (!points.length) return { x, z, radius: 12 };
  const middle = (k) => (Math.min(...points.map((p) => p[k])) + Math.max(...points.map((p) => p[k]))) / 2;
  const [cx, cz] = [middle(0), middle(1)];
  return { x: cx, z: cz, radius: Math.max(...points.map(([px, pz]) => Math.hypot(px - cx, pz - cz))) };
}

export class Stream {
  /**
   * @param {object} o
   * @param {Array<{key: string}>} o.tiles
   * @param {Array<{id: string, x: number, z: number, rings: any}>} o.landmarks
   * @param {any[]} o.workers see JobPool
   * @param {(() => any) | null} [o.renew] makes a worker in place of one that stopped
   * @param {import('../core/collision_world.js').CollisionWorld} o.collision
   * @param {import('../render/scene.js').Scene | null} [o.scene] null: colliders only
   * @param {import('../render/town_map.js').TownMap | null} [o.town]
   * @param {number} [o.budget] milliseconds per frame for taking in what has arrived; at least one thing is always taken
   * @param {() => number} [o.clock] milliseconds
   * @param {number} [o.fadeTime] seconds
   */
  constructor({ tiles, landmarks, workers, renew = null, collision, scene = null, town = null, budget = 3, clock = () => performance.now(), fadeTime = 0.35 }) {
    Object.assign(this, { collision, scene, town, budget, clock });
    const marks = landmarks.map((l) => ({ id: l.id, ...circleOf(l) }));
    this.planner = new Planner(tiles, marks);
    this.fades = new Fades(fadeTime);
    this.pool = new JobPool(workers, { onDone: (id, result) => this.#deliver(id, result), onFail: (id, reason) => this.#fail(id, reason) }, { renew, clock });
    /** Results waiting to be taken in. @type {Map<string, any>} */
    this.arrived = new Map();
    /** What went wrong and has not succeeded since. @type {Map<string, {tries: number, reason: string, again: number, lost: boolean}>} */
    this.failures = new Map();
    /** Things wanted that are not pieces of the town. @type {Map<string, {priority: number, take: (result: any) => void, needed: boolean, onLost: (() => void) | null}>} */
    this.extras = new Map();
    /** Names of repeated things that have been asked for. */
    this.protos = new Set();
    /** Labels of the pieces that are there. @type {Map<string, any[]>} */
    this.labels = new Map();
    /** What the parts of each landmark rest on, see src/landmarks/work.js. @type {Map<string, any[]>} */
    this.basis = new Map();
    /** What could not be built, one line each. Shown to the player as a number, to testers in full. @type {Set<string>} */
    this.problems = new Set();
    /** What the last update took in, by id. */
    this.taken = [];
    /** Where the plan was made, and whether something has come or gone since. */
    this.planned = { x: Infinity, z: Infinity, stale: true };
    // The sea is seen from the beach and from roofs, whatever has been loaded.
    if (scene) this.request(SEA, 900, (result) => scene.add(SEA, result));
  }

  /**
   * Have something built that is not a piece of the town.
   * @param {string} id as PieceBuilder knows it, without a slash
   * @param {number} priority smaller is more urgent; pieces use their distance in metres
   * @param {(result: any) => void} take is not called when it could not be built
   * @param {{needed?: boolean, onLost?: (() => void) | null}} [o] needed: without it nobody can be let into the town
   */
  request(id, priority, take, { needed = false, onLost = null } = {}) {
    this.extras.set(id, { priority, take, needed, onLost });
  }

  #deliver(id, result) {
    const failed = this.failures.get(id);
    if (failed) {
      this.failures.delete(id);
      this.problems.delete(`${id}: ${failed.reason}`);
    }
    this.arrived.set(id, result);
  }

  /** Nothing is put in the place of what could not be built. It is tried again, and blocked() tells whether one can do without it. */
  #fail(id, reason) {
    const known = this.failures.get(id);
    const failed = { tries: (known?.tries ?? 0) + 1, reason: reason.split('\n')[0], again: 0, lost: false };
    failed.lost = failed.tries >= TRIES;
    failed.again = this.clock() + (failed.lost ? LATER : PAUSES[failed.tries - 1]);
    this.failures.set(id, failed);
    if (!failed.lost) return;
    if (known) this.problems.delete(`${id}: ${known.reason}`);
    this.problems.add(`${id}: ${failed.reason}`);
    if (!known?.lost) this.extras.get(id)?.onLost?.();
  }

  #take(id, result) {
    for (const p of result.problems ?? []) this.problems.add(p);
    const extra = this.extras.get(id);
    if (extra) {
      this.extras.delete(id);
      extra.take(result);
      return;
    }
    const [owner, piece] = id.split('/');
    if (result.basis) this.basis.set(owner.slice(1), result.basis);
    if (piece === 'solid') this.collision.addTile(owner, result.solids);
    else if (piece === 'town') this.town?.set(owner, result.town);
    else if (this.scene) {
      this.scene.add(id, result);
      if (result.labels?.length) this.labels.set(id, result.labels);
      for (const { proto } of result.instances ?? []) this.#need(proto);
    }
    this.planner.arrived(id);
  }

  #need(proto) {
    if (this.protos.has(proto)) return;
    this.protos.add(proto);
    // Its copies have colliders: without a picture one would walk into something invisible.
    this.request(`%${proto}`, -500, ({ lods, sway }) => this.scene.define(proto, lods, { sway }), { needed: true });
  }

  #drop(id) {
    const [owner, piece] = id.split('/');
    if (piece === 'solid') this.collision.removeTile(owner);
    else if (piece === 'town') this.town?.forget(owner);
    else {
      this.scene?.remove(id);
      this.labels.delete(id);
    }
    this.planner.gone(id);
    this.planned.stale = true;
  }

  /** Is this result useless until something else has arrived? */
  #waits(id) {
    const [owner, piece] = id.split('/');
    if (piece !== 'solid') return false;
    return (this.planner.needs.get(owner) ?? []).some((need) => !this.planner.have.has(need));
  }

  #useless(id) {
    if (this.extras.has(id)) return false;
    return !this.planner.wanted.has(id);
  }

  /**
   * @param {number} x position of the eye
   * @param {number} z
   * @param {number} dt seconds since the last frame, for the change-over between levels of detail
   * @param {number} [budget] milliseconds; Infinity while a loading screen is up
   */
  update(x, z, dt, budget = this.budget) {
    const { planner, fades, scene, arrived, extras, clock, planned } = this;
    if (planned.stale || Math.hypot(x - planned.x, z - planned.z) > PACE) {
      Object.assign(planned, { x, z, stale: false });
      planner.update(x, z);
      // Without a picture only solid ground is needed.
      if (!scene) for (const id of [...planner.wanted.keys()]) if (!id.endsWith('/solid')) planner.wanted.delete(id);
    }

    const priority = (id) => extras.get(id)?.priority ?? planner.wanted.get(id) ?? Infinity;
    const end = clock() + budget;
    this.taken.length = 0;
    for (const id of [...arrived.keys()].sort((a, b) => priority(a) - priority(b))) {
      if (this.#useless(id)) {
        arrived.delete(id);
        continue;
      }
      if (this.#waits(id)) continue;
      const result = arrived.get(id);
      arrived.delete(id);
      this.#take(id, result);
      this.taken.push(id);
      planned.stale = true;
      planner.wanted.delete(id);
      if (clock() >= end) break;
    }

    if (scene) {
      fades.update(planner.shown, dt);
      scene.setLevels((id) => (id === SEA ? 1 : fades.value(id)));
    }
    for (const id of planner.surplus) if (!fades.items.has(id)) this.#drop(id);

    const now = clock();
    const rests = (id) => arrived.has(id) || this.failures.get(id)?.again > now;
    const wants = new Map();
    for (const [id, p] of planner.wanted) if (!rests(id)) wants.set(id, p);
    for (const [id, { priority: p }] of extras) if (!rests(id)) wants.set(id, p);
    this.pool.dispatch(wants);
  }

  #lost(id) {
    return this.failures.get(id)?.lost ?? false;
  }

  /**
   * Why the surroundings will never be complete, or null: nobody is left to build anything, the walls or something else that one
   * cannot do without could not be built, or there is no picture at all of some ground or landmark. Then nobody is let in.
   */
  blocked(radius = 60) {
    const { pool, planner, failures, extras } = this;
    if (pool.dead) return `The helpers of this program do not run: ${pool.dead}`;
    const why = (id) => `${id} could not be built: ${failures.get(id).reason}`;
    for (const [id, { lost }] of failures) {
      if (!lost) continue;
      if (extras.get(id)?.needed || (id.endsWith('/solid') && planner.wanted.get(id) + 1000 < radius)) return why(id);
    }
    for (const { key, d, open } of planner.tiles) {
      const far = `${key}/far/2`;
      if (d < radius && open.length && this.#lost(far) && open.some((ids) => ids.every((id) => this.#lost(id)))) return why(far);
    }
    for (const { id, d } of planner.landmarks) {
      const marks = [2, 1, 0].map((lod) => `@${id}/mark/${lod}`);
      if (d < radius && marks.some((m) => planner.wanted.has(m) && this.#lost(m)) && !marks.some((m) => planner.have.has(m) || (planner.wanted.has(m) && !this.#lost(m)))) return why(marks.find((m) => this.#lost(m)));
    }
    return null;
  }

  /** Names of the pieces and other things that are still to come within a distance. For loading screens and reports. */
  outstanding(radius = 60) {
    // A lost picture is not waited for: a coarser one stands in, or blocked() says that there is none.
    const near = [...this.planner.wanted].filter(([id, p]) => (id.endsWith('/solid') ? p + 1000 < radius : p < radius && !this.#lost(id))).map(([id]) => id);
    return [...[...this.extras].filter(([id, e]) => e.priority < radius && (e.needed || !this.#lost(id))).map(([id]) => id), ...near];
  }

  /** Can one walk here, and is what one sees within this distance complete? */
  settled(radius = 60) {
    return this.outstanding(radius).length === 0;
  }
}
