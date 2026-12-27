// Solids that move: vehicles, handcarts, people. Part of CollisionWorld as `world.movers`.
//
// A mover has a fixed outline and gets a new pose whenever its owner says so. Changing a pose rewrites a few numbers in
// place: no tile is rebuilt and nobody's cached surroundings become invalid. Queries simply look at all movers, which is
// the cheapest thing to do for the few hundred that are ever close enough to the player to matter.
//
//   const id = world.movers.add({ ring: boxRing(0, 0, 0.7, 1.4), y1: 1.8 }, 'vehicle:42');   // outline faces +z
//   world.movers.move(id, x, groundY, z, yaw);                                               // every frame
//   world.movers.remove(id);
//
// Movers stop walkers, vehicle bodies (NearField), rays, standAt() and nearestRoom(). They are not ground: groundAt()
// and baseAt() ignore them, and nobody steps up onto one. Someone who falls onto one does land on it.
//
// The arrays are laid out like those of SolidBlock, so the same code tests both.

import { withWinding } from '../shared/polygon.js';
import { CYLINDER, PRISM, footprintContains } from './solid_block.js';

/** Corners per outline. */
const MAX_CORNERS = 8;

const larger = (array, size) => {
  const out = new array.constructor(size);
  out.set(array);
  return out;
};

export class Movers {
  constructor() {
    /** Slots in use lie below this. */
    this.size = 0;
    this.live = 0;
    /** Changes with every pose, so that a standing walker notices that something has moved. */
    this.version = 0;
    /** @type {number[]} */
    this.vacant = [];
    this.tags = [];

    this.capacity = 0;
    const f = () => new Float64Array(0);
    /** 0 vacant, 1 waiting for its first pose, 2 placed */
    this.state = new Uint8Array(0);
    this.type = new Uint8Array(0);
    this.bottom = f(); // heights above the pose
    this.top = f();
    this.localX = f(); // outline, MAX_CORNERS per slot
    this.localZ = f();
    this.y0 = f();
    this.y1 = f();
    this.low = this.y1;
    this.a = f();
    this.b = f();
    this.c = f();
    this.box = f();
    this.e0 = new Int32Array(0);
    this.e1 = new Int32Array(0);
    this.ax = f();
    this.az = f();
    this.bx = f();
    this.bz = f();
  }

  /**
   * @param {{ring?: Array<[number, number]>, radius?: number, y0?: number, y1: number}} shape outline around the origin,
   *   facing +z like every prototype (at most 8 corners), or a circle; heights are relative to the pose
   * @param {string} tag what a walker is told it bumped into, e.g. 'vehicle:42'
   * @returns {number} id for move() and remove(); it is not solid before the first move()
   */
  add({ ring = null, radius = 0, y0 = 0, y1 }, tag) {
    if (typeof tag !== 'string' || !tag) throw new Error('Movers: a mover needs a tag');
    if (!(y1 > y0)) throw new Error(`Movers: "${tag}" has no height`);
    if (ring ? ring.length < 3 || ring.length > MAX_CORNERS : !(radius > 0)) throw new Error(`Movers: "${tag}" has no usable outline`);
    if (this.vacant.length === 0 && this.size === this.capacity) this.#grow();
    const id = this.vacant.pop() ?? this.size++;
    this.live++;
    this.state[id] = 1;
    this.tags[id] = tag;
    this.bottom[id] = y0;
    this.top[id] = y1;
    this.e0[id] = id * MAX_CORNERS;
    this.e1[id] = this.e0[id];
    if (ring) {
      this.type[id] = PRISM;
      withWinding(ring, true).forEach(([x, z]) => {
        this.localX[this.e1[id]] = x;
        this.localZ[this.e1[id]++] = z;
      });
    } else {
      this.type[id] = CYLINDER;
      this.c[id] = radius;
    }
    return id;
  }

  /** New pose: position of the origin of the outline (y = ground under it) and yaw as in mesh_builder.rotationY. */
  move(id, x, y, z, yaw = 0) {
    if (!this.has(id)) throw new Error(`Movers: no mover ${id}`);
    const k = id * 4;
    this.y0[id] = y + this.bottom[id];
    this.y1[id] = y + this.top[id];
    this.state[id] = 2;
    this.version++;
    if (this.type[id] === CYLINDER) {
      const r = this.c[id];
      this.a[id] = x;
      this.b[id] = z;
      this.box[k] = x - r;
      this.box[k + 1] = z - r;
      this.box[k + 2] = x + r;
      this.box[k + 3] = z + r;
      return;
    }
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const { ax, az, bx, bz, localX, localZ } = this;
    const from = this.e0[id];
    const to = this.e1[id];
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (let e = from, last = to - 1; e < to; last = e++) {
      const px = x + cos * localX[e] + sin * localZ[e];
      const pz = z - sin * localX[e] + cos * localZ[e];
      ax[e] = px;
      az[e] = pz;
      bx[last] = px;
      bz[last] = pz;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    this.box[k] = minX;
    this.box[k + 1] = minZ;
    this.box[k + 2] = maxX;
    this.box[k + 3] = maxZ;
  }

  /** @returns {boolean} whether it was there */
  remove(id) {
    if (!this.has(id)) return false;
    this.state[id] = 0;
    this.tags[id] = '';
    this.vacant.push(id);
    this.live--;
    this.version++;
    if (this.live === 0) this.clear();
    return true;
  }

  clear() {
    this.state.fill(0);
    this.vacant.length = 0;
    this.size = 0;
    this.live = 0;
    this.version++;
  }

  has(id) {
    return id >= 0 && id < this.size && this.state[id] !== 0;
  }

  tagAt(id) {
    return this.tags[id];
  }

  /** Movers belong to no tile, so none is listed twice. */
  straddles() {
    return false;
  }

  /** Is (x, z) inside the outline of a mover? */
  contains(id, x, z) {
    return footprintContains(this, id, x, z);
  }

  /** Call sink.add(movers, id) for every placed mover whose bounds overlap the rectangle. */
  collect(minX, minZ, maxX, maxZ, sink) {
    const { state, box, size } = this;
    for (let i = 0; i < size; i++) {
      const k = i * 4;
      if (box[k] > maxX || box[k + 2] < minX || box[k + 1] > maxZ || box[k + 3] < minZ || state[i] !== 2) continue;
      sink.add(this, i);
    }
  }

  #grow() {
    const size = Math.max(64, this.capacity * 2);
    this.capacity = size;
    for (const name of ['state', 'type', 'bottom', 'top', 'y0', 'y1', 'a', 'b', 'c', 'e0', 'e1']) this[name] = larger(this[name], size);
    this.low = this.y1;
    this.box = larger(this.box, size * 4);
    for (const name of ['localX', 'localZ', 'ax', 'az', 'bx', 'bz']) this[name] = larger(this[name], size * MAX_CORNERS);
  }
}
