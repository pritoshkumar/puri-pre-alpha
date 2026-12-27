// What the shops of main streets put out before them: tarpaulins on poles, and below them or without them their goods. All MODELLED;
// how much of it there is: density.js. It belongs to the shops of the house behind it. No sign, no name, no brand.
//
// Everything is planned in the frame of the front of its house: x along the wall from its left end, z from the wall to the street.
// Along each front a way of at least WAY metres stays free: behind the goods if they stand in a row at the edge of the cloth, before
// them if they stand close to the shop or on its platform. A lane leads from the street to every open shop.

import { cylinder } from '../shared/colliders.js';
import { Rng } from '../shared/rng.js';
import { areaOf, density } from './density.js';
import { houseOf } from './houses.js';
import { gap, round, shape } from './placing.js';
import { mast, parasol, putUp, rect } from './scenes.js';
import { SPILL } from './spill.js';
import { FADED, HEAD, POLE, isHung, longest, solidsOfPole } from './tarps.js';
import { display, tradeOf } from './wares.js';

export const WAY = 1.5; // m free along a front
const LANE = [0.88, 1.15]; // m, the way from the street to a shop
const ROW = 0.72; // m, how deep goods in a row at the edge may be
const CLOSE = 0.62; // m, and those close to the shop
const THROW = 23; // of the dice: any number gives another street, this one is good to look at from the usual places
const DECK = 0.47; // m of a platform on which goods can stand
const EDGE = 0.34; // m from what stands there to the carriageway
const DOOR = 2.02; // m before a shop that belong to its customers
const LEAN = 0.09; // m by which the foot of a pole may stand farther out or in than its top
const [LEAST, MOST] = [2.5, 4]; // m from the house to the edge of a tarpaulin
const [LOWEST, HIGHEST] = [2.22, 2.8]; // m, height of that edge
const HEM = 0.1; // m by which an awning of the house hangs lower than its edge: HEM in src/arch/shops.js
const PARKED = { strip: 2, deep: 2.3 }; // vehicles park beside the carriageway where that much is left before the houses
/** Metres from the house to its street: across the open ground beside Grand Road, or only before the door. */
const FAR = { temple: 26, grand: 26, trade: 12 };
const FARTHEST = 26;

/** Metres from the wall to the carriageway before it, and the street. @returns {{room: number, seg: any} | null} */
function streetBefore({ ways, segments }, at, x) {
  for (let t = 0, i = 0; i < 60 && t < FARTHEST; i++) {
    const p = at(x, t);
    const d = ways.distance(...p, 4);
    if (d < 0.01) return { room: t, seg: segments.get(ways.nearest(...p)?.owner) };
    t += Math.max(d, 0.02);
  }
  return null;
}

/**
 * Put out the goods of all shops of a tile.
 * @param {import('./scenes.js').Placed} out @param {import('./placing.js').Plot} plot @param {any[]} landmarks
 * @returns {Record<'temple' | 'grand' | 'trade', [number, number]>} metres of shop front, and of those below a tarpaulin
 */
export function putFronts(out, plot, landmarks) {
  const { common } = plot;
  const gate = landmarks.find((l) => l.id === 'lion-gate');
  /** What does not fit at one house is made up for at the next. */
  const tally = { temple: [0, 0], grand: [0, 0], trade: [0, 0] };
  for (const { building, box: b } of plot.houses) {
    const [x, z, r] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + FARTHEST];
    if (common.trade.distance(x, z, r) >= r) continue;
    for (const house of houseOf(building, plot.ctx).fronts) {
      if (house.ground?.kind !== 'shops') continue;
      const { front: f, length } = house;
      const at = (u, w) => [f.ox + f.ux * u + f.nx * w, f.oz + f.uz * u + f.nz * w];
      const street = streetBefore(common, at, length / 2);
      const area = street?.seg && areaOf(street.seg, gate ? Math.hypot(gate.x - f.ox, gate.z - f.oz) : Infinity);
      if (street?.room < FAR[area]) new Front(out, plot, house, at, area).put(tally[area]);
    }
  }
  return tally;
}

const isOpen = (q) => q.kind === 'open' || q.kind === 'half';
const wide = (shops) => shops.reduce((sum, q) => sum + q.x1 - q.x0, 0);

