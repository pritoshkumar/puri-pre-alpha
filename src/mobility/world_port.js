// The questions mobility asks about the ground and solids, answered by the native CollisionWorld and its NearField.
// Nothing is reimplemented here: a rider's body is tested as native discs along the vehicle.

import { NearField, WORLD, boxRing, prism } from './native.js';
import { toWorld } from './frame.js';

/** A wheel climbs this much; a kerb (0.15 m) stops it. MODELLED. */
export const WHEEL_STEP = 0.1;

export class WorldPort {
  /** @param {import('../core/collision_world.js').CollisionWorld} world */
  constructor(world) {
    this.world = world;
    this.fields = new Map();
    /** how to remove each parked vehicle again. @type {Map<string, () => void>} */
    this.parked = new Map();
  }

  /**
   * A parked vehicle of the player is solid for everyone. Tag: 'vehicle:<id>'. Uses the native movers where
   * CollisionWorld offers them, else a small tile of its own, which costs a refresh of cached surroundings.
   */
  park(id, pose, { body }) {
    this.unpark(id);
    const tag = `vehicle:${id}`;
    const { movers } = this.world;
    if (movers) {
      const mover = movers.add({ ring: boxRing(0, 0, body.width / 2, body.length / 2), y1: body.height }, tag);
      movers.move(mover, pose.x, pose.y, pose.z, pose.yaw);
      this.parked.set(id, () => movers.remove(mover));
    } else {
      const ring = boxRing(pose.x, pose.z, body.width / 2, body.length / 2, pose.yaw);
      this.world.addTile(`mobility:${id}`, { colliders: [prism(ring, pose.y, pose.y + body.height, tag)] });
      this.parked.set(id, () => this.world.removeTile(`mobility:${id}`));
    }
  }

  unpark(id) {
    this.parked.get(id)?.();
    this.parked.delete(id);
  }

  surfaceAt(x, z) {
    return this.world.surfaceAt(x, z);
  }

  /** Street-level height, or null when nothing is loaded there. */
  groundY(x, z) {
    const base = this.world.baseAt(x, z);
    return base.missing === null ? base.y : null;
  }

  /** Feet height of a person at (x, z) coming from y, or null when a person does not fit there. */
  standAt(x, z, y) {
    return this.world.standAt(x, z, y);
  }

  nearestRoom(x, z, y, maxDist) {
    return this.world.nearestRoom(x, z, y, maxDist);
  }

  /** Is the straight way from a to b ({x, y, z}, y = feet) free of solids, not counting the vehicle with this tag? */
  clearWay(a, b, ownTag = null) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) return true;
    const y = Math.min(a.y, b.y);
    const options = { ground: false, ignore: ownTag === null ? null : (tag) => tag === ownTag };
    for (const h of [WORLD.player.stepUp + 0.05, 1, 1.6]) {
      for (const side of [-0.2, 0, 0.2]) {
        const ox = (dz / d) * side;
        const oz = (-dx / d) * side;
        if (this.world.raycast([a.x + ox, y + h, a.z + oz], [dx, 0, dz], d, options)) return false;
      }
    }
    return true;
  }

  /** Free distance sideways, up to maxDist. */
  free(x, y, z, dx, dz, maxDist) {
    return this.world.raycast([x, y + 0.6, z], [dx, 0, dz], maxDist, { ground: false })?.dist ?? maxDist;
  }

  /**
   * What a vehicle body with its rider would be stuck in at this pose, or null when it fits.
   * @returns {string | null} tag of the solid
   */
  bodyHits(pose, y, mode, height = 1.75) {
    return this.#stuck(pose, y, mode, height, () => null);
  }

  /**
   * What keeps a vehicle body with its rider from moving from one pose to the next, or null: everything that it would get
   * deeper into. Something may have come to the vehicle, an animal that stretches out beside it or somebody who walks into
   * it, and that must not hold it when it moves away.
   * @param {{x: number, y: number, z: number, yaw: number}} from where it is @param {{x: number, z: number, yaw: number}} to
   * @returns {string | null} tag of the solid
   */
  inTheWay(from, to, y, mode, height = 1.75) {
    return this.#stuck(to, y, mode, height, (field, reach) => {
      const ends = (pose) => [...toWorld(pose, 0, -reach), ...toWorld(pose, 0, reach)];
      const [was, is] = [ends(from), ends(to)];
      return (s) => {
        const touched = field.y0[s] < from.y + height && field.y1[s] > from.y ? Math.max(0, field.reachInto(s, ...was)) : 0;
        return field.reachInto(s, ...is) > touched + 1e-6;
      };
    });
  }

  /** The body is tested as upright discs along the vehicle. `counting` says which of the solids found count, null for all. */
  #stuck(pose, y, mode, height, counting) {
    const radius = mode.body.width / 2;
    const key = `${radius} ${height}`;
    let field = this.fields.get(key);
    if (!field) this.fields.set(key, (field = new NearField({ radius, height, stepUp: WHEEL_STEP })));
    const reach = mode.body.length / 2 - radius;
    const count = Math.max(2, Math.ceil(reach / radius));
    field.version = -1; // look afresh: vehicles move without changing the world's version
    field.ensure(this.world, pose.x, pose.z, reach);
    const counts = counting(field, reach);
    for (let k = 0; k <= count; k++) {
      const [x, z] = toWorld(pose, 0, -reach + (2 * reach * k) / count);
      const s = field.obstruction(x, z, y, counts);
      if (s >= 0) return field.tag[s];
    }
    return null;
  }
}
