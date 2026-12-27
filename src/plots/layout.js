// Which borders become walls, fences and hedges, where their gates are, and where they end at the houses.

import { bounds, closestOnLine, pointInRing } from '../shared/polygon.js';
import { WORLD } from '../shared/world_config.js';
import { firmPoles } from '../street/index.js';
import { RULES } from './rules.js';
import { POLES, closureOf, innerStyle } from './styles.js';
import { apart, around, gapsBetween, grow, inside, measure, part, pointAt, solid, turnable } from './strokes.js';
import { KEEP, STREET, VACANT, middleOf } from './survey.js';
import { halfOf } from './walls.js';

const BURIED = 0.12; // m that a wall goes on into the house at which it ends
const GRID = 10; // m, cells in which houses are looked up
const TURN = 0.24; // m, shortest piece of a wall between two of its corners
const CLIMB = WORLD.player.stepUp; // nobody gets back onto a platform that is higher than this
const TINY = 1e-6; // m, by which lengths added up in another order may differ

/** @typedef {[number, number]} P2 */
/**
 * @typedef {object} Run a stretch of wall, fence or hedge between two ends, without its gate
 * @property {string} kind 'wall' | 'grille' | 'stub' | 'bamboo' | 'leaf' | 'wire' | 'sheet' | 'hedge'
 * @property {P2[]} line street or outer side to (dz, -dx)
 * @property {import('./styles.js').WallStyle} wall
 * @property {string} id of the owner, for everything that is chosen later
 * @property {boolean} front @property {boolean} [grand] looks at Grand Road @property {boolean} [old] stands in the old town
 * @property {'house' | 'post' | 'join' | 'rim' | 'free'} start @property {'house' | 'post' | 'join' | 'rim' | 'free'} end
 * @typedef {object} Post @property {number} x @property {number} z @property {number} yaw @property {number} half @property {number} h
 * @property {import('./styles.js').WallStyle} wall @property {boolean} gate
 * @property {{half: number, material: string, color: number} | null} pole a plain pole in a fence
 * @typedef {object} Gate
 * @property {number} x middle of the opening @property {number} z @property {number} dx @property {number} dz along the front
 * @property {number} width clear width @property {'sheet' | 'bars' | 'scroll' | 'wood' | 'bamboo'} leaf @property {number} steel tint
 * @property {number[]} open angles of the leaves in radians @property {number} owner label
 */

/** What stands of a house at the height of a person: `parts`, its walls, wing by wing, and `steps`, lower things in front of them. */
export function footprint(h) {
  if (h.parts) return h;
  const { solids } = h.house;
  h.parts = [];
  h.steps = [];
  const low = [];
  for (const s of solids) {
    if (!s.ring || s.y0 > 2.2) continue;
    if (/^(building|verandah):/.test(s.tag) && s.y1 > 1.5) h.parts.push(solid(s.ring, h));
    else low.push(s);
  }
  if (!h.parts.length) h.parts.push(solid(h.building.rings[0], h));
  h.wide = h.parts.map((p) => solid(grow(p.ring, RULES.beside), h));
  for (const { ring, y1, tag } of low) {
    if (ring.some(([x, z]) => reachOf(h, x, z) > 0.05)) h.steps.push(solid(grow(ring, RULES.steps), { steps: h }));
    else if (y1 > CLIMB && tag.startsWith('verandah:')) for (const strip of openSides(h, ring)) h.steps.push(solid(strip, { steps: h }));
  }
  h.box = bounds([...h.wide, ...h.steps].flatMap(({ box }) => [[box.minX, box.minZ], [box.maxX, box.maxZ]]));
  return h;
}