class Front {
  constructor(out, plot, { id, front: f, ground, inset, length }, at, area) {
    Object.assign(this, { out, plot, id, at, area, inset, length, ground });
    this.rng = new Rng('front', id, THROW);
    this.yaw = Math.atan2(f.nx, f.nz);
    this.origin = { x: f.ox, z: f.oz, yaw: this.yaw };
    this.level = out.level(...at(length / 2, 1.5));
    /** Where the way begins: at the platform, or at the wall. */
    this.step = ground.apron ? ground.apron.z1 : inset;
    /** The platform before the shops, if there is room on it. */
    this.deck = ground.apron && ground.apron.z1 - inset > DECK ? ground.apron : null;
    this.rules = { door: true, touch: true, zone: true, spill: true, wall: 0.05, apart: 0.005, still: true };
  }

  /** A piece of ground in the world. */
  piece(x0, x1, z0, z1) {
    return shape([this.at(x0, z0), this.at(x1, z0), this.at(x1, z1), this.at(x0, z1)]);
  }

  /** How far from the wall something may stand between x0 and x1, and the metres to where vehicles drive. */
  reach(x0, x1) {
    let [reach, road] = [Infinity, Infinity];
    for (const x of [x0, (x0 + x1) / 2, x1]) {
      const room = streetBefore(this.plot.common, this.at, x)?.room ?? FARTHEST;
      const over = this.plot.common.spill.holds(this.piece(x - 0.1, x + 0.1, room - 0.1, room + SPILL.deep - 0.1));
      [reach, road] = [Math.min(reach, over ? room + SPILL.deep - 0.08 : room - EDGE), Math.min(road, over ? Infinity : room)];
    }
    return { reach, road };
  }

  /** The lane to a shop, on one side of its opening and beside what the house itself has put on its platform. */
  lane(q) {
    let [lo, hi] = [q.x0 + 0.03, q.x1 - 0.03];
    for (const p of q.props ?? []) {
      if (p.x0 + p.x1 < q.x0 + q.x1) lo = Math.max(lo, p.x1);
      else hi = Math.min(hi, p.x0);
    }
    const rng = this.dice('lane', q);
    const w = Math.min(rng.range(...LANE), hi - lo);
    const x0 = rng.chance(0.5) ? lo : hi - w;
    return { x0, x1: x0 + w };
  }

  /** Chance for one shop, whatever happens before the others. */
  dice(what, q) {
    return new Rng(what, this.id, THROW, Math.round(q.x0 * 100));
  }

  /** Is there nothing solid on a piece of ground? */
  isFree(o) {
    const { plot } = this;
    const hit = (t) => t.tag !== 'plot:kerb' && gap(o, t, 0.01) < 0.01;
    return !plot.solids.some(o, 0.01, hit) && !plot.plots.some(o, 0.01, hit) && !plot.common.obstacleNear(o, 0.01);
  }

  put(tally) {
    const { rng, plot, area } = this;
    // The tile beside this one cares for those that lie there.
    const shops = this.ground.shops.filter((q) => plot.site.holds(...this.at((q.x0 + q.x1) / 2, 1.5)));
    // Nothing stands before stairs.
    for (const q of shops) if (q.kind === 'stair') plot.take({ ...this.piece(q.x0 - 0.1, q.x1 + 0.1, 0, 6), way: true });
    // One owner of all shops of a house puts up one roof beside the other, or everybody cares for himself.
    const together = rng.chance(0.6);
    const runs = [];
    let last = null;
    for (const q of shops) {
      if (!isOpen(q) || q.awning?.poles) last = null;
      else if (together && last) last.push(q);
      else runs.push((last = [q]));
    }
    const share = density('tarps', area);
    tally[0] += wide(shops);
    const covered = new Set();
    let belt = [];
    const raise = () => {
      for (const q of belt.length ? this.belt(belt) : []) covered.add(q);
      tally[1] += wide(belt.filter((q) => covered.has(q)));
      belt = [];
    };
    for (const run of runs) {
      const wanted = rng.chance(Math.max(0, Math.min(1, share + (share * tally[0] - tally[1] - wide(belt)) / 10)));
      if (belt.length && (!wanted || run[0].x0 - belt.at(-1).x1 > 0.6)) raise();
      if (wanted) belt.push(...run);
    }
    raise();
    for (const q of shops) if (isOpen(q) && !covered.has(q) && !q.awning?.poles && this.dice('spread', q).chance(density('spread', area))) this.spread(q);
    // Before a closed shop there is room for things of its neighbours.
    for (const q of shops) if (q.kind === 'shut' && !q.awning?.poles && this.dice('shut', q).chance(0.5 * density('spread', area))) this.spread({ ...q, trade: shops.find(isOpen)?.trade ?? 'meals' });
  }

