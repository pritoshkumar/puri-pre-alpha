// What stands in the yards of houses and on building plots: paths, tulsi pedestals, pumps, washing, sheds, building material.
//
// Every house and every vacant plot is furnished by the tile in which its middle lies, and only within that tile.

import { closestOnSegment, pointInRing } from '../shared/polygon.js';
import { Rng } from '../shared/rng.js';
import { SLAB } from './fixtures.js';
import { doorOf, reachOf } from './layout.js';
import { YARDS } from './rules.js';
import { VACANT, borderOf } from './survey.js';

/** Radius of the free circle that each thing takes. */
const ROUND = Object.freeze({ tulsi: 0.57, pump: 0.62, tank: 0.68, shed: 1.55, bricks: 0.8, sand: 1.1, cot: 1.05, rubble: 1.1 });
/** Things that lean at the house: half their length along the wall, and half their depth. */
const LEANING = Object.freeze({ cycle: [0.92, 0.28], pots: [0.72, 0.21], firewood: [0.72, 0.24] });
const TINTS = Object.freeze({ tulsi: [0xffffff, 0xf3e2c8, 0xdfeae0, 0xf4d9c8], shed: [0xffffff, 0xe8e0d6], pots: [0xffffff], cycle: [0xffffff, 0xd8c8c0, 0xc0d0d8] });

export class Yards {
  /** @param {import('./planting.js').Planting} planting */
  constructor(planting) {
    const { survey, layout } = planting;
    Object.assign(this, { planting, survey, layout });
    /** What stands there already, as circles. */
    this.taken = [];
    this.gates = new Map();
    for (const g of layout.gates) if (g.owner >= 0 && !this.gates.has(g.owner)) this.gates.set(g.owner, g);
  }

