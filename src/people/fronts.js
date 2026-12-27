// Where something is sold or done: shops with goods or an awning in front of them, tables, carts, tea stalls, cabins, goods on a
// mat, bicycle repairs, stands for shoes; and where one stops for something else: benches, bus stops, shrines, wells.
//
// Houses and street furniture do not say so themselves. They are recognised by the names and shapes of their solids in the
// collision world, one square of 20 m at a time, each of them once. What comes out are places to stand: for customers in
// front of the goods, looking at them, and for sellers behind their tables. In the open shops of the houses there is a solid for
// the seller himself, `seller:<house>#<number>@<yaw in degrees>`: a seat, or a board as thin as a hand for somebody who stands.

import { DEG, span } from './mathx.js';
import { MOVING } from './walls.js';

const SQUARE = 20;
/** Metres around a customer that are free when he has a front to himself. */
const BESIDE = 0.66;
const ADULT = 0.22;

/** Where whoever works there is: [to the side, ahead, turned by], the first free place; where others stand, and how far away. */
const OTHERS = {
  'prop:mat': { kind: 'mat', seller: [], act: 'vend_ground', buyers: [-0.4, 0.42], apart: 0.36 },
  'prop:repair': { kind: 'repair', seller: [[0.35, 0.92, Math.PI], [-0.4, 0.95, Math.PI], [0, 1.1, Math.PI], [1.4, 0.2, -1.4]], act: 'squat', buyers: [-0.62], apart: 0.5 },
  'prop:shoe_stand': { kind: 'shoes', seller: [[1.62, 0.1, -0.5], [-1.62, 0.1, 0.5], [1.7, 0.4, -0.6], [-1.7, 0.4, 0.6]], buyers: [-0.6, 0.55], apart: 0.34 },
  'prop:kiosk': { kind: 'kiosk', buyers: [0.46], apart: 0.4 },
  'prop:hand_pump': { kind: 'water', buyers: [0], apart: 0.5 },
  'prop:tap': { kind: 'water', buyers: [0], apart: 0.4 },
  'prop:well': { kind: 'water', buyers: [0.3], apart: 0.32 },
};

/** Barricades that keep a part of a square free: people stand along them and look over them. */
const RAIL = 'prop:barricade_plaza';
const HOUSE = { ground: false, ignore: (tag) => !/^(building|landmark)/.test(tag) };
const SHOP = /^seller:[^@]*@(-?\d+(?:\.\d+)?)$/;

/**
 * @typedef {object} Spot
 * @property {number} x @property {number} y @property {number} z feet
 * @property {number} yaw where one looks: at the goods, or away from the seat
 * @property {'shop' | 'table' | 'cart' | 'tea' | 'cabin' | 'bench' | 'mat' | 'repair' | 'shoes' | 'kiosk' | 'shrine' | 'water' | 'stop'} kind
 * @property {string | string[] | null} [act] of a seller: his posture, or several in turn, null: stands about; otherwise he works at a table
 * @property {string} [role] of whoever is always there, if he sells nothing
 * @property {number} [height] of a seat
 * @property {boolean} [sure] of a seller: his place belongs to the goods, whatever is close to it
 * @property {number} [light] of a seller in a house: share of the light of the sky that gets there
 * @property {{x: number, z: number}} [door] of a seller in a house: from where he can be seen
 * @property {boolean} [manned] of a customer's place: the counter of a shop with somebody behind it
 */
/** Whoever sells from a mat sits so far behind its middle; in the town on a low board. */
export const SEAT = 0.72;
/** Of somebody who sits with his feet on the floor: height of the seat, and where his feet are before its middle; SEAT in poses.js. */
const LEGS = { height: 0.41, behind: 0.32 };
const BOARD = 0.05;
/** In a cabin: metres behind the middle of its solid, which reaches from its back to the edge of the counter, and floor above the ground. */
const INSIDE = { back: 0.1, floor: 0.18 };
/** How far the counter of a shop reaches into the house, metres from its front: COUNTER in src/arch/shops.js. */
export const COUNTER = 0.62;
/** Share of the sky's light that gets behind a counter, and into a cabin. */
const LIGHT = { shop: 0.3, cabin: 0.45 };