  /** Tarpaulins before some shops side by side, or before those of them where they fit. @returns {any[]} these shops */
  belt(shops) {
    if (this.cover(shops)) return shops;
    if (shops.length === 1) return [];
    const half = shops.length >> 1;
    return [...this.belt(shops.slice(0, half)), ...this.belt(shops.slice(half))];
  }

  cover(shops) {
    const { rng, plot, out, step, deck } = this;
    const { reach } = this.reach(shops[0].x0 - 0.2, shops.at(-1).x1 + 0.2);
    const close = deck ? 0 : CLOSE;
    const most = Math.min(MOST, reach - LEAN - POLE);
    const before = LEAN + POLE + 0.03; // from the edge of the cloth back to the goods
    const row = Math.max(DOOR, step + WAY) + ROW + before;
    const near = Math.max(LEAST, step + close + WAY + LEAN + POLE);
    const ways = [[true, row <= most ? 4 : 0], [false, near <= most ? 1 : 0]].filter(([, w]) => w);
    if (!ways.length) return false;
    const inRow = rng.weighted(ways);
    const depth = Math.min(most, (inRow ? row : near) + rng.range(0, 0.75));
    const way = inRow ? [step + 0.01, depth - before - ROW - 0.01] : [step + close + 0.03, depth - LEAN - POLE];
    // Ends of the belt, and the walls between the shops.
    const n = shops.length;
    const spots = [shops[0].x0 - rng.range(0.02, 0.16), ...shops.slice(1).map((q, i) => (shops[i].x1 + q.x0) / 2), shops[n - 1].x1 + rng.range(0.02, 0.16)];
    const under = this.piece(spots[0] - 0.05, spots[n] + 0.05, Math.max(way[0] - 0.4, this.inset + 0.06), depth + LEAN);
    if (!plot.open(under, LOWEST) || plot.views.some((v) => gap(under, v, 0.01) < 0.01) || plot.common.walks.clearOf(under.ring, 0.3) < 0.3) return false;
    if (!this.isFree(this.piece(spots[0], spots[n], ...way))) return false;
    const poles = spots.map((x) => this.pole(x, depth));
    if (poles.some((p) => !p)) return false;
    const cloths = this.cloths(shops, spots, poles, depth);
    if (!cloths) return false;

    for (const p of poles) {
      plot.take({ ...round(...this.at(p.foot[0], p.foot[2]), POLE), top: 3 });
      for (const { at: [x, z], y0, y1 } of solidsOfPole(p)) out.colliders.push(cylinder(...this.at(x, z), POLE, this.level + y0, this.level + y1, 'prop:tarp_pole'));
      out.single.push({ model: 'pole', ...this.origin, y: this.level, o: p });
    }
    plot.take({ ...this.piece(spots[0] - 0.2, spots[n] + 0.2, ...way), way: true });
    if (deck) this.onDeck(shops);
    const goods = inRow || !deck ? this.goods(shops, spots, inRow ? { front: depth - before, deep: ROW, lanes: depth + 0.6 } : { back: step, deep: CLOSE, lanes: depth + 0.6 }) : [];
    const lanes = inRow ? between(goods, spots[0] - 1, spots[n] + 1) : [[spots[0] - 1, spots[n] + 1]];
    for (const t of cloths) out.single.push({ model: 'tarp', ...this.origin, y: this.level, o: { ...t, hung: t.hung && { ...t.hung, lanes } } });
    return true;
  }

  /** A pole at the edge of a tarpaulin, 2 to 6 degrees off the vertical, mostly along the front. */
  pole(x, depth) {
    const { rng, plot } = this;
    const [tilt, turn, bamboo] = [Math.tan(rng.range(2, 6) * (Math.PI / 180)) * 2.5, rng.range(-1, 1), rng.chance(0.68)];
    const side = rng.chance(0.5) ? 1 : -1;
    const out = Math.max(-LEAN, Math.min(LEAN, turn * tilt * 0.6));
    const along = side * Math.sqrt(tilt * tilt - out * out);
    for (const d of [0, 0.12, -0.12, 0.25, -0.25]) {
      const [top, foot] = [[x + d, 0, depth], [x + d + along, 0, depth + out]];
      const all = round(...this.at((top[0] + foot[0]) / 2, (top[2] + foot[2]) / 2), Math.hypot(along, out) / 2 + POLE);
      if (plot.conflict(all, { ...this.rules, apart: 0.02 })) continue;
      foot[1] = this.out.level(...this.at(foot[0], foot[2])) - this.level;
      return { foot, top, bamboo };
    }
    return null;
  }

