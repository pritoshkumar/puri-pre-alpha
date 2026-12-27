// Overhead lines: along the rows of poles, from row to row at crossings, to the houses, and from house to house in lanes that
// have no room for poles. MODELLED like the poles themselves.
//
// Every line keeps HEIGHT above what is below it, and none passes through a house. Lines inside a tile depend on that tile
// alone; only spans of a row cross its border (poles.js).

import { placement } from '../shared/mesh_builder.js';
import { Rng } from '../shared/rng.js';
import { areaOf, density } from './density.js';
import { houseOf } from './houses.js';
import { segmentDistance } from './lines.js';

/** Least height above a carriageway and above everything else, m. */
const HEIGHT = Object.freeze({ way: 5.6, foot: 2.7 });
/** Where wires hang on a pole: [metres in front of it, metres above the ground]. */
export const ARMS = Object.freeze({
  concrete: Object.freeze([[0.17, 7.95], [0.17, 7.7], [0.17, 7.45]]),
  steel: Object.freeze([[-0.5, 7.86], [-0.19, 7.86], [0.19, 7.86], [0.5, 7.86]]),
  bundle: Object.freeze([[0.12, 7.72]]),
});
/** Telephone and television cables below them. */
export const CABLES = Object.freeze([[0.12, 6.9], [0.12, 6.64], [0.12, 6.38]]);
const SERVICE = 7.1; // m, where lines to houses leave a pole
const REACH = Object.freeze({ link: 34, service: 21, near: 3.2, house: 15 }); // m, longest lines
const LINES = Object.freeze({ pole: 8, house: 3, most: 5, bundle: [6, 14] }); // most lines to houses from one pole, from one house; cables from pole to pole
const STRANDS = [0.003, 0.0035, 0.004, 0.005, 0.0065, 0.01]; // radii
const CORNER = 0.14; // m from the end of a front, where there is wall from top to bottom
const OUT = 0.2; // m in front of the outline of the house
const MAST = 2.4; // m above the parapet

const DARK = 0x26262a;
/** Insulation of telephone and television cables, bleached by the sun or not. */
const INSULATION = [DARK, DARK, DARK, 0x1d1f24, 0x33322f, 0x6f7376, 0x8b8d8c];
const BARE = 0x6e7071; // aluminium conductors that have hung for years

/** @typedef {{a: number[], b: number[], sag: number, r: number, color: number, far: boolean}} Line far: drawn from afar as well */

const nets = new WeakMap();

/**
 * All lines of a tile and where they end on houses.
 * @param {import('./placing.js').Plot} plot
 * @param {any[]} stands from standPoles()
 * @returns {{lines: Line[], ends: Array<{points: number[][], r: number, color: number}>, hooks: any[], boxes: Array<{at: number[], yaw: number}>}}
 *   ends: loose ends and coils at the poles
 */
export function wiresOf(plot, plan, stands, ground) {
  let net = nets.get(plot.tile);
  if (!net) nets.set(plot.tile, (net = new Net(plot, plan, stands, ground)));
  return net;
}