/** Where the platform of a verandah lies open between the piers at its corners: the strips of ground in front of it. */
function openSides(h, ring) {
  const out = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [dx, dz] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    const n = Math.round(length / 0.4);
    let [first, last] = [-1, -1];
    for (let k = 0; k < n; k++) {
      const s = ((k + 0.5) * length) / n;
      if (reachOf(h, a[0] + dx * s, a[1] + dz * s) < 0.05) continue;
      if (first < 0) first = k;
      last = k;
    }
    if (first < 0) return;
    // Posts between the ends do not matter.
    const at = (k, out) => [a[0] + dx * ((k * length) / n) + dz * out, a[1] + dz * ((k * length) / n) - dx * out];
    out.push([at(first, -0.2), at(first, RULES.steps), at(last + 1, RULES.steps), at(last + 1, -0.2)]);
  });
  return out;
}

/** The place on the walls of a house nearest to a point. @returns {{x: number, z: number, dist: number}} */
function wallOf(h, x, z) {
  let best = null;
  for (const { ring } of h.parts) {
    const c = closestOnLine(x, z, ring, true);
    if (!best || c.dist < best.dist) best = c;
  }
  return best;
}
/** Distance from the walls of a house, 0 within them. */
export function reachOf(h, x, z) {
  let best = Infinity;
  for (const { ring } of h.parts) best = Math.min(best, apart(x, z, ring));
  return best;
}

/** Houses by place. */
class Houses {
  constructor(holdings) {
    this.cells = new Map();
    for (const h of holdings) {
      const { box } = footprint(h);
      for (let i = Math.floor(box.minX / GRID); i <= Math.floor(box.maxX / GRID); i++) {
        for (let j = Math.floor(box.minZ / GRID); j <= Math.floor(box.maxZ / GRID); j++) {
          const key = (i + 2048) * 4096 + j + 2048;
          const list = this.cells.get(key);
          if (list) list.push(h);
          else this.cells.set(key, [h]);
        }
      }
    }
  }

  /** @returns {any[]} houses that may be closer than `reach` to a place */
  around(x, z, reach) {
    const out = [];
    const [i1, j1] = [Math.floor((x + reach) / GRID), Math.floor((z + reach) / GRID)];
    for (let i = Math.floor((x - reach) / GRID); i <= i1; i++) {
      for (let j = Math.floor((z - reach) / GRID); j <= j1; j++) {
        const list = this.cells.get((i + 2048) * 4096 + j + 2048);
        if (list) for (const h of list) if (!out.includes(h)) out.push(h);
      }
    }
    return out;
  }

  /** @returns {Set<any>} houses near a line */
  near(line) {
    const out = new Set();
    for (let k = 1; k < line.length; k++) {
      const [a, b] = [line[k - 1], line[k]];
      for (let i = Math.floor(Math.min(a[0], b[0]) / GRID); i <= Math.floor(Math.max(a[0], b[0]) / GRID); i++) {
        for (let j = Math.floor(Math.min(a[1], b[1]) / GRID); j <= Math.floor(Math.max(a[1], b[1]) / GRID); j++) {
          for (const h of this.cells.get((i + 2048) * 4096 + j + 2048) ?? []) out.add(h);
        }
      }
    }
    return out;
  }
}