export class Fronts {
  /**
   * @param {any} world CollisionWorld @param {import('./walls.js').Walls} walls
   * @param {import('../core/nav.js').NavGraph} nav tells on which side of a stall the street is
   */
  constructor(world, walls, nav) {
    Object.assign(this, { world, walls, nav });
    /** @type {Map<number, {buyers: Spot[], sellers: Spot[], seats: Spot[]}>} */
    this.squares = new Map();
  }

  #key(i, j) {
    return (i + 5000) * 10007 + j + 5000;
  }

  /**
   * Look at squares near a point that are not known yet, the nearest ones first.
   * @param {number} reach metres @param {number} most squares at a time; each costs up to a millisecond
   * @returns {Array<{buyers: Spot[], sellers: Spot[], seats: Spot[]}>} what is there
   */
  explore(x, z, reach, most) {
    const n = Math.ceil(reach / SQUARE);
    const [ci, cj] = [Math.floor(x / SQUARE), Math.floor(z / SQUARE)];
    const open = [];
    for (let i = ci - n; i <= ci + n; i++) {
      for (let j = cj - n; j <= cj + n; j++) {
        if (this.squares.has(this.#key(i, j))) continue;
        const d = span((i + 0.5) * SQUARE - x, (j + 0.5) * SQUARE - z);
        if (d < reach) open.push({ i, j, d });
      }
    }
    open.sort((a, b) => a.d - b.d);
    const out = [];
    for (const { i, j } of open) {
      if (out.length >= most) break;
      if (!this.#loaded((i + 0.5) * SQUARE, (j + 0.5) * SQUARE)) continue;
      const square = this.#look(i * SQUARE, j * SQUARE);
      this.squares.set(this.#key(i, j), square);
      out.push(square);
    }
    return out;
  }

  #loaded(x, z) {
    // The houses in front of which something stands may be in the next tile.
    return [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]].every(([a, b]) => this.walls.knows(x + a * (SQUARE / 2 + 4), z + b * (SQUARE / 2 + 4)));
  }

  /**
   * @param {'buyers' | 'seats' | 'trees' | 'rails'} what
   * @returns {Spot[]} trees: only where they stand; rails, barriers that people stand along: their middle, direction (ux, uz) and half their length
   */
  near(x, z, radius, what = 'buyers') {
    const out = [];
    const [i0, i1] = [Math.floor((x - radius) / SQUARE), Math.floor((x + radius) / SQUARE)];
    const [j0, j1] = [Math.floor((z - radius) / SQUARE), Math.floor((z + radius) / SQUARE)];
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) for (const s of this.squares.get(this.#key(i, j))?.[what] ?? []) if (span(s.x - x, s.z - z) < radius) out.push(s);
    }
    return out;
  }

  /** All that is sold in a square. */
  #look(x0, z0) {
    const out = { buyers: [], sellers: [], seats: [], trees: [], rails: [] };
    const found = [];
    this.world.collect(x0 - 8, z0 - 8, x0 + SQUARE + 8, z0 + SQUARE + 8, {
      add: (s, i) => {
        const tag = s.tagAt(i);
        if (tag === RAIL) {
          const { x, z, ux, uz, along } = shapeOf(s, i);
          if (x >= x0 && x < x0 + SQUARE && z >= z0 && z < z0 + SQUARE && along > 0.5) out.rails.push({ x, z, ux, uz, along });
          return;
        }
        // What is shut, packed up or only parked has other names: prop:shut_cabin, prop:parked_cart, prop:packed, prop:barrow.
        const seller = SHOP.exec(tag);
        const kind = seller ? 'seller' : /^(goods|awning|bench|prop:(?:stall|cart|cabin|bench|mat|repair|shoe_stand|kiosk|shrine|hand_pump|tap|well|shelter)$|plot:bench$|plot:kerb$|landmark:[^:]+:shelter-bench$|(?:prop|plot|landmark:[^:]+):tree$)/.exec(tag)?.[1];
        if (kind) found.push({ kind, tag, y0: s.y0[i], y1: s.y1[i], ...shapeOf(s, i), turn: seller ? Number(seller[1]) * DEG : 0 });
      },
    });
    const here = (q) => q.x >= x0 && q.x < x0 + SQUARE && q.z >= z0 && q.z < z0 + SQUARE;
    // Whoever buys stands before the seller rather than before a crate beside him.
    for (const q of found) if (q.kind === 'seller' && here(q)) this.#shop(q, out);
    for (const q of found) {
      if (!here(q)) continue;
      if (q.kind === 'goods') this.#crate(q, out);
      else if (/:(shelter-)?bench$/.test(q.kind)) this.#bench(q, found, out);
      else if (q.kind === 'plot:kerb') this.#roundTree(q, out);
      else if (q.kind.endsWith(':tree')) out.trees.push({ x: q.x, z: q.z });
      else if (q.kind === 'prop:shrine') this.#shrine(q, found, out);
      else if (q.kind === 'prop:shelter') this.#stop(q, found, out);
      else if (OTHERS[q.kind]) this.#other(q, OTHERS[q.kind], out);
      else if (q.kind.startsWith('prop:')) this.#stall(q, out);
    }
    this.#awnings(found.filter((q) => q.kind === 'awning'), here, out);
    return out;
  }

  /** The first place where one can stand, going from (x, z) in the direction (dx, dz), and which way one looks back. */
  #before(x, z, dx, dz, from, to, y) {
    for (let d = from; d <= to; d += 0.08) {
      const [px, pz] = [x + dx * d, z + dz * d];
      const feet = this.walls.standAt(px, pz, y);
      if (Number.isFinite(feet) && feet < y + 0.3) return { x: px, y: feet, z: pz, yaw: Math.atan2(-dx, -dz) };
    }
    return null;
  }

  #house(x, y, z, dx, dz, reach) {
    return this.world.raycast([x, y, z], [dx, 0, dz], reach, HOUSE)?.dist ?? Infinity;
  }

  #add(list, spot, kind) {
    if (!spot || list.some((q) => span(q.x - spot.x, q.z - spot.z) < 0.6)) return;
    list.push({ ...spot, kind });
  }

  /**
   * An open shop in a house: whoever sells there is on his seat, or stands on a board with a hand on the counter. The house is one
   * solid, shop and all, so its front tells where the counter ends.
   */
  #shop(q, out) {
    const [nx, nz] = [Math.sin(q.turn), Math.cos(q.turn)];
    const reach = 2.3; // metres; the seat is up to 1.5 m behind the front
    const hit = this.world.raycast([q.x + nx * reach, q.y0 + 1.2, q.z + nz * reach], [-nx, 0, -nz], reach, HOUSE);
    const front = hit && hit.dist > 0.05 ? reach - hit.dist : COUNTER + 0.65;
    const counter = front - COUNTER; // from the middle of the seat
    const high = q.y1 - q.y0;
    const at = (ahead, y) => ({ x: q.x + nx * ahead, y, z: q.z + nz * ahead });
    // Low seats are for crossed legs. From one as high as a chair the legs hang down to the floor.
    const [place, act] = high < 0.15 ? [at(Math.max(0, counter - 0.3), q.y0), ['counter', 'counter', 'vend', 'look']]
      : high > 0.36 && Math.round(q.x * 10 + q.z * 10) % 3 !== 0 ? [at(LEGS.behind, q.y1 - LEGS.height), ['sit', 'sit', 'sit_talk']]
        : [at(0.04, q.y1), ['ground', 'ground', 'vend_ground']];
    out.sellers.push({ ...place, yaw: q.turn, kind: 'shop', act, sure: true, light: LIGHT.shop, door: at(front + 0.4, q.y0) });
    const buyer = this.#before(q.x, q.z, nx, nz, front + ADULT + 0.08, front + 1.8, q.y0 - 0.25);
    this.#add(out.buyers, buyer && { ...buyer, manned: true }, 'shop');
  }

  /** Goods on the platform of a shop: the customer stands in front of them. */
  #crate(q, out) {
    let wall = Infinity;
    let at = null;
    for (const [dx, dz] of [[q.ux, q.uz], [-q.ux, -q.uz], [q.uz, -q.ux], [-q.uz, q.ux]]) {
      const d = this.#house(q.x, q.y1 + 0.25, q.z, dx, dz, 2.4);
      if (d < wall) {
        wall = d;
        at = [-dx, -dz];
      }
    }
    if (at) this.#add(out.buyers, this.#before(q.x, q.z, at[0], at[1], Math.min(q.along, q.across) + ADULT + 0.06, 2.2, q.y0 - 0.25), 'shop');
  }

  /** Two poles that carry one awning: the customer stands between them and the shop. */
  #awnings(poles, here, out) {
    const taken = new Set();
    for (const a of poles) {
      if (taken.has(a)) continue;
      let least = 8;
      let b = null;
      for (const c of poles) {
        const d = span(a.x - c.x, a.z - c.z);
        if (c === a || taken.has(c) || c.tag !== a.tag || Math.abs(c.y1 - a.y1) > 0.01 || d < 1.2 || d >= least) continue;
        least = d;
        b = c;
      }
      if (!b) continue;
      taken.add(a).add(b);
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      if (!here(mid)) continue;
      let [nx, nz] = [-(b.z - a.z) / least, (b.x - a.x) / least];
      const y = a.y1 - 0.5;
      const [one, other] = [this.#house(mid.x, y, mid.z, nx, nz, 4), this.#house(mid.x, y, mid.z, -nx, -nz, 4)];
      const wall = Math.min(one, other);
      if (wall === Infinity) continue;
      if (one < other) [nx, nz] = [-nx, -nz]; // away from the house
      const [wx, wz] = [mid.x - nx * wall, mid.z - nz * wall];
      this.#add(out.buyers, this.#before(wx, wz, nx, nz, ADULT + 0.12, wall + 0.5, a.y0 + 0.3), 'shop');
    }
  }

  /** Tables, carts and cabins. */
  #stall(q, out) {
    if (q.along < 0.75) return;
    const [nx, nz] = this.#frontOf(q);
    const [tx, tz] = [nz, -nx];
    const y = q.y0 + 0.1;
    const kind = q.kind === 'prop:cart' ? 'cart' : q.kind === 'prop:cabin' ? 'cabin' : q.along < 1 ? 'tea' : 'table';
    if (kind === 'cabin') {
      const [x, z] = [q.x + tx * 0.12 - nx * INSIDE.back, q.z + tz * 0.12 - nz * INSIDE.back];
      out.sellers.push({ x, y: y + INSIDE.floor, z, yaw: Math.atan2(nx, nz), kind, sure: true, light: LIGHT.cabin });
    } else {
      for (const [side, back] of [[0.15, 0.4], [-0.2, 0.4], [0.4, 0.45], [-0.5, 0.45], [0.15, 0.6]]) {
        const [x, z] = [q.x + tx * side - nx * (q.across + back), q.z + tz * side - nz * (q.across + back)];
        const feet = this.walls.standAt(x, z, y);
        if (!Number.isFinite(feet)) continue;
        out.sellers.push({ x, y: feet, z, yaw: Math.atan2(nx, nz), kind });
        break;
      }
    }
    for (const side of kind === 'table' ? [-0.52, 0.5] : kind === 'tea' ? [0.95, -0.95] : [0.15]) {
      this.#add(out.buyers, this.#before(q.x + tx * side, q.z + tz * side, nx, nz, q.across + ADULT + 0.12, q.across + 0.9, y), kind);
    }
  }

  /** The side of its customers: that of +z in its own frame, or, if it has none, the longer side towards the nearest way. */
  #frontOf(q) {
    if (q.front) return q.front;
    const way = this.nav.nearest(q.x, q.z, { maxDist: 45 });
    const [nx, nz] = [q.uz, -q.ux];
    return way && (way.x - q.x) * nx + (way.z - q.z) * nz < 0 ? [-nx, -nz] : [nx, nz];
  }

  /** Goods on a mat, bicycle repairs, a stand for shoes, a booth, a pump: who is busy there, and where others stop. */
  #other(q, { kind, seller = [], act = null, buyers, apart }, out) {
    const [nx, nz] = this.#frontOf(q);
    const [tx, tz] = [nz, -nx];
    const y = q.y0 + 0.1;
    if (kind === 'mat') {
      const feet = this.walls.standAt(q.x - nx * (q.across + 0.4), q.z - nz * (q.across + 0.4), y);
      if (Number.isFinite(feet)) out.sellers.push({ x: q.x - nx * SEAT, y: feet + BOARD, z: q.z - nz * SEAT, yaw: Math.atan2(nx, nz), kind, act, sure: true });
    }
    for (const [side, ahead, turn] of seller) {
      const [x, z] = [q.x + tx * side + nx * ahead, q.z + tz * side + nz * ahead];
      const feet = this.walls.standAt(x, z, y);
      if (!Number.isFinite(feet)) continue;
      out.sellers.push({ x, y: feet, z, yaw: Math.atan2(nx, nz) + turn, kind, act });
      break;
    }
    for (const side of buyers) this.#add(out.buyers, this.#before(q.x + tx * side, q.z + tz * side, nx, nz, q.across + apart, q.across + apart + 0.7, y), kind);
  }

  /** In front of the step of a small shrine, looking at its door. */
  #shrine(q, found, out) {
    if (q.y1 - q.y0 > 0.4 || q.along > 0.7) return; // not the step
    const body = found.find((o) => o.kind === q.kind && o.y1 - o.y0 > 2 && span(o.x - q.x, o.z - q.z) < 2.5);
    if (!body) return;
    const d = span(q.x - body.x, q.z - body.z);
    const [nx, nz] = [(q.x - body.x) / d, (q.z - body.z) / d];
    const at = [-0.36, 0.36].map((side) => this.#before(q.x + nz * side, q.z - nx * side, nx, nz, 0.75, 1.8, q.y0 + 0.1));
    // Few people pass by there: one has stopped already.
    if (at[0]) out.sellers.push({ ...at[0], kind: 'shrine', act: null, role: 'pilgrim' });
    this.#add(out.buyers, at[1], 'shrine');
  }

  /** Under the roof of a bus stop, before its bench, looking down the street. */
  #stop(q, found, out) {
    if (q.along < 1.5) return; // one of its posts
    const bench = found.find((o) => o.kind === 'prop:bench' && span(o.x - q.x, o.z - q.z) < 1);
    if (!bench) return;
    const [nx, nz] = Math.sign((bench.x - q.x) * q.uz - (bench.z - q.z) * q.ux) < 0 ? [-q.uz, q.ux] : [q.uz, -q.ux];
    for (const side of [-1.3, 0.4, 1.5]) {
      const spot = this.#before(q.x + nz * side, q.z - nx * side, nx, nz, 1.15, 1.9, q.y0 + 0.1);
      if (!spot) continue;
      const waiting = { ...spot, yaw: spot.yaw + Math.PI };
      if (side < 0) out.sellers.push({ ...waiting, kind: 'stop', act: null, role: 'traveller' });
      else this.#add(out.buyers, waiting, 'stop');
    }
  }

  /** Seats on a bench, on the side where there is room for the legs: away from its back, or in front. */
  #bench(q, found, out) {
    let [nx, nz] = this.#frontOf(q);
    if (Math.abs(nx * q.ux + nz * q.uz) > 0.7) [nx, nz] = [q.uz, -q.ux]; // made lengthwise
    const back = found.find((o) => o !== q && o.kind === q.kind && o.y0 > q.y0 + 0.3 && span(o.x - q.x, o.z - q.z) < 0.6);
    if (back && (q.x - back.x) * nx + (q.z - back.z) * nz < 0) [nx, nz] = [-nx, -nz];
    for (const turn of back ? [1] : [1, -1]) {
      const [dx, dz] = [nx * turn, nz * turn];
      const seats = (q.along > 1.1 ? [-0.72, 0, 0.72] : q.along > 0.6 ? [-0.33, 0.33] : [0])
        .map((side) => this.#seat(q.x + q.ux * side, q.z + q.uz * side, dx, dz, q.across, q.y1)).filter(Boolean);
      if (seats.length) {
        out.seats.push(...seats);
        return;
      }
    }
  }

  /** The kerb round a tree, if it is high enough to sit on. */
  #roundTree(q, out) {
    if (q.across < 0.75 || q.along > 2.4 || q.along > 1.3 * q.across) return;
    const n = Math.floor((2 * Math.PI * (q.across + 0.42)) / 0.95);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 2 * Math.PI;
      const seat = this.#seat(q.x, q.z, Math.sin(a), Math.cos(a), q.across, q.y1);
      if (seat) out.seats.push(seat);
    }
  }

  /** Where one stands before sitting down on something: `deep` metres from (x, z) to its edge in the direction (dx, dz). */
  #seat(x, z, dx, dz, deep, top) {
    const at = { x: x + dx * (deep + 0.42), z: z + dz * (deep + 0.42) };
    const y = this.walls.floorAt(at.x, at.z);
    const height = top - y;
    return height > 0.34 && height < 0.56 ? { ...at, y, yaw: Math.atan2(dx, dz), height, kind: 'bench' } : null;
  }

  /** A second place beside a customer, for whoever is with him. @param {1 | -1} side */
  beside(spot, side) {
    const [x, z] = [spot.x + Math.cos(spot.yaw) * BESIDE * side, spot.z - Math.sin(spot.yaw) * BESIDE * side];
    const y = this.walls.standAt(x, z, spot.y);
    return Number.isFinite(y) ? { ...spot, x, y, z, yaw: spot.yaw + 0.22 * side } : null;
  }

  /** Can one walk from one place to another without a house or a wall in between? */
  open(ax, az, bx, bz, y) {
    const d = span(bx - ax, bz - az);
    return d < 0.5 || this.world.raycast([ax, y + 1, az], [bx - ax, 0, bz - az], d - 0.3, MOVING) === null;
  }
}