  /** The cloths themselves: one for each shop, now and then one for two. Neighbours hang at different heights. */
  cloths(shops, spots, poles, depth) {
    const { rng, inset, length, level } = this;
    const head = this.ground.notch.head - level;
    const rise = Math.max(0, ...poles.map((p) => p.foot[1])); // of the pavement below the edge
    const out = [];
    let last = null;
    for (let i = 0; i < shops.length;) {
      const two = i + 1 < shops.length && spots[i + 2] - spots[i] < 6.2 && rng.chance(0.2);
      const of = shops.slice(i, i + (two ? 2 : 1));
      const [a, b] = [i, i + of.length];
      i = b;
      const [x0, x1] = [Math.max(-0.2, spots[a] - rng.range(0.1, 0.4)), Math.min(length + 0.2, spots[b] + rng.range(0.1, 0.4))];
      const kind = tradeOf(rng.pick(of).trade).hang;
      const long = isHung(kind) ? longest(kind) : 0;
      // Under the awnings of the house where these are high enough, otherwise from their edge on, tied to the wall above them.
      const awnings = of.map((q) => q.awning).filter(Boolean);
      let [z0, back, tied] = [inset + 0.03, Math.min(head + 0.05, 3.2) - rng.pick([0, 0.08, 0.16]), false];
      if (awnings.length) {
        const edge = Math.min(...awnings.map((q) => q.y - q.fall - Math.abs(q.tilt) / 2)) - HEM - level - 0.05;
        const deep = Math.max(...awnings.map((q) => q.depth));
        if (edge >= LOWEST + rise + 0.1) [z0, back] = [inset + Math.min(...awnings.map((q) => q.depth)) - 0.2, edge];
        else [z0, back, tied] = [inset + deep + 0.04, rise + rng.range(2.55, 2.85), true];
        if (depth - z0 < 0.8) return null;
      }
      const highest = Math.min(rise + HIGHEST, back - 0.05);
      if (highest < rise + LOWEST) return null;
      const lowest = Math.min(highest, rise + Math.max(LOWEST, HEAD + long + 0.12));
      let front = rng.range(lowest, highest);
      if (last && Math.abs(front - last.front) < 0.14) front = [last.front + 0.14, last.front - 0.14].find((v) => v >= lowest && v <= highest) ?? front;
      // Whichever is higher in front is higher at the wall as well.
      if (last && !awnings.length && (front - last.front) * (back - last.back) <= 0) back = Math.max(front + 0.05, Math.min(head + 0.05, last.back + Math.sign(front - last.front) * 0.08));
      const tilt = rng.range(-0.04, 0.04);
      const color = rng.weighted(FADED.map(([c, w]) => [c, c === last?.color ? 0 : w]));
      const y = [back - rng.range(0, 0.03), back - rng.range(0, 0.03), front + tilt, front - tilt];
      for (const [p, k] of [[poles[a], 2], [poles[b], 3]]) p.top[1] = Math.max(p.top[1], y[k] + rng.range(0.04, 0.14));
      for (let k = a + 1; k < b; k++) poles[k].top[1] = front - 0.02;
      out.push({
        x0, x1, z0, z1: depth + 0.05, y, sag: rng.range(0.1, 0.25), color, patch: rng.chance(0.22) ? rng.weighted(FADED) : null, seed: rng.int(0, 0xffffff),
        tied: tied ? { y: head + rng.range(0.15, 0.4), x: [Math.max(0.1, x0), Math.min(length - 0.1, x1)] } : null, poles: [poles[a], poles[b]], hung: isHung(kind) ? { kind, drop: rng.range(0.35, 0.8), rise } : null,
      });
      last = { front, back, color };
    }
    return out;
  }