export class Layout {
  /**
   * @param {import('./survey.js').Survey} survey @param {import('./place.js').Place} place
   * @param {{borders: import('./borders.js').Border[]}} found
   */
  constructor(survey, place, { borders }) {
    Object.assign(this, { survey, place });
    this.houses = new Houses(survey.holdings);
    /** @type {Run[]} */
    this.runs = [];
    /** @type {Post[]} */
    this.posts = [];
    /** @type {Gate[]} */
    this.gates = [];
    /** Closed stretches with their gates, for the view from afar. */
    this.stretches = [];
    /** Lengths in metres, for the report. */
    this.stats = { front: 0, closed: 0, inner: 0, gates: 0, halfOpen: 0 };
    /** How the front of each owner is closed, by label. */
    this.closures = new Map();
    for (const b of borders) if (b.out !== STREET && b.out !== KEEP && b.in !== KEEP) this.#inner(b);
    for (const line of frontLines(borders)) this.#front(line);
    /** Poles of the street on this tile and beside it, which stay where they are. */
    this.poles = polesNear(survey);
    this.runs = this.runs.flatMap((run) => this.#passPoles(run));
  }

  /** Where nobody would get through between a pole and a fence, the fence is open. */
  #passPoles(run) {
    const { line } = run;
    const half = halfOf(run);
    const reach = half + RULES.pole + 0.3;
    const box = bounds(line);
    const tight = this.poles.filter((p) => p.x > box.minX - reach && p.x < box.maxX + reach && p.z > box.minZ - reach && p.z < box.maxZ + reach && closestOnLine(p.x, p.z, line).dist < half + p.r + RULES.pole);
    if (!tight.length) return [run];
    const at = measure(line);
    const total = at[at.length - 1];
    // Wide enough for the corners of its ends, too.
    const blocked = tight.flatMap((p) => around(line, at, p.x, p.z, half + p.r + RULES.pole + 0.12)).sort((a, b) => a.s0 - b.s0);
    return gapsBetween(total, blocked).filter(({ s0, s1 }) => s1 - s0 > 0.4).map(({ s0, s1 }) => ({ ...run, line: part(line, at, s0, s1), start: s0 < TINY ? run.start : 'free', end: s1 > total - TINY ? run.end : 'free' }));
  }

  owner(label) {
    const { survey, place } = this;
    if (label >= 0) {
      const h = survey.holdings[label];
      h.where ??= place.at(...h.building.rings[0][0]);
      return { id: h.id, style: h.house.style || 'shed', h, ...h.where };
    }
    const v = survey.vacant[VACANT - label];
    if (!v.where) {
      v.where = v.piece ? place.at(...middleOf(survey.reserve, v)) : { zone: 'edge', density: 0 };
    }
    return { id: `vacant/${v.id}`, style: 'vacant', h: null, open: !v.piece, garden: v.piece?.grand === true, ...v.where };
  }