  /** @returns {boolean} true when it has been put there */
  #put(name, x, z, yaw, r, { scale = 1, tint = 0xffffff } = {}) {
    this.planting.things.push({ name, x, z, yaw, scale, tint });
    this.taken.push({ x, z, r });
    this.planting.occupy(x, z, r);
    return true;
  }

  /**
   * Does the ground around a place belong to a plot, and is nothing else there? Between things and houses a person always gets
   * through; `gap` is the room towards walls, at which some things may lean.
   */
  #free(label, x, z, r, gap, way = null) {
    const { survey, planting } = this;
    for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (survey.at(x + i * r, z + j * r) !== label) return false;
    if (this.taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + r + YARDS.gap)) return false;
    if (way && closestOnSegment(x, z, way[0], way[1]).dist < r + 0.6) return false;
    if (planting.inGateway(x, z, r + 0.2) || planting.stemNear(x, z, r + 0.5) || planting.wallNear(x, z, r + gap) < r + gap) return false;
    return planting.room(x, z, r + YARDS.gap + 0.1).free >= r + YARDS.gap;
  }

  /** The yards of all houses whose middle lies in this tile. */
  houses() {
    const { survey, planting, layout } = this;
    survey.holdings.forEach((h, label) => {
      const { f, u0, u1, v0, v1, reach } = h;
      const at = (u, v) => [f.ox + f.ux * u + f.nx * v, f.oz + f.uz * u + f.nz * v];
      if (!planting.inTile(...at((u0 + u1) / 2, (v0 + v1) / 2))) return;
      const shares = YARDS.share[h.house.style] ?? YARDS.share.other;
      const rng = new Rng('yard', h.id);
      const yaw = Math.atan2(f.nx, f.nz); // local +z looks at the street
      const door = doorOf(h);
      const mid = (door[0] - f.ox) * f.ux + (door[1] - f.oz) * f.uz;
      const deep = h.yard > 0 ? h.deep : 0;
      const gate = this.gates.get(label);
      const way = gate && deep > 0 ? [[gate.x, gate.z], door] : null;
      if (way && rng.fork('path').chance(shares.path ?? 0)) this.#path(h, label, gate, door);

      const front = (dice, lo = 0.9) => at(dice.range(u0 + 0.6, u1 - 0.6), v1 + dice.range(lo, Math.max(lo, deep - 0.9)));
      const beside = (dice) => (dice.chance(0.5) ? at(u0 - dice.range(0.9, Math.max(1, reach.left - 0.9)), dice.range(v0, v1)) : at(u1 + dice.range(0.9, Math.max(1, reach.right - 0.9)), dice.range(v0, v1)));
      const rear = (dice) => at(dice.range(u0, u1), v0 - dice.range(1, Math.max(1.1, reach.behind - 0.9)));
      /** Where to look for a place, in turn. */
      const spots = {
        tulsi: deep > 2.6 ? [(d) => at(mid + (d.chance(0.5) ? 1 : -1) * d.range(1.3, 2.5), v1 + Math.min(3.2, Math.max(1.2, deep * 0.5)) + d.range(-0.3, 0.3)), (d) => front(d), (d) => front(d)] : [rear, beside],
        pump: deep > 2.6 ? [(d) => front(d), beside, beside] : [beside, rear],
        bricks: [(d) => front(d), beside, rear], sand: [(d) => front(d), beside, rear], cot: [(d) => front(d, 1.2), (d) => front(d, 1.2)],
        tank: [beside, beside, beside, rear], shed: [beside, beside, rear, rear],
      };
      for (const [name, list] of Object.entries(spots)) {
        const dice = rng.fork(name);
        if (!dice.chance(shares[name] ?? 0)) continue;
        const r = ROUND[name];
        for (const spot of list) {
          const [x, z] = spot(dice);
          if (!this.#free(label, x, z, r, name === 'shed' || name === 'tank' ? 0.25 : YARDS.gap, way)) continue;
          // Sheds and pumps look at the street or at the house beside them; the rest lies as it fell.
          const turn = name === 'tulsi' || name === 'tank' ? yaw : name === 'shed' ? yaw + dice.range(-0.04, 0.04) : yaw + dice.range(-0.6, 0.6);
          this.#put(name === 'shed' ? `shed_${dice.int(0, 2)}` : name === 'tank' ? `tank_${dice.chance(0.6) ? 0 : 1}` : name, x, z, turn, r, { tint: dice.pick(TINTS[name] ?? [0xffffff]) });
          break;
        }
      }
      this.#washing(rng.fork('washing'), shares.washing ?? 0, label, way, deep, { front, beside, rear }, yaw);
      if (deep > 1.6 || !h.faces) for (const name of ['cycle', 'pots', 'firewood']) this.#lean(name, rng.fork(name), shares[name] ?? 0, h, label, mid, yaw, at);
      layout.furnished = (layout.furnished ?? 0) + 1;
    });
  }

  /** Slabs from the gate to the steps of the house. */
  #path(h, label, gate, door) {
    const { f, house, v1 } = h;
    const [gx, gz] = [gate.x - gate.dz * 0.75, gate.z + gate.dx * 0.75];
    const [dx, dz] = [door[0] - gx, door[1] - gz];
    const length = Math.hypot(dx, dz);
    if (length < 1.5 || length > YARDS.path) return;
    const stop = Math.max(v1, house.ground?.steps?.z1 ?? 0, house.ground?.apron?.z1 ?? 0) + SLAB[0] + 0.06;
    const rng = new Rng('path', h.id);
    const each = 2 * SLAB[0] + 0.05;
    const yaw = Math.atan2(-dz, dx);
    for (let s = 0; s < length; s += each) {
      const [x, z] = [gx + (dx * s) / length, gz + (dz * s) / length];
      if ((x - f.ox) * f.nx + (z - f.oz) * f.nz < stop) break;
      if (this.survey.at(x, z) !== label || this.planting.stemNear(x, z, 0.5)) continue;
      this.planting.things.push({ name: 'slab', x, z, yaw: yaw + rng.range(-0.03, 0.03), scale: 1, tint: rng.pick([0xffffff, 0xece4d8, 0xdcd6cc]) });
    }
  }

  /** A line with washing, three metres long. */
  #washing(rng, share, label, way, deep, { front, beside, rear }, yaw) {
    if (!rng.chance(share)) return;
    for (const [spot, turn] of deep > 3 ? [[front, 0], [beside, Math.PI / 2], [front, Math.PI / 2], [rear, 0]] : [[beside, Math.PI / 2], [rear, 0], [rear, 0.3]]) {
      const [x, z] = spot(rng);
      const a = yaw + turn + rng.range(-0.1, 0.1);
      const [c, s] = [Math.cos(a) * 1.05, -Math.sin(a) * 1.05];
      if (![-1, 0, 1].every((k) => this.#free(label, x + c * k, z + s * k, 0.42, 0.25, way))) continue;
      this.planting.things.push({ name: 'washing', x, z, yaw: a, scale: 1, tint: rng.pick([0xffffff, 0xf0e0d4, 0xd8e0ea, 0xf0e8c8]) });
      for (const k of [-1, 0, 1]) {
        this.taken.push({ x: x + c * k, z: z + s * k, r: 0.45 });
        this.planting.occupy(x + c * k, z + s * k, 0.45);
      }
      return;
    }
  }

  /** Something that stands with its back at the front wall of the house, away from its door. */
  #lean(name, rng, share, h, label, mid, yaw, at) {
    if (!rng.chance(share)) return;
    const [long, half] = LEANING[name];
    for (let k = 0; k < 3; k++) {
      const u = mid + (rng.chance(0.5) ? 1 : -1) * rng.range(1.1 + long, 4.5);
      if (u - long < h.u0 || u + long > h.u1) continue;
      // Go up to the wall, wherever it is at this place.
      let v = h.v1 + 0.6;
      for (let i = 0; i < 3; i++) v -= reachOf(h, ...at(u, v)) - half - 0.07;
      const ends = [-1, 0, 1].map((s) => at(u + s * long, v));
      if (ends.some(([x, z]) => { const d = reachOf(h, x, z); return d < half || d > half + 0.3 || this.survey.at(x, z) !== label; })) continue;
      const [x, z] = at(u, v);
      // `room` would count the wall itself: ask for the steps alone.
      if (h.steps.some((s) => ends.some(([ex, ez]) => ex > s.box.minX && ex < s.box.maxX && ez > s.box.minZ && ez < s.box.maxZ))) continue;
      const beside = [...this.layout.houses.around(x, z, long + 0.5)].filter((o) => o !== h);
      if (beside.some((o) => ends.some(([ex, ez]) => reachOf(o, ex, ez) < half + 0.3 || o.steps.some((s) => pointInRing(ex, ez, s.ring)))) || this.planting.inGateway(x, z, long)) continue;
      if (this.planting.wallNear(x, z, long + 0.3) < long + 0.2 || this.planting.stemNear(x, z, long + 0.3) || this.taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + long + 0.1)) continue;
      this.#put(name, x, z, name === 'cycle' ? yaw + Math.PI / 2 + (rng.chance(0.5) ? Math.PI : 0) : yaw, long, { tint: rng.pick(TINTS[name] ?? [0xffffff]) });
      return;
    }
  }

  /** Vacant plots along the streets: a building that was begun, rubble, bricks and sand waiting for one. */
  vacant() {
    const { survey, planting } = this;
    survey.vacant.forEach((lot, i) => {
      const { piece, side, k } = lot;
      if (!piece || piece.grand) return;
      const label = VACANT - i;
      const [s0, s1] = [borderOf(piece, side, k), borderOf(piece, side, k + 1)];
      /** A place `d` metres behind the front, `s` along the way. */
      const at = (s, d) => {
        const p = survey.reserve.along(piece.way, s);
        const t = s - p.s0;
        const out = (p.off[side] + p.grow[side] * t + d) * (side === 0 ? 1 : -1);
        return { x: p.ax + p.ux * t + p.uz * out, z: p.az + p.uz * t - p.ux * out, yaw: Math.atan2(-p.uz, p.ux) };
      };
      const middle = at((s0 + s1) / 2, 6);
      if (!planting.inTile(middle.x, middle.z)) return;
      const rng = new Rng('lot', lot.id);
      const { density } = this.layout.owner(label);
      const { site, rubble, bricks, sand } = YARDS.vacant;
      const begun = density > 4 && rng.chance(site) && this.#site(label, rng, at, s0, s1);
      for (const [name, share, most] of [['rubble', begun ? 0.5 : rubble, 2], ['bricks', begun ? 0.7 : bricks, 1], ['sand', begun ? 0.6 : sand, 1]]) {
        for (let n = 0; n < most; n++) {
          const dice = rng.fork(name, n);
          if (!dice.chance(share)) continue;
          const { x, z } = at(dice.range(s0 + 1.5, s1 - 1.5), dice.range(1.4, name === 'rubble' ? 11 : 5));
          const r = ROUND[name];
          if (this.#free(label, x, z, r, 0.35)) this.#put(name === 'rubble' ? `rubble_${dice.chance(0.65) ? 0 : 1}` : name, x, z, dice.range(0, 6.28), r, { scale: name === 'rubble' ? dice.range(0.75, 1.15) : 1 });
        }
      }
    });
  }

  /** Columns of a house of which nothing else is there yet. */
  #site(label, rng, at, s0, s1) {
    const [across, along] = [rng.range(2.9, 3.5), rng.range(3, 3.8)];
    const n = Math.min(3, Math.floor((s1 - s0 - 2.4) / across) + 1);
    const start = (s0 + s1) / 2 - ((n - 1) * across) / 2;
    const first = rng.range(2.2, 3.6);
    const short = rng.chance(0.4) ? 1 : 0;
    const spots = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
      const p = at(start + i * across, first + j * along);
      if (this.#free(label, p.x, p.z, 0.16, 0.45)) spots.push(p);
    }
    if (spots.length < 5) return false;
    for (const p of spots) this.#put(`column_${rng.chance(0.85) ? short : 1 - short}`, p.x, p.z, p.yaw, 0.2);
    return true;
  }
}
