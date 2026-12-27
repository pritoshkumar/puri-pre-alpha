// Where trees and shrubs stand: in yards, on vacant plots, behind the garden walls of Grand Road, on public ground.
//
// Every place comes from a rule of the whole town (metres along a street, squares of a grid), so a tile needs to know nothing
// about the trees of its neighbours: it plants those whose stem stands on its own ground.

import { Rng, hash32 } from '../shared/rng.js';
import { SEAT } from './fixtures.js';
import { FRONTAGE } from './frontage.js';
import { KERB } from './panels.js';
import { reachOf } from './layout.js';
import { SPECIES } from './species.js';
import { GARDEN, PLANTING, RULES } from './rules.js';
import { apart, square } from './strokes.js';
import { FAR, KEEP, STREET, VACANT } from './survey.js';
import { Yards } from './yards.js';

const BIG = new Set(['neem', 'mango', 'jackfruit', 'peepal', 'banyan']);
const CELL = 8;
const CORNERS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const cellOf = (x, z) => (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;
/** A die for a square of the grid of the whole town, 0..1: most squares stay empty, and that is found out quickly. */
const toss = (i, j, salt) => {
  let h = Math.imul(i + 4096, 0x9e3779b1) ^ Math.imul(j + 4096, 0x85ebca77) ^ Math.imul(salt, 0xc2b2ae3d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/** Soft patches of so many metres: 0 to 1, 0.5 on the average. */
function patches(x, z, size, salt) {
  const [u, v] = [x / size, z / size];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const s = (u - i) * (u - i) * (3 - 2 * (u - i));
  const t = (v - j) * (v - j) * (3 - 2 * (v - j));
  return (toss(i, j, salt) * (1 - s) + toss(i + 1, j, salt) * s) * (1 - t) + (toss(i, j + 1, salt) * (1 - s) + toss(i + 1, j + 1, salt) * s) * t;
}

/** Scrub grows in patches: 0 where the ground is bare, more than 2 in the middle of a thicket, 0.6 on the average. */
const thicket = (x, z) => Math.max(0, patches(x, z, 19, 3) - 0.37) * 4.4;

/** Trees stand in groups whose crowns run into each other, with bare ground between them. 1 on the average, up to 2.6. */
const grove = (x, z) => Math.max(PLANTING.grove.least, (patches(x, z, PLANTING.grove.size, 9) - 0.3) * 4.3);

/** Palms grow together, and behind the houses rather than at the street. @returns {number} factor on their share */
function palms(x, z, street) {
  const { size, many, few, street: [near, less] } = PLANTING.palms;
  return (patches(x, z, size, 10) > 0.52 ? many : few) * (street < near ? less : 1);
}

/**
 * The scale of a tree whose lowest leaves would hang lower than `least` where its crown reaches farther than `over`: it is a
 * taller one, or so small that it does not reach that far.
 */
function raised({ base, crown }, scale, most, over, least) {
  if (crown * scale <= over || base * scale >= least - 1e-6) return scale;
  return least / base <= most ? least / base : over / crown;
}

/**
 * @typedef {object} Plant
 * @property {string} kind of SPECIES @property {number} variant
 * @property {number} x @property {number} z @property {number} yaw @property {number} scale @property {number} tint
 * @property {boolean} tree has a stem @property {boolean} tall can be seen from afar
 * @property {string} where for the tests and the report
 */

export class Planting {
  /**
   * @param {import('./survey.js').Survey} survey @param {import('./layout.js').Layout} layout
   * @param {import('./place.js').Place} place @param {any} world
   */
  constructor(survey, layout, place, world) {
    Object.assign(this, { survey, layout, place, world });
    /** @type {Plant[]} */
    this.plants = [];
    /** Kerbs around trees on public ground, and benches. */
    this.things = [];
    /** Trees on squares, which keep their distance from each other. */
    this.squares = [];
    this.trees = new Map();
    this.walls = new Map();
    for (const run of layout.runs) for (let i = 1; i < run.line.length; i++) this.#note(run.line[i - 1], run.line[i]);
    this.#gardens();
    this.#climbers();
    const yards = new Yards(this);
    yards.vacant();
    this.#grounds();
    this.#thin();
    yards.houses();
    this.#undergrowth();
  }

  /** A tile has only so many trees: those whose crowns come nearest to a street stay, and palms that look over the houses. */
  #thin() {
    const { survey } = this;
    const list = this.plants.filter((p) => p.tall);
    if (list.length <= PLANTING.limit) return;
    const far = (p) => {
      const r = survey.street[survey.index(p.x, p.z)];
      // Beyond the reach of the survey all are equally far, there the dice decide.
      return r < FAR ? r - SPECIES[p.kind].crown * p.scale - (p.kind === 'coconut' ? PLANTING.palms.over : 0) : FAR + (hash32('thin', Math.round(p.x * 8), Math.round(p.z * 8)) % 1000) / 1000;
    };
    const order = list.map((p) => ({ p, d: far(p) })).sort((a, b) => a.d - b.d || a.p.x - b.p.x || a.p.z - b.p.z);
    const gone = new Set(order.slice(PLANTING.limit).map((o) => o.p));
    this.plants = this.plants.filter((p) => !gone.has(p));
    this.things = this.things.filter((t) => !gone.has(t.of));
  }

  /** Walls by place. */
  #note(a, b) {
    const piece = { a, b };
    for (let x = Math.floor(Math.min(a[0], b[0]) / CELL); x <= Math.floor(Math.max(a[0], b[0]) / CELL); x++) {
      for (let z = Math.floor(Math.min(a[1], b[1]) / CELL); z <= Math.floor(Math.max(a[1], b[1]) / CELL); z++) {
        const key = (x + 4096) * 8192 + z + 4096;
        const list = this.walls.get(key);
        if (list) list.push(piece);
        else this.walls.set(key, [piece]);
      }
    }
  }

  inTile(x, z) {
    const { x0, z0, x1, z1 } = this.survey;
    return x >= x0 && x < x1 && z >= z0 && z < z1;
  }

  /** Distance to the nearest wall, up to `reach`. */
  wallNear(x, z, reach) {
    let best = reach * reach;
    const [i1, j1] = [Math.floor((x + reach) / CELL), Math.floor((z + reach) / CELL)];
    for (let i = Math.floor((x - reach) / CELL); i <= i1; i++) for (let j = Math.floor((z - reach) / CELL); j <= j1; j++) {
      const list = this.walls.get((i + 4096) * 8192 + j + 4096);
      if (list) for (const { a, b } of list) best = Math.min(best, square(x, z, a[0], a[1], b[0], b[1]));
    }
    return Math.sqrt(best);
  }

  /** Is the stem of a tree within `reach` of a place? */
  stemNear(x, z, reach) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      if (this.trees.get(cellOf(x + i * CELL, z + j * CELL))?.some((t) => !t.thing && Math.hypot(t.x - x, t.z - z) < reach + 0.2)) return true;
    }
    return false;
  }

  /** Something stands there now: nothing is planted in it. */
  occupy(x, z, r) {
    const key = cellOf(x, z);
    const spot = { x, z, crown: r + 0.4, high: false, thing: true };
    const list = this.trees.get(key);
    if (list) list.push(spot);
    else this.trees.set(key, [spot]);
  }

  /** Free ground around a place: distance to the walls and steps of houses, and the height of the tallest house near by. */
  room(x, z, reach) {
    let free = reach;
    let high = 0;
    for (const h of this.layout.houses.around(x, z, reach)) {
      if (x < h.box.minX - reach || x > h.box.maxX + reach || z < h.box.minZ - reach || z > h.box.maxZ + reach) continue;
      const d = reachOf(h, x, z);
      if (d === 0) return { free: 0, high };
      if (d < 4.5) high = Math.max(high, h.house.crown ?? h.house.wall ?? 4);
      free = Math.min(free, d);
      for (const { ring } of h.steps) {
        const e = apart(x, z, ring);
        free = Math.min(free, e === 0 ? 0 : e + RULES.steps);
      }
    }
    return { free, high };
  }

  /** The way in through a gate stays free for some metres. */
  inGateway(x, z, r) {
    return this.layout.gates.some((g) => {
      const [dx, dz] = [x - g.x, z - g.z];
      const deep = -(dx * g.dz - dz * g.dx);
      return Math.abs(dx * g.dx + dz * g.dz) < g.width / 2 + r && deep > -2 && deep < 5;
    });
  }

  /** Is there room for a stem: not on a pole, in a gate, in a wall or beside another tree? */
  #clear(x, z, stem, crown, wall = 0.55, under = false, close = PLANTING.apart) {
    if (this.layout.poles.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + stem + RULES.pole)) return false;
    // The lattice is coarse: look around the stem as well.
    for (const [i, j] of CORNERS) if (this.survey.at(x + i * (stem + 0.4), z + j * (stem + 0.4)) === KEEP) return false;
    if (this.inGateway(x, z, stem + 0.5)) return false;
    if (this.wallNear(x, z, wall + stem) < wall + stem) return false;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const list = this.trees.get(cellOf(x + i * CELL, z + j * CELL));
      // Shrubs may stand below crowns, not at the stems.
      if (list?.some((t) => Math.hypot(t.x - x, t.z - z) < (under && t.high ? 1.1 : (t.crown + crown) * close))) return false;
    }
    return true;
  }

  /** Plant something and remember it. */
  #plant(kind, x, z, rng, { scale, where, tree = true }) {
    const s = SPECIES[kind];
    const light = rng.range(0.9, 1);
    const c = (k) => Math.round(255 * light * k);
    // Dust of the street makes leaves duller and browner.
    const { reach, much } = PLANTING.dust;
    const dust = Math.max(0, 1 - this.survey.street[this.survey.index(x, z)] / reach) * rng.range(0.55, 1);
    const tint = (c(rng.range(0.94, 1) * (1 - much[0] * dust)) << 16) | (c(1 - much[1] * dust) << 8) | c(rng.range(0.9, 1) * (1 - much[2] * dust));
    const plant = { kind, variant: rng.int(0, s.variants - 1), x, z, yaw: rng.range(0, Math.PI * 2), scale, tint, tree, tall: s.tall === true, where };
    this.plants.push(plant);
    if (!tree) return plant;
    const key = cellOf(x, z);
    const spot = { x, z, crown: s.crown * scale, high: s.base * scale > 1.6 };
    const list = this.trees.get(key);
    if (list) list.push(spot);
    else this.trees.set(key, [spot]);
    return plant;
  }

  /** Try some kinds in the order of the dice until one of them fits. */
  #choose(rng, kinds, x, z, { where, stretch = 1, wall, road = Infinity, under = false, close }) {
    const { free, high } = this.room(x, z, 7);
    const way = this.survey.street[this.survey.index(x, z)] + 0.3;
    const left = kinds.filter(([kind]) => free >= PLANTING.least[kind]);
    while (left.length) {
      const kind = rng.weighted(left);
      left.splice(left.findIndex(([k]) => k === kind), 1);
      const s = SPECIES[kind];
      const most = Math.min(s.scale[1] * stretch, BIG.has(kind) ? (free * 1.12) / s.crown : Infinity);
      let scale = Math.min(rng.range(...s.scale) * stretch, most);
      if (s.tall) {
        // Crowns begin above those who pass below them, on a main road above lorries.
        scale = raised(s, scale, most, way, PLANTING.passer);
        scale = raised(s, scale, most, road / 0.85, PLANTING.lorry);
        if (raised(s, scale, scale, way, PLANTING.passer) < scale) continue;
      }
      if (scale < s.scale[0]) continue;
      // Palms rise over the roofs beside them, or do not stand there.
      if (kind === 'coconut' && free < 3.6 && high > s.base * scale - 0.4) continue;
      if (!this.#clear(x, z, s.trunk * scale, s.crown * scale, wall, under, close)) continue;
      return this.#plant(kind, x, z, rng, { scale, where });
    }
    return null;
  }

  /** Behind the walls in the gaps of Grand Road: rows of trees, dense enough to close the view. */
  #gardens() {
    const { survey } = this;
    const { reserve } = survey;
    const near = reserve.within((survey.x0 + survey.x1) / 2, (survey.z0 + survey.z1) / 2, 150).filter((p) => p.grand);
    const ways = new Map();
    for (const p of near) if (!ways.has(p.way)) ways.set(p.way, p.seg.way);
    for (const [way, id] of ways) for (const side of [0, 1]) {
      if (!FRONTAGE[`${id}/${side}`]) continue;
      const pieces = reserve.ways[way];
      const total = pieces[pieces.length - 1].s0 + pieces[pieces.length - 1].len;
      GARDEN.rows.forEach((row, r) => {
        for (let n = 0; n * row.every < total; n++) {
          const rng = new Rng('garden', id, side, r, n);
          const s = (n + 0.5 + rng.range(-row.loose, row.loose)) * row.every;
          const p = reserve.along(way, s);
          const t = s - p.s0;
          if (t < 0 || t > p.len) continue;
          const at = (deep) => {
            const d = (p.off[side] + p.grow[side] * t + deep) * (side === 0 ? 1 : -1);
            return [p.ax + p.ux * t + p.uz * d, p.az + p.uz * t - p.ux * d];
          };
          const [x, z] = at(row.deep + rng.range(-row.wave, row.wave));
          if (!this.inTile(x, z) || survey.at(x, z) > VACANT) continue;
          const old = r === GARDEN.old.row && n % GARDEN.old.every === hash32('old', id, side, Math.floor(n / GARDEN.old.every)) % GARDEN.old.every;
          const alone = r === 0 && survey.at(...at(GARDEN.rows[1].deep + 1)) > VACANT;
          const kinds = old ? GARDEN.old.kinds : alone || (n + r) % 2 === 0 ? GARDEN.dense : row.kinds;
          const options = { where: 'garden', stretch: row.stretch, wall: old ? 1.4 : 0.8 };
          if (!this.#choose(rng, kinds, x, z, options) && kinds !== row.kinds) this.#choose(rng, row.kinds, x, z, options);
        }
      });
      const { deep, every, share, kinds } = GARDEN.shrubs;
      for (let n = 0; n * every < total; n++) {
        const rng = new Rng('garden shrub', id, side, n);
        if (!rng.chance(share)) continue;
        const s = (n + rng.range(0.2, 0.8)) * every;
        const p = reserve.along(way, s);
        const t = s - p.s0;
        if (t < 0 || t > p.len) continue;
        const d = (p.off[side] + p.grow[side] * t + deep + rng.range(-0.25, 0.5)) * (side === 0 ? 1 : -1);
        const [x, z] = [p.ax + p.ux * t + p.uz * d, p.az + p.uz * t - p.ux * d];
        if (this.inTile(x, z) && survey.at(x, z) <= VACANT) this.#choose(rng, kinds, x, z, { where: 'garden', wall: 0.5, under: true });
      }
    }
  }

  /** Bougainvillea over garden walls. */
  #climbers() {
    for (const run of this.layout.runs) {
      if (!run.front || run.kind !== 'wall' || run.wall.h < 1.4 || run.wall.h > 2.4) continue;
      for (let i = 1; i < run.line.length; i++) {
        const [a, b] = [run.line[i - 1], run.line[i]];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const { share, grand, lane } = PLANTING.climbers;
        const many = length / (run.grand ? grand : lane);
        const n = Math.max(1, Math.round(many));
        for (let k = 0; k < n; k++) {
          const rng = new Rng('climber', run.id, Math.round(a[0] * 4), k);
          if (!rng.chance((share * many) / n)) continue;
          const t = (k + rng.range(0.25, 0.75)) / n;
          const scale = run.wall.h / 1.85;
          if (t * length < 1.7 * scale || (1 - t) * length < 1.7 * scale) continue;
          const [x, z] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          if (!this.inTile(x, z) || this.room(x, z, 2.4).free < 2) continue;
          const plant = this.#plant('bougainvillea', x, z, rng, { scale, where: 'wall', tree: false });
          plant.yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
        }
      }
    }
  }

  /** Yards, vacant plots and public ground, on a grid of the whole town. */
  #grounds() {
    const { survey, place } = this;
    const { cell } = PLANTING;
    for (let i = Math.floor(survey.x0 / cell); i * cell < survey.x1; i++) {
      for (let j = Math.floor(survey.z0 / cell); j * cell < survey.z1; j++) {
        const dice = toss(i, j, 1);
        if (dice > PLANTING.most && !survey.public) continue;
        const [x, z] = [(i + 0.12 + 0.76 * toss(i, j, 4)) * cell, (j + 0.12 + 0.76 * toss(i, j, 5)) * cell];
        if (!this.inTile(x, z)) continue;
        const label = survey.at(x, z);
        if (label > STREET || label <= VACANT) {
          if (dice > PLANTING.most) continue;
          const owner = this.layout.owner(label);
          const { zone, density } = owner.open ? place.at(x, z) : owner;
          // Some plots are full of trees, others have none.
          const taste = (hash32('taste', owner.open ? `${Math.floor(x / 45)}/${Math.floor(z / 45)}` : owner.id) % 1000) / 1000;
          const wish = owner.h ? 'yard' : owner.open ? 'field' : 'vacant';
          const group = grove(x, z);
          const share = PLANTING.share[wish] * (zone === 'grand_road' || zone === 'old_town' ? 0.75 : 1) * Math.max(0, 2.1 * taste - 0.35) * group;
          if (dice > share) continue;
          const r = survey.street[survey.index(x, z)];
          if (r < 0.9) continue;
          const { piece } = r < 6 ? survey.reserve.at(x, z, 6) : { piece: null };
          const road = piece?.seg && piece.seg.width >= 7 ? r + piece.off[0] - piece.seg.width / 2 : Infinity;
          const more = palms(x, z, r);
          const kinds = (density > 26 ? PLANTING.kinds.dense : PLANTING.kinds[wish]).map(([kind, w]) => [kind, kind === 'coconut' ? w * more : w]);
          this.#choose(new Rng('tree', i, j), kinds, x, z, { where: wish, road, close: group > 1.2 ? PLANTING.grove.apart : undefined });
        } else if (label === STREET && survey.public) {
          const c = survey.public[survey.index(x, z)];
          if (c) this.#public(survey.commons[c - 1], new Rng('tree', i, j), x, z);
        }
      }
    }
  }

  /** Trees on public ground stand along the streets, in a round kerb, some with a bench beside them. */
  #public(common, rng, x, z) {
    const { survey } = this;
    const { public: shares, belt, distance, benches, kinds } = PLANTING;
    const r = survey.street[survey.index(x, z)];
    if (r < belt[0] || common.depth(x, z) > -1.5) return;
    const natural = common.kind === 'tank';
    const group = natural ? grove(x, z) : 1;
    if (!rng.chance(shares[common.kind][r < belt[1] ? 0 : 1] * group)) return;
    if (!natural && this.squares.some((t) => Math.hypot(t.x - x, t.z - z) < distance)) return;
    const corner = common.kind === 'corner';
    // One old tree at a corner, with room to walk around its seat.
    if (corner && (r < SEAT[0] + 0.5 || this.squares.some((t) => common.depth(t.x, t.z) < 0) || this.room(x, z, 4).free < SEAT[0] + 0.8)) return;
    const plant = this.#choose(rng, natural ? kinds.bank : corner ? kinds.corner : kinds.square, x, z, { where: common.kind, wall: corner ? SEAT[0] + 0.7 : 1.6, stretch: corner ? 1.08 : 1, close: natural && group > 1.2 ? PLANTING.grove.apart : undefined });
    if (!plant || natural) return;
    this.squares.push(plant);
    if (corner) {
      this.things.push({ name: 'seat', of: plant, x, z, yaw: plant.yaw, scale: 1, tint: rng.pick([0xffffff, 0xf4ecdc, 0xeae6de]) });
      return;
    }
    if (!BIG.has(plant.kind)) return;
    const size = Math.max(0.95, SPECIES[plant.kind].trunk * plant.scale + 0.62);
    this.things.push({ name: 'kerb', of: plant, x, z, yaw: plant.yaw, scale: size / KERB, tint: rng.pick([0xffffff, 0xf0e4d0, 0xe8d8c8]) });
    if (!rng.chance(benches)) return;
    // The bench looks away from the tree.
    const a = rng.range(0, Math.PI * 2);
    const d = size + 0.62;
    const [bx, bz] = [x + Math.cos(a) * d, z + Math.sin(a) * d];
    if (this.inTile(bx, bz) && survey.reserve.at(bx, bz, 4).r > 1.2) this.things.push({ name: 'bench', of: plant, x: bx, z: bz, yaw: Math.atan2(Math.cos(a), Math.sin(a)), scale: 1, tint: rng.pick([0xffffff, 0xe6ddd0, 0xd8d8d4]) });
  }

  /** Shrubs, weeds and grass: in yards, on waste ground, at the foot of walls. */
  #undergrowth() {
    const { survey, layout } = this;
    const { cell, share, kinds } = PLANTING.low;
    const most = Math.max(share.yard, share.vacant * 2.8, share.field * 2.8);
    for (let i = Math.floor(survey.x0 / cell); i * cell < survey.x1; i++) {
      for (let j = Math.floor(survey.z0 / cell); j * cell < survey.z1; j++) {
        const dice = toss(i, j, 2);
        if (dice > most) continue;
        const wild = thicket((i + 0.5) * cell, (j + 0.5) * cell);
        const [x, z] = [(i + toss(i, j, 6)) * cell, (j + toss(i, j, 7)) * cell];
        if (!this.inTile(x, z)) continue;
        const label = survey.at(x, z);
        if (label <= STREET && label > VACANT) continue;
        const wish = label >= 0 ? 'yard' : survey.vacant[VACANT - label].piece ? 'vacant' : 'field';
        if (dice > (wish === 'yard' ? share.yard : share[wish] * wild) || survey.street[survey.index(x, z)] < 0.7) continue;
        const rng = new Rng('shrub', i, j);
        const { free } = this.room(x, z, 2);
        const kind = rng.weighted(kinds[wish]);
        const s = SPECIES[kind];
        const scale = rng.range(...s.scale);
        if (free < s.crown * scale * 0.8 || !this.#clear(x, z, s.crown * scale * 0.35, 0.2, 0.2)) continue;
        this.#plant(kind, x, z, rng, { scale, where: wish, tree: false });
      }
    }
    // Rain runs down the walls, and nobody weeds there.
    for (const run of layout.runs) for (let i = 1; i < run.line.length; i++) {
      const [a, b] = [run.line[i - 1], run.line[i]];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.floor(length / PLANTING.foot.every);
      for (let k = 0; k < n; k++) {
        const [i, j] = [Math.round(a[0] * 4), Math.round(a[1] * 4)];
        if (toss(i + 977 * k, j, 8) > PLANTING.foot.share) continue;
        const rng = new Rng('foot', run.id, i, j, k);
        const t = (k + rng.float()) / n;
        const side = rng.chance(0.5) ? 1 : -1;
        const d = (run.wall.half + rng.range(0.06, 0.2)) * side;
        const [x, z] = [a[0] + (b[0] - a[0]) * t + ((b[1] - a[1]) / length) * d, a[1] + (b[1] - a[1]) * t - ((b[0] - a[0]) / length) * d];
        if (!this.inTile(x, z) || layout.gates.some((g) => Math.hypot(g.x - x, g.z - z) < g.width / 2 + 0.6)) continue;
        this.#plant(rng.chance(0.3) ? 'grass' : 'weeds', x, z, rng, { scale: rng.range(0.5, 1.05), where: 'foot', tree: false });
      }
    }
  }
}