  /**
   * Goods before some shops, between the lanes to them.
   * @param {{front?: number, back?: number, deep: number, lanes: number, deck?: number}} where the line of their fronts or backs, how
   *   far the lanes reach, and the height of the platform on which they stand
   * @returns {Array<[number, number]>} what they take of the front
   */
  goods(shops, [from, ...rest], { front, back, deep, lanes, deck }) {
    const { rng, plot, out } = this;
    const rules = deck === undefined ? this.rules : { ...this.rules, deck };
    const taken = [];
    const free = shops.filter(isOpen).map((q) => this.lane(q));
    for (const q of free) plot.take({ ...this.piece(q.x0, q.x1, 0, lanes), way: true });
    // On its platform the house has put out something itself.
    const own = deck === undefined ? [] : shops.flatMap((q) => q.props ?? []);
    for (const [x0, x1] of between([...free, ...own].map((q) => [q.x0, q.x1]), from, rest.at(-1))) {
      if (x1 - x0 < 0.4) continue;
      const mid = (x0 + x1) / 2;
      const { trade } = shops.reduce((p, q) => (Math.abs(q.x0 + q.x1 - 2 * mid) < Math.abs(p.x0 + p.x1 - 2 * mid) ? q : p));
      const wares = display(trade, x1 - x0 - 0.03, rng, { deep });
      if (!wares) continue;
      const { halfX, halfZ, height, items, single, tag } = wares;
      const z = front === undefined ? back + 0.014 + halfZ : front - halfZ;
      const slack = (x1 - x0) / 2 - halfX - 0.012;
      const scene = { name: 'Goods of a shop', ground: { z: 0, halfX, halfZ }, items, single, solids: [rect(tag, 0, 0, halfX, halfZ, height)] };
      // Somewhere between the lanes, or close up to what the house has put there.
      for (const x of [mid + rng.range(-1, 1) * slack, mid - slack, mid + slack]) {
        const [px, pz] = this.at(x, z);
        if (!putUp(out, plot, scene, { x: px, z: pz, yaw: this.yaw }, rules)) continue;
        taken.push([x - halfX, x + halfX]);
        break;
      }
    }
    return taken;
  }

  /** Goods on the platform, beside the lanes. */
  onDeck(shops) {
    const { x0, x1, z1, y1 } = this.deck;
    this.goods(shops, [Math.max(x0 + 0.02, shops[0].x0 - 0.1), Math.min(x1 - 0.02, shops.at(-1).x1 + 0.1)], { back: this.inset, deep: Math.min(ROW, z1 - this.inset - 0.03), lanes: z1 + 0.4, deck: y1 });
  }

  /** Goods before a shop that has no tarpaulin, now and then below a parasol. */
  spread(q) {
    const { rng, plot, step } = this;
    if (this.deck) this.onDeck([q]);
    const { reach, road } = this.reach(q.x0, q.x1);
    const cars = road - PARKED.strip > PARKED.deep - 0.1 && road < FARTHEST ? PARKED.deep : 0;
    const room = Math.min(reach, road) - cars - WAY - step;
    const deep = Math.min(CLOSE, room - 0.03);
    const along = (from) => this.piece(q.x0 - 0.1, q.x1 + 0.1, from, from + WAY);
    const ground = deep > 0.42 && (!this.deck || rng.chance(0.5)) && this.isFree(along(step + deep + 0.03));
    if (ground) {
      this.goods([q], [q.x0 - 0.1, q.x1 + 0.1], { back: step, deep, lanes: step + deep + WAY });
      if (!q.awning && isOpen(q) && room > deep + 0.5 && rng.chance(density('parasols', this.area) / 20)) {
        const lane = this.lane(q);
        const x = lane.x0 - q.x0 > q.x1 - lane.x1 ? q.x0 + 0.2 : q.x1 - 0.2;
        const [px, pz] = this.at(x, Math.max(1.5, step + deep + 0.24));
        putUp(this.out, plot, { name: 'Parasol of a shop', ground: { z: 0, halfX: 0.2, halfZ: 0.2 }, items: [parasol(rng, 0, 0)], solids: mast(0, 0) }, { x: px, z: pz, yaw: this.yaw }, this.rules);
      }
    }
    const way = along(ground ? step + deep + 0.03 : step);
    if (this.isFree(way)) plot.take({ ...way, way: true });
  }
}

/** What some pieces of a line leave free between two ends. @returns {Array<[number, number]>} */
function between(pieces, from, to) {
  const out = [];
  let x = from;
  for (const [a, b] of [...pieces].sort((p, q) => p[0] - q[0])) {
    if (a > x) out.push([x, a]);
    x = Math.max(x, b);
  }
  if (to > x) out.push([x, to]);
  return out;
}
