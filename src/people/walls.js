// Where a person can stand. Asks the collision world for still solids and ground; what moves is handled by the crowd itself.
//
// Most of the ground in streets and squares is level and has nothing on it. Squares of half a metre where that is so are
// remembered together with their height; only elsewhere everything has to be looked at closely each time.

import { NearField } from '../core/near_field.js';
import { WORLD } from '../shared/world_config.js';

/** A little slimmer than the player, and unwilling to climb: a verandah is something to sit on, not to walk over. */
const BODY = Object.freeze({ radius: 0.25, height: 1.75, stepUp: 0.2 });
/** Only these are sat on: house verandahs and steps, never a shrine, a gate or a monument. */
const SEATS = /^(verandah|steps|bench|seat)\b/;

/** For rays: whatever moves lets them through. */
export const MOVING = Object.freeze({ ground: false, ignore: (tag) => /^(person|vehicle|wares|luggage|animal)/.test(tag) });

/** And for rays that ask for houses and the walls round plots only, which one cannot walk round in two steps. */
export const BUILT = Object.freeze({ ground: false, ignore: (tag) => !/^(building|landmark|plot:(?!post))/.test(tag) });

/** Metres above the ground up to which something is taken for a floor when nobody has walked there: a threshold, not a crate. */
const FLOOR = 0.17;

/**
 * The map draws the coast at high water, and everything beyond that line is sea. But the beach goes on there: people walk on it
 * down to the water, and into it as long as it is not deeper than this, in metres.
 */
const SHINS = 0.35;
const deep = ({ surface, y }) => surface.kind === 'water' && !(surface.level === WORLD.seaLevel && y > surface.level - SHINS);

const SQUARE = 0.5;
const PAGE = 64; // squares along the side of a page
const UNKNOWN = -1e9;

export class Walls {
  /**
   * @param {any} world CollisionWorld, or a stand-in with standAt(x, z, y) -> feet height | null; null: flat open ground
   * @param {number} [radius] of the body
   */
  constructor(world, radius = BODY.radius) {
    this.world = world;
    this.near = null;
    if (world?.collect && world.baseAt) {
      this.near = new NearField({ ...BODY, radius });
      this.near.heedMovers = false;
      /** A body so wide that if it fits in the middle of a square, a person fits anywhere in it. */
      this.wide = new NearField({ ...BODY, radius: radius + SQUARE * Math.SQRT1_2 + 0.01 });
      this.wide.heedMovers = false;
      /** @type {Map<number, {key: number, version: number, level: Float32Array}>} */
      this.pages = new Map();
      this.page = null;
      this.probe = world.baseAt(0, 0);
    }
    this.ground = {};
  }

  /**
   * Feet height at (x, z) for somebody coming from height y; NaN where there is no room, or deep water. Ground that is not loaded
   * yet counts as open, at the height of the terrain: people out there keep to the middle of what is known to be free.
   */
  standAt(x, z, y) {
    const { world, near } = this;
    if (world === null || world === undefined) return 0;
    if (near === null) return world.standAt(x, z, y) ?? NaN;
    const level = this.#level(x, z);
    if (Math.abs(level - y) < 1.2) return level;
    const base = world.baseAt(x, z, this.probe);
    if (base.missing !== null) return base.missing === 'tile-not-loaded' ? (world.terrain.heightAt(x, z) ?? NaN) : NaN;
    if (deep(base)) return NaN;
    near.ensure(world, x, z, 0);
    const feet = near.rest(x, z, Math.max(y, base.y), base.y);
    return near.obstruction(x, z, feet) < 0 ? feet : NaN;
  }

  /** Feet height of somebody who is put at (x, z): on the ground or a low floor, not on top of boxes and tables; NaN where there is no room. */
  floorAt(x, z) {
    if (!this.near) return this.standAt(x, z, 1);
    const level = this.#level(x, z);
    if (Number.isFinite(level)) return level;
    const feet = this.standAt(x, z, -Infinity);
    if (Number.isFinite(feet)) return feet;
    const base = this.world.baseAt(x, z, this.probe);
    return base.missing === null ? this.standAt(x, z, base.y + FLOOR) : NaN;
  }

  /** Height of the ground in the square around a point, if it is level and a person fits anywhere in it; else NaN. */
  #level(x, z) {
    const { world } = this;
    const i = Math.floor(x / SQUARE);
    const j = Math.floor(z / SQUARE);
    const key = Math.floor(i / PAGE) * 65536 + Math.floor(j / PAGE);
    let { page } = this;
    if (page === null || page.key !== key) {
      page = this.pages.get(key) ?? null;
      if (page === null) {
        if (this.pages.size > 60) this.pages.clear();
        page = { key, version: world.version, level: new Float32Array(PAGE * PAGE).fill(UNKNOWN) };
        this.pages.set(key, page);
      }
      this.page = page;
    }
    if (page.version !== world.version) {
      const [x0, z0] = [Math.floor(i / PAGE) * PAGE * SQUARE, Math.floor(j / PAGE) * PAGE * SQUARE];
      const size = PAGE * SQUARE;
      if (world.lastChange(x0 - 2, z0 - 2, x0 + size + 2, z0 + size + 2) > page.version) page.level.fill(UNKNOWN);
      page.version = world.version;
    }
    const k = (((j % PAGE) + PAGE) % PAGE) * PAGE + (((i % PAGE) + PAGE) % PAGE);
    let level = page.level[k];
    if (level === UNKNOWN) level = page.level[k] = this.#measure((i + 0.5) * SQUARE, (j + 0.5) * SQUARE);
    return level === UNKNOWN ? NaN : level;
  }

  #measure(x, z) {
    const { world, wide, probe } = this;
    const base = world.baseAt(x, z, probe);
    if (base.missing !== null) return UNKNOWN;
    if (deep(base)) return NaN;
    const { y } = base;
    const half = SQUARE * 0.499;
    for (let k = 0; k < 4; k++) {
      const corner = world.baseAt(x + (k & 1 ? half : -half), z + (k & 2 ? half : -half), probe);
      if (corner.missing !== null) return UNKNOWN;
      if (deep(corner) || Math.abs(corner.y - y) > 0.015) return NaN;
    }
    wide.ensure(world, x, z, 0);
    return Math.abs(wide.rest(x, z, y, y) - y) < 1e-3 && wide.obstruction(x, z, y) < 0 ? y : NaN;
  }

  /** Is the ground here known, so that standAt() means something? */
  knows(x, z) {
    return this.near === null || this.world.baseAt(x, z, this.probe).missing === null;
  }

  /**
   * A ledge to sit on, looking from (x, z) in the direction (dx, dz).
   * @returns {{x: number, z: number, height: number} | null} its front edge, and its height above the ground before it
   */
  ledge(x, z, y, dx, dz, reach) {
    const { world } = this;
    if (this.near === null || !world.groundAt) return null;
    for (let d = 0.3; d <= reach; d += 0.12) {
      const g = world.groundAt(x + dx * d, z + dz * d, y + 0.25, this.ground);
      if (g === null) return null;
      const height = g.y - y;
      if (height < 0.12) continue;
      if (height < 0.35 || height > 0.58 || !SEATS.test(g.tag)) return null;
      // Deep enough to sit on, and just as high there.
      const back = world.groundAt(x + dx * (d + 0.32), z + dz * (d + 0.32), y + 0.25, {});
      return back !== null && Math.abs(back.y - g.y) < 0.03 ? { x: x + dx * (d - 0.06), z: z + dz * (d - 0.06), height } : null;
    }
    return null;
  }
}