class Net {
  constructor(plot, plan, stands, ground) {
    Object.assign(this, { plot, common: plot.common, site: plot.site, ground, lines: [], ends: [], hooks: [], boxes: [] });
    this.poles = stands.filter((p) => p.kind === 'pole').map((p) => ({ ...p, ...p.at, y: this.#level(p.at.x, p.at.z), used: 0 }));
    this.#spans(plan.spans.get(plot.site.key) ?? []);
    this.#links();
    this.#houses();
    this.#coils(stands);
  }

  #level(x, z) {
    return this.ground(x, z) + this.site.lift(x, z);
  }

  #at(pole, [off, height]) {
    return [pole.x + Math.sin(pole.yaw) * off, (pole.y ?? this.#level(pole.x, pole.z)) + height, pole.z + Math.cos(pole.yaw) * off];
  }

  /** Along the rows. */
  #spans(spans) {
    const here = new Map(this.poles.map((p) => [p.id, p]));
    this.root = new Map(this.poles.map((p) => [p, p]));
    for (const [p, q] of spans) {
      const [a, b] = [p, q].map((e) => (e.key === this.site.key ? here.get(e.id) : e));
      if (!a || !b) continue;
      this.#join(a, b);
      this.#cables(a, b, p.look, new Rng('span', p.id));
      const slack = Math.min(1, Math.hypot(b.x - a.x, b.z - a.z) / 31) ** 2;
      const arms = p.look.bundle ? ARMS.bundle : p.look.steel ? ARMS.steel : ARMS.concrete;
      arms.forEach((arm, i) => {
        const outer = i === 0 || i === arms.length - 1;
        this.lines.push({ a: this.#at(a, arm), b: this.#at(b, arm), sag: (0.42 + 0.05 * ((i * 7) % 3)) * slack, r: p.look.bundle ? 0.02 : 0.0055, color: p.look.bundle ? DARK : BARE, far: p.look.bundle || outer });
      });
    }
  }

  /** A loose bunch of cables from pole to pole. */
  #cables(a, b, look, rng) {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const [p, q] = [this.#at(a, CABLES[0]), this.#at(b, CABLES[0])];
    let room = 1.45;
    for (let t = 0.6; t < length; t += 0.6) {
      if (this.common.ways.distance(p[0] + ((q[0] - p[0]) * t) / length, p[2] + ((q[2] - p[2]) * t) / length, 0.2) > 0.1) continue;
      room = CABLES[2][1] - HEIGHT.way;
      break;
    }
    const n = Math.max(LINES.bundle[0], Math.min(LINES.bundle[1], look.strands + rng.int(-1, 2)));
    for (let i = 0; i < n; i++) {
      const sag = Math.min(room, (0.3 + rng.float() * 0.7) * (length / 31) ** 1.5);
      const hook = CABLES[i % CABLES.length];
      this.lines.push({ a: this.#at(a, hook), b: this.#at(b, hook), sag, r: rng.pick(STRANDS), color: rng.pick(INSULATION), far: i < 4 });
    }
    if (rng.chance(0.4)) this.#rest(a, b, length, rng);
    if (rng.chance(0.4) && length > 12) {
      // A splice box hangs on the cables near the pole.
      const { sag } = this.lines.at(-1);
      const t = rng.range(1.1, 2.4) / length;
      this.boxes.push({ at: [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - 4 * sag * t * (1 - t), p[2] + (q[2] - p[2]) * t], yaw: Math.atan2(q[0] - p[0], q[2] - p[2]) });
    }
  }

  /** What is left over of a cable: a coil that hangs on the pole, or a loose end. */
  #rest(pole, other, length, rng) {
    const [x, y, z] = this.#at(pole, CABLES[rng.int(0, 2)]);
    const [dx, dz] = [(other.x - pole.x) / length, (other.z - pole.z) / length];
    const [r, color] = [rng.pick(STRANDS), rng.pick(INSULATION)];
    if (rng.chance(0.4)) {
      const [l, out] = [rng.range(0.5, 1.1), rng.range(0.08, 0.3)];
      this.ends.push({ r, color, points: [[x, y, z], [x + dx * out * 0.7, y - l * 0.2, z + dz * out * 0.7], [x + dx * out, y - l * 0.6, z + dz * out], [x + dx * out * 0.8, y - l, z + dz * out * 0.8]] });
      return;
    }
    const [turns, size] = [rng.int(2, 4), rng.range(0.13, 0.2)];
    this.ends.push({ r, color, points: Array.from({ length: turns * 9 + 1 }, (_, i) => {
      const angle = (i / 9) * 2 * Math.PI;
      const wide = size * (1 + 0.13 * Math.sin(i * 2.4));
      return [x + dx * Math.sin(angle) * wide, y - wide + Math.cos(angle) * wide, z + dz * Math.sin(angle) * wide];
    }) });
  }

  /** Loops of black cable at poles and lamps, over the heads of people, with an end that hangs down to the ground. */
  #coils(stands) {
    const gate = this.plot.ctx.landmarks?.find((l) => l.id === 'lion-gate');
    for (const { id, r, chain, s, at: { x, z, yaw } } of stands) {
      const rng = new Rng('coil', id);
      if (!rng.chance(density('coils', areaOf(chain.part(s).seg, gate ? Math.hypot(gate.x - x, gate.z - z) : Infinity)))) continue;
      const foot = this.#level(x, z);
      const side = rng.chance(0.5) ? 1 : -1;
      const [dx, dz] = [Math.cos(yaw), -Math.sin(yaw)]; // along the street
      const [nx, nz] = [Math.sin(yaw) * side, Math.cos(yaw) * side];
      const off = r + 0.03;
      let y = 0;
      for (let k = rng.int(1, 2); k > 0; k--) {
        const [turns, size] = [rng.int(3, 6), rng.range(0.16, 0.25)];
        y = foot + 2.35 + 2.24 * size + rng.range(0, 0.2);
        this.ends.push({ r: rng.range(0.005, 0.008), color: k === 1 ? DARK : rng.pick(INSULATION), points: Array.from({ length: turns * 9 + 1 }, (_, i) => {
          const [angle, wide] = [(i / 9) * 2 * Math.PI, size * (1 + 0.12 * Math.sin(i * 2.4 + turns))];
          const out = off + 0.012 * (i % 5);
          return [x + dx * Math.sin(angle) * wide + nx * out, y - wide + Math.cos(angle) * wide, z + dz * Math.sin(angle) * wide + nz * out];
        }) });
      }
      const [reach, bend] = [rng.range(0.3, 0.9) * (rng.chance(0.5) ? 1 : -1), rng.range(0.05, 0.25)];
      if (this.common.ways.distance(x + dx * reach + nx * (off + bend), z + dz * reach + nz * (off + bend), 0.2) < 0.2) continue; // it would lie on the street
      this.ends.push({ r: 0.006, color: DARK, points: [[0, y - foot, 0], [0.04, 1.6, 0.01], [-0.03, 0.7, 0.02], [0.02, 0.08, 0.03], [0.4, 0.015, bend], [1, 0.015, bend * 0.4]].map(([a, h, b]) => [x + dx * a * reach + nx * (off + b), foot + h, z + dz * a * reach + nz * (off + b)]) });
    }
  }

  #find(p) {
    while (this.root.get(p) !== p) p = this.root.get(p);
    return p;
  }

  #join(a, b) {
    if (this.root.has(a) && this.root.has(b)) this.root.set(this.#find(a), this.#find(b));
  }

  /** From row to row where streets meet. */
  #links() {
    const pairs = [];
    this.poles.forEach((a, i) => {
      for (const b of this.poles.slice(i + 1)) {
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d < REACH.link) pairs.push([d, a, b]);
      }
    });
    pairs.sort((p, q) => p[0] - q[0]);
    for (const [, a, b] of pairs) {
      if (this.#find(a) === this.#find(b) || !this.#below(a.x, a.z, b.x, b.z)) continue;
      this.#join(a, b);
      this.#cables(a, b, { strands: 4 }, new Rng('link', a.id, b.id));
    }
  }

  /** Does a straight line cut across the outline of a house, even at a corner only? */
  #throughHouse(a, b) {
    const [x0, x1, z0, z1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
    return this.plot.houses.some(({ building: { rings: [ring] }, box }) => {
      if (box.minX > x1 || box.maxX < x0 || box.minZ > z1 || box.maxZ < z0) return false;
      return ring.some((p, i) => segmentDistance(a, b, p, ring[(i + 1) % ring.length]) < 0.05);
    });
  }

  #overWay(x, z) {
    return this.common.ways.distance(x, z, 0.01) < 0;
  }