/**
 * Middle, direction of the longer side, and half the sizes along and across it, of a rectangle or a round post. front: +z of the
 * frame in which a rectangle was made; its first side leads the other way, see boxRing() and pack_solids.js.
 */
function shapeOf(s, i) {
  const o = i * 4;
  const at = { x: (s.box[o] + s.box[o + 2]) / 2, z: (s.box[o + 1] + s.box[o + 3]) / 2, ux: 1, uz: 0, front: null, along: (s.box[o + 2] - s.box[o]) / 2, across: (s.box[o + 2] - s.box[o]) / 2 };
  let long = 0;
  let short = Infinity;
  for (let e = s.e0[i]; e < s.e1[i]; e++) {
    const [dx, dz] = [s.bx[e] - s.ax[e], s.bz[e] - s.az[e]];
    const l = span(dx, dz);
    if (l > long) Object.assign(at, { ux: dx / l, uz: dz / l });
    long = Math.max(long, l);
    short = Math.min(short, l);
  }
  if (long > 0) Object.assign(at, { along: long / 2, across: short / 2 });
  if (s.e1[i] - s.e0[i] === 4) {
    const e = s.e0[i];
    const [dx, dz] = [s.ax[e] - s.bx[e], s.az[e] - s.bz[e]];
    const l = span(dx, dz);
    at.front = [dx / l, dz / l];
  }
  return at;
}