  /** Side and back walls. Beside a house the house itself is the border: the wall turns to its corner and ends. */
  #inner(border) {
    const [a, b] = [this.owner(border.out), this.owner(border.in)];
    const vacant = (a.h ? 0 : 1) + (b.h ? 0 : 1);
    if (a.open || b.open) return;
    const style = innerStyle(a.id, b.id, { vacant, zone: (a.id < b.id ? a : b).zone, density: Math.max(a.density, b.density) });
    if (!style) return;
    const line = border.points;
    const at = measure(line);
    const near = this.houses.near(line);
    const blocked = inside(line, at, [...near].flatMap((h) => [...h.wide, ...h.steps]));
    const total = at[at.length - 1];
    for (const { s0, s1, before, after } of gapsBetween(total, blocked)) {
      const rim = (s0 < TINY && !border.from && !border.closed) || (s1 > total - TINY && !border.to && !border.closed);
      if (s1 - s0 < (rim ? 0.05 : before && after ? 1.6 : 0.7)) continue; // what lies beyond the border of the tile is not known
      const points = part(line, at, s0, s1);
      if (before && !before.steps) {
        const p = anchor(points[0], before);
        if (p) points.unshift(p);
      }
      if (after && !after.steps) {
        const p = anchor(points[points.length - 1], after);
        if (p) points.push(p);
      }
      const from = !before && border.from;
      const to = !after && border.to;
      if (from) from.wall = true;
      if (to) to.wall = true;
      this.stats.inner += s1 - s0;
      this.stretches.push({ kind: style.kind, line: points, wall: style.wall, front: false, id: `${a.id}|${b.id}` });
      this.runs.push({ kind: style.kind, line: turnable(points, TURN), wall: style.wall, id: a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`, front: false, panel: 'bars', steel: style.steel, start: before ? (before.steps ? 'free' : 'house') : from ? 'join' : 'rim', end: after ? (after.steps ? 'free' : 'house') : to ? 'join' : 'rim' });
    }
  }

  /** The front line of a block: between its houses every owner closes his own stretch, or leaves it open. */
  #front({ line, owners }) {
    const at = measure(line);
    const total = at[at.length - 1];
    const near = this.houses.near(line);
    const solids = [];
    for (const h of near) solids.push(...h.parts, ...h.steps);
    for (const { s0, s1, before, after } of gapsBetween(total, inside(line, at, solids))) {
      const width = s1 - s0;
      if (width < 0.12) continue;
      this.stats.front += width;
      // Stretches of the owners in this gap; one that ends at the border of the tile may be longer than what is seen of it.
      let list = owners.filter((o) => o.s1 > s0 + 1e-6 && o.s0 < s1 - 1e-6).map((o) => ({
        label: o.label, s0: Math.max(s0, o.s0), s1: Math.min(s1, o.s1), walled: o.s0 > s0 && o.node?.wall === true,
        rim0: s0 < TINY && o.s0 < TINY && o.rim0, rim1: s1 > total - TINY && o.s1 > total - TINY && o.rim1,
      }));
      const size = (o) => (o.rim0 || o.rim1 ? 1e6 : 0) + o.s1 - o.s0;
      for (;;) {
        const i = list.findIndex((o, k) => k > 0 && !o.walled && (Math.min(size(o), size(list[k - 1])) < 1.7 || (width < 4.4 && size(o) < 1e6 && size(list[k - 1]) < 1e6)));
        if (i < 0) break;
        const [p, q] = [list[i - 1], list[i]];
        list.splice(i - 1, 2, { ...(size(p) >= size(q) ? p : q), s0: p.s0, s1: q.s1, walled: p.walled, rim0: p.rim0 || q.rim0, rim1: p.rim1 || q.rim1 });
      }
      list = list.flatMap((o) => this.#parts(line, at, o));
      list.forEach((o, i) => {
        this.#close(line, at, o, { before: o.rim0 ? 'rim' : i === 0 ? before : 'next', after: o.rim1 ? 'rim' : i === list.length - 1 ? after : 'next' });
      });
    }
  }

  /**
   * Divides a stretch where something about it changes that both tiles must see alike: gardens at the corner between Grand
   * Road and a side street, and stretches that run across the whole tile in their middle, so that each of its borders
   * decides for its own half.
   */
  #parts(line, at, o) {
    const cuts = [];
    if (this.owner(o.label).garden) {
      const sees = (s) => {
        const p = pointAt(line, at, s);
        return this.survey.reserve.at(p.x, p.z, 4).piece?.grand === true;
      };
      let last = sees(o.s0);
      let start = o.s0;
      for (let s = o.s0 + 0.5; s < o.s1; s += 0.5) {
        const now = sees(s);
        if (now === last) continue;
        // The paint ends at the corner of the wall, if there is one.
        const corner = at.findIndex((v, i) => i > 0 && i + 1 < at.length && Math.abs(v - s) < 2.6 && v > start + 0.3 && v < o.s1 - 0.3 && bend(line, i) > 0.4);
        const cut = corner > 0 ? at[corner] : s - 0.25;
        if (cut > start + 0.3) cuts.push(cut);
        [last, start] = [now, cut];
      }
    }
    if (!cuts.length && o.rim0 && o.rim1) cuts.push((o.s0 + o.s1) / 2);
    const ends = [o.s0, ...cuts, o.s1];
    return cuts.length ? ends.slice(1).map((s1, i) => ({ ...o, s0: ends[i], s1, rim0: o.rim0 && i === 0, rim1: o.rim1 && i === ends.length - 2 })) : [o];
  }

  /** Close one stretch of the front line in the way of its owner. */
  #close(line, at, { label, s0, s1 }, { before, after }) {
    const owner = this.owner(label);
    if (owner.open) return;
    const { h } = owner;
    // A stretch that goes on beyond the border of the tile is judged by the point on it, which the other tile knows as well.
    const rim = before === 'rim' || after === 'rim';
    const m = pointAt(line, at, before === 'rim' ? s0 : after === 'rim' ? s1 : (s0 + s1) / 2);
    const yard = h !== null && h.yard > 0 && (rim || reachOf(h, m.x, m.z) > 1.5);
    const width = rim ? Infinity : s1 - s0;
    const beside = this.survey.reserve.at(m.x, m.z, 16);
    // Vacant ground has a front only where it lies at a street; towards public ground it is open.
    if (!h && !(beside.r < 1)) return;
    const grand = beside.piece?.grand === true;
    const closure = closureOf(owner.id, { owner: owner.style, yard, width, zone: owner.zone, density: owner.density, grand, garden: owner.garden });
    if (!this.closures.has(label)) this.closures.set(label, closure);
    let { kind } = closure;
    const { wall, rng } = closure;
    const ends = [before, after].map((e) => (e === 'rim' ? 'rim' : e === 'next' ? 'join' : e?.steps ? 'free' : e ? 'house' : 'join'));
    if (kind === 'open') return;
    if (s1 - s0 < 0.5 && !rim) kind = 'wall';
    // Steps need room to walk off them.
    if (before?.steps) s0 += 0.5;
    if (after?.steps) s1 -= 0.5;
    if (s1 - s0 < (rim ? 0.04 : 0.25)) return;
    this.stats.closed += s1 - s0;
    this.stretches.push({ kind, line: part(line, at, s0, s1), wall, front: true, id: owner.id });
    const run = (a, b, start, end) => {
      if (b - a < 0.04) return;
      const points = part(line, at, a, b);
      if (start === 'house') points[0] = beyond(points[1], points[0], BURIED);
      if (end === 'house') points[points.length - 1] = beyond(points[points.length - 2], points[points.length - 1], BURIED);
      this.runs.push({ kind: kind === 'gate' ? 'wall' : kind, line: turnable(points, TURN), wall, id: owner.id, front: true, grand, old: owner.zone === 'old_town', start, end, panel: closure.panel, steel: closure.steel });
    };
    const gate = this.#gate(line, at, s0, s1, { owner, label, kind, yard: yard && !grand, rim, closure });
    if (!gate) {
      run(s0, s1, ends[0], ends[1]);
      return;
    }
    // In a fence the gate hangs on two poles and is of the same stuff; pillars of masonry would stand there without a wall.
    const pole = POLES[kind] ?? null;
    const post = pole ? pole.half : Math.max(0.13, wall.half + 0.045);
    const [g0, g1] = [gate.s - gate.width / 2 - post, gate.s + gate.width / 2 + post];
    run(s0, g0, ends[0], 'post');
    run(g1, s1, 'post', ends[1]);
    const p = pointAt(line, at, gate.s);
    const high = Math.max(kind === 'grille' ? 1.55 : wall.h, 1.45) + rng.fork('post').range(0.08, 0.3);
    // Some gate posts carry a plate for a name, better houses a globe lamp on both of them.
    const look = rng.fork('posts');
    const plate = yard && !pole && look.chance(owner.style === 'sahi_house' ? 0.3 : 0.62) ? look.weighted([[0xf4f1e6, 4], [0x3b3a3c, 3], [0x7c4a34, 2], [0x2f5a48, 1]]) : null;
    const plated = look.chance(0.5) ? g0 : g1;
    const lamp = closure.garden || (yard && !pole && wall.skin !== 'brick' && look.chance({ rcc_house: 0.3, hotel: 0.6, lodge: 0.45, matha: 0.15 }[owner.style] ?? 0.04));
    for (const s of [g0, g1]) {
      const d = s - gate.s;
      this.posts.push({ x: p.x + p.dx * d, z: p.z + p.dz * d, yaw: Math.atan2(-p.dz, p.dx), half: post, h: pole ? high - 0.05 : high, wall, pole, gate: true, id: owner.id, plate: s === plated ? plate : null, lamp });
    }
    const found = { x: p.x, z: p.z, dx: p.dx, dz: p.dz, width: gate.width, leaf: pole?.leaf ?? closure.leaf, steel: closure.steel, open: gate.open, owner: label, id: owner.id };
    // A leaf that would swing into a house or onto its steps stays shut.
    const around = this.houses.around(p.x, p.z, gate.width + 1);
    found.open = gate.open.map((angle, i) => {
      if (angle < 0.05) return angle;
      const hits = [0.35, 0.7, 1.02].some((t) => {
        const [x, z] = onLeaf(found, i, t);
        return around.some((o) => reachOf(o, x, z) < 0.12 || o.steps.some((s) => pointInRing(x, z, s.ring)));
      });
      return hits ? 0 : angle;
    });
    this.gates.push(found);
    this.stats.gates++;
    if (found.open.some((o) => o > 0.3)) this.stats.halfOpen++;
  }

  /** Where the gate goes: opposite the door of the house, or into the middle of a gap beside it. */
  #gate(line, at, s0, s1, { owner, label, kind, yard, rim, closure }) {
    if (kind === 'stub' || kind === 'hedge' && !yard) return null;
    const { h } = owner;
    const rng = closure.rng.fork('opening');
    const length = s1 - s0;
    if (!yard && kind !== 'gate') {
      if (rim) return null;
      const { from, share } = RULES.gate;
      // Whoever has put a wall around a vacant plot wants to get in; fences are opened anywhere.
      if (owner.style === 'vacant' ? kind !== 'wall' || owner.garden || length < from || !rng.fork('vacant').chance(share) : length <= 4.8) return null;
    }
    if (closure.garden && length < 9) return null;
    const rich = ['rcc_house', 'hotel', 'lodge', 'civic', 'matha'].includes(owner.style);
    const sizes = closure.garden ? [3.2, 2.4] : (yard ? length > 5.2 && (rich ? rng.chance(0.72) : rng.chance(0.3)) : length > 2.9 && rng.chance(0.6)) ? [3, 2.4, 1.1] : [1.1, 0.95];
    let want = (s0 + s1) / 2;
    if (yard || closure.garden) {
      const [x, z] = yard ? doorOf(h) : middleOf(this.survey.reserve, this.survey.vacant[VACANT - label]);
      want = nearestAlong(line, at, x, z);
      if (rim && (want < s0 + 0.5 || want > s1 - 0.5)) return null; // the other tile has it
    }
    for (const width of sizes) {
      const room = width / 2 + 0.3;
      // The whole opening lies on one straight piece.
      let best = null;
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [Math.max(at[i - 1], s0) + room, Math.min(at[i], s1) - room];
        if (b < a) continue;
        const s = Math.max(a, Math.min(b, want));
        if (!best || Math.abs(s - want) < Math.abs(best.s - want)) best = { s };
      }
      if (!best || (yard && Math.abs(best.s - want) > 6)) continue;
      const leaves = width > 1.5 ? 2 : 1;
      const state = rng.fork('state').float();
      const swing = rng.range(0.6, 1.45);
      const open = leaves === 2 ? (state < 0.56 ? [0, 0] : state < 0.88 ? (rng.chance(0.5) ? [swing, 0] : [0, swing]) : [1.5, 1.42]) : [state < 0.55 ? 0 : swing];
      return { s: best.s, width, open };
    }
    return null;
  }
}

/** @returns {import('../street/placing.js').Outline[]} */
function polesNear({ key, x0, z0, x1, z1, common, world }) {
  const [ix, iz] = key.split('_').map(Number);
  const out = [];
  for (let i = ix - 1; i <= ix + 1; i++) for (let j = iz - 1; j <= iz + 1; j++) {
    for (const p of firmPoles(common, world.roads, `${i}_${j}`)) if (p.x > x0 - 3 && p.x < x1 + 3 && p.z > z0 - 3 && p.z < z1 + 3) out.push(p);
  }
  return out;
}

/** How far a line turns at one of its points, radians. */
function bend(line, i) {
  const [p, q, r] = [line[i - 1], line[i], line[i + 1]];
  const [ax, az, bx, bz] = [q[0] - p[0], q[1] - p[1], r[0] - q[0], r[1] - q[1]];
  return Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
}

/** Direction of a leaf from its hinge. Gates open inwards: away from (dz, -dx), where the street is. */
export function leafLine({ x, z, dx, dz, width, open }, i) {
  const k = i === 0 ? 1 : -1;
  const [c, s] = [Math.cos(open[i]), Math.sin(open[i])];
  return { x: x - (dx * width * k) / 2, z: z - (dz * width * k) / 2, dx: dx * k * c - dz * s, dz: dz * k * c + dx * s, length: width / open.length };
}
const onLeaf = (gate, i, t) => {
  const l = leafLine(gate, i);
  return [l.x + l.dx * l.length * t, l.z + l.dz * l.length * t];
};

/** The end of a side wall turned to the house beside it, some centimetres into its wall. */
function anchor(p, h) {
  const { x, z, dist } = wallOf(h, p[0], p[1]);
  if (dist < 0.02) return null;
  const k = (dist + BURIED) / dist;
  return [p[0] + (x - p[0]) * k, p[1] + (z - p[1]) * k];
}

const beyond = (from, to, more) => {
  const l = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  return [to[0] + ((to[0] - from[0]) / l) * more, to[1] + ((to[1] - from[1]) / l) * more];
};

const nearestAlong = (line, at, x, z) => {
  const { index, t } = closestOnLine(x, z, line);
  return at[index] + (at[index + 1] - at[index]) * t;
};

/** The door of a house, or the middle of its front. @returns {P2} */
export function doorOf(h) {
  const { f, house, u0, u1 } = h;
  const { ground } = house;
  const what = ground?.steps ?? ground?.door ?? (ground?.bays?.length ? { x0: ground.bays[ground.entry]?.[0], x1: ground.bays[ground.entry]?.[1] } : null);
  const u = house.front && Number.isFinite(what?.x0) ? (what.x0 + what.x1) / 2 : (u0 + u1) / 2;
  const v = house.front ? Math.max(0, h.v1) : h.v1;
  return [f.ox + f.ux * u + f.nx * v, f.oz + f.uz * u + f.nz * v];
}

/**
 * Borders between streets and plots, linked into long lines that run past many plots.
 * @returns {Array<{line: P2[], owners: Array<{label: number, s0: number, s1: number, node: any, rim0: boolean, rim1: boolean}>}>}
 *   node: the place where the border to the plot before starts
 */
export function frontLines(borders) {
  const fronts = borders.filter((b) => b.out === STREET);
  const used = new Set();
  const out = [];
  const next = (b) => b.to?.borders.find((c) => c.out === STREET && c.from === b.to && !used.has(c));
  const before = (b) => b.from?.borders.find((c) => c.out === STREET && c.to === b.from && c !== b && !used.has(c));
  for (const start of fronts) {
    if (used.has(start)) continue;
    let first = start;
    const seen = new Set([start]);
    for (let b = before(first); b && !seen.has(b); b = before(first)) {
      seen.add(b);
      first = b;
    }
    const line = [];
    const owners = [];
    let length = 0;
    for (let b = first; b; b = next(b)) {
      used.add(b);
      const l = measure(b.points)[b.points.length - 1];
      line.push(...(line.length ? b.points.slice(1) : b.points));
      owners.push({ label: b.in, s0: length, s1: length + l, node: b.from, rim0: !b.from && !b.closed, rim1: !b.to && !b.closed });
      length += l;
    }
    out.push({ line, owners });
  }
  return out;
}