  /**
   * How high a line must pass, at places from its beginning to its end.
   * @returns {Array<[number, number]> | null} [share of the length, height]; null where a house, Grand Road or closed ground is in the way
   */
  #below(ax, az, bx, bz) {
    const length = Math.hypot(bx - ax, bz - az);
    const n = Math.max(2, Math.ceil(length / 1.1));
    const { site, common } = this;
    const at = Array.from({ length: n + 1 }, (_, k) => [ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
    if (at.some(([x, z], k) => k > 0 && k < n && site.at(x, z) === null) || this.#throughHouse(at[0], at[n])) return null;
    if (common.closed.crosses(at[0], at[n]) || common.chariots.crosses(at[0], at[n])) return null;
    const way = at.map(([x, z]) => this.#overWay(x, z));
    // The edge of a carriageway lies somewhere between two of the places.
    const out = at.map(([x, z], k) => [k / n, this.#level(x, z) + (way[k - 1] || way[k] || way[k + 1] ? HEIGHT.way : HEIGHT.foot)]);
    return out;
  }

  /** Lines to every house with a street front. */
  #houses() {
    const { plot } = this;
    const houses = [];
    for (const { building, own } of plot.houses) {
      if (!own) continue;
      const h = houseOf(building, plot.ctx);
      if (!h.front || h.length < 1.2) continue;
      const { ox, oz, ux, uz, nx, nz } = h.front;
      const ends = [CORNER, h.length - CORNER].map((x) => {
        const out = h.inset + OUT;
        return { x: ox + ux * x + nx * out, z: oz + uz * x + nz * out, wx: ox + ux * x, wz: oz + uz * x };
      }).filter((e) => this.site.holds(e.x, e.z) && this.site.at(e.x, e.z) !== null);
      if (ends.length) houses.push({ id: building.id, h, ends, floor: this.#level(ends[0].x, ends[0].z), used: 0, served: false, rng: new Rng('line', building.id) });
    }
    for (const house of houses) {
      const near = [];
      for (const pole of this.poles) {
        for (const end of house.ends) {
          const d = Math.hypot(pole.x - end.x, pole.z - end.z);
          if (d < REACH.service) near.push([d, pole, end]);
        }
      }
      near.sort((p, q) => p[0] - q[0]);
      house.served = near.slice(0, 5).some(([d, pole, end]) => pole.used < LINES.pole && this.#service(pole, house, end, d));
    }
    this.#lanes(houses);
  }

  /** In lanes without poles the cables go from house to house, by the shortest ways that join them. */
  #lanes(houses) {
    const served = { root: null };
    const top = (n) => {
      while (n.root) n = n.root;
      return n;
    };
    for (const h of houses) h.root = h.served ? served : null;
    const pairs = [];
    houses.forEach((h, i) => {
      for (let j = i + 1; j < houses.length; j++) {
        const other = houses[j];
        if ((h.served && other.served) || Math.hypot(h.ends[0].x - other.ends[0].x, h.ends[0].z - other.ends[0].z) > REACH.house + h.h.length + other.h.length) continue;
        let best = null;
        for (const a of h.ends) {
          for (const b of other.ends) {
            const d = Math.hypot(a.x - b.x, a.z - b.z);
            if (d > REACH.near && d < (best?.d ?? REACH.house)) best = { d, h, other, a, b };
          }
        }
        if (best) pairs.push(best);
      }
    });
    pairs.sort((p, q) => p.d - q.d);
    const joined = new Set();
    for (const p of pairs) {
      const [r, s] = [top(p.h), top(p.other)];
      if (r === s || p.h.used >= LINES.house || p.other.used >= LINES.house || !this.#across(p)) continue;
      joined.add(p);
      r === served ? (s.root = r) : (r.root = s);
    }
    // Over the years more have been strung than anybody needs.
    for (const p of pairs) if (!joined.has(p) && p.h.used < LINES.most && p.other.used < LINES.most && p.h.rng.chance(0.6)) this.#across(p);
  }

  #service(pole, house, end, d) {
    const top = pole.y + SERVICE;
    const [px, pz] = [pole.x + Math.sin(pole.yaw) * 0.1, pole.z + Math.cos(pole.yaw) * 0.1];
    const below = this.#below(px, pz, end.x, end.z);
    if (!below) return false;
    const sag = d * house.rng.range(0.018, 0.04);
    const least = Math.max(...below.slice(1).map(([t, y]) => (y + 4 * sag * t * (1 - t) - top * (1 - t)) / t));
    const at = this.#hook(house, end, least, true);
    if (!at) return false;
    pole.used++;
    this.lines.push({ a: [px, top, pz], b: at, sag, r: 0.007, color: DARK, far: true });
    // A second line may hang lower only as far as the first is higher than it must be.
    if (house.rng.chance(0.55)) this.lines.push({ a: [px, top, pz], b: at, sag: sag + Math.min(sag, (at[1] - least) / 4), r: 0.004, color: house.rng.pick(INSULATION), far: false });
    return true;
  }

  /** A bunch of cables from house to house. */
  #across({ d, h: house, other, a, b }) {
    const sag = d * 0.03;
    const below = this.#below(a.x, a.z, b.x, b.z);
    if (!below) return false;
    const least = Math.max(...below.map(([t, y]) => y + 4 * sag * t * (1 - t)));
    if (!this.#fits(house.h, least) || !this.#fits(other.h, least)) return false;
    const [p, q] = [this.#hook(house, a, least, true), this.#hook(other, b, least, false)];
    house.used++;
    other.used++;
    const room = Math.min(p[1], q[1]) - least;
    for (let i = 0, n = house.rng.int(3, 8); i < n; i++) {
      // Lower strands only where the chosen height leaves room for them.
      this.lines.push({ a: p, b: q, sag: sag + Math.min(room, i * 0.07 * house.rng.range(0.5, 1.5)), r: house.rng.pick(STRANDS), color: house.rng.pick(INSULATION), far: i < 2 });
    }
    return true;
  }

  /** How high up a house a line may end, with a mast on the edge of a flat roof. */
  #fits(h, least) {
    return least <= h.wall - 0.3 || (h.flat && least <= h.crown + MAST);
  }

  /** The place where a line ends on a house, at least `least` high, or null. */
  #hook(house, end, least, meter) {
    const { h, floor, rng } = house;
    if (!this.#fits(h, least)) return null;
    const wall = Math.min(h.wall - (h.flat ? 0.3 : 0.45), floor + 6.1);
    let y = Math.max(least, wall - rng.range(0, 0.7), floor + HEIGHT.foot);
    const mast = y > h.wall - 0.3;
    if (mast) {
      if (!h.flat) return null;
      y = Math.max(least, h.crown + rng.range(0.9, 1.5));
    }
    this.hooks.push({ ...end, y, floor, yaw: Math.atan2(h.front.nx, h.front.nz), out: h.inset + OUT, mast: mast ? h.wall - 0.9 : null, meter: meter && y - floor > 2.75 });
    return [end.x, y, end.z];
  }
}

/** Points of a hanging line. */
const hang = ({ a, b, sag }, n) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t];
});

/** @param {ReturnType<typeof wiresOf>} net */
export function drawWires(mb, net, lod) {
  for (const line of net.lines) {
    if (lod > 0 && !line.far) continue;
    const length = Math.hypot(line.b[0] - line.a[0], line.b[2] - line.a[2]);
    mb.cable(hang(line, lod === 0 ? Math.max(4, Math.min(12, Math.round(length / 3))) : Math.max(2, Math.min(6, Math.round(length / 6)))), line.r, { color: line.color });
  }
  const METAL = 'metal_painted';
  for (const { wx, wz, y, floor, yaw, out, mast, meter } of net.hooks) {
    mb.within(placement(wx, 0, wz, yaw), () => {
      if (mast !== null) mb.cylinder(METAL, 0, 0.05, mast, y + 0.12, 0.022, 0.022, lod === 0 ? 6 : 3, { color: 0x8e9290, caps: 'none' });
      if (lod > 0) return;
      mb.box(METAL, -0.012, y - 0.05, mast === null ? 0 : 0.05, 0.012, y - 0.026, out + 0.02, { color: 0x6f7375, faces: 'xXyYz' });
      mb.cylinder(METAL, 0, out, y - 0.026, y + 0.03, 0.022, 0.016, 5, { color: 0x6e3a26 });
      if (!meter) return;
      const top = floor + 2.36;
      mb.box(METAL, -0.08, top - 0.3, 0, 0.08, top, 0.1, { color: 0x7d8683, faces: 'xXyYz' });
      mb.cable([[0, top, 0.012], [0, y - 0.05, 0.012]], 0.006);
    });
  }
  if (lod > 0) return;
  for (const { points, r, color } of net.ends) mb.cable(points, r, { color });
  for (const { at, yaw } of net.boxes) mb.within(placement(at[0], at[1], at[2], yaw), () => mb.box('rubber', -0.05, -0.03, -0.17, 0.05, 0.07, 0.17));
}
