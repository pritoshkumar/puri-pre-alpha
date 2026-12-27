// Rows of lamps along main streets, and rows of concrete or steel poles for overhead wires along the others.
//
// Planned once for the whole town, from streets, walking lines, zones and landmarks alone, so that every tile finds the same
// row of poles. Whether a place is free of steps in front of a house is known only to the tile it lies in. Poles for which that
// could matter are `loose`: their own tile may shift them a little along the street or leave them out, and so a wire that
// crosses the border of a tile ends only at poles that are not.
//
// Everything here is MODELLED: no source says where poles stand. Overhead and underground lines exist side by side in Puri
// (docs/references/street.md). The trunk and primary roads and the streets that have feeder pillars get no overhead wires here,
// and none cross Grand Road, where chariots 14 m high pass.

import { closestOnLine } from '../shared/polygon.js';
import { hash32 } from '../shared/rng.js';
import { WORLD } from '../shared/world_config.js';
import { chainsOf } from './chains.js';
import { NEAR_TEMPLE } from './density.js';
import { isGrandRoad, sideOf } from './lines.js';
import { RULES, round } from './placing.js';
import { MAST } from './plaza_models.js';
import { outerSides } from './scenes.js';
import { tileKeyAt } from './site.js';

export const LAMP = Object.freeze({ r: 0.11, height: 8 });
export const POLE = Object.freeze({ r: 0.13, height: 8.2 });
/** Half the distance between the two posts that carry a large transformer. */
export const TWIN = 1.1;
const SIZE = { lamp: LAMP, pole: POLE, mast: MAST };
/** Lamps also stand along the closed end of Grand Road, and on the sand beside the beach road. */
const LIT = Object.freeze({ zone: true, on: new Set(['earth', 'grass', 'sidewalk', 'plaza', 'roadway', 'median', 'beach']) });
const RULES_FOR = Object.freeze({ lamp: LIT, mast: LIT, pole: Object.freeze({}) });
const MAIN = new Set(['trunk', 'primary', 'secondary', 'tertiary']);
/** Main streets with wires on the side without lamps, unless they are named here. */
const WIRED = new Set(['secondary', 'tertiary']);
const FEEDERS = new Set(['VIP Road', 'Marine Drive Road']);
/** Streets for which feeder pillars of the underground network are reported. */
export const isFed = (seg) => isGrandRoad(seg) || FEEDERS.has(seg.name?.en);
/** Metres between two on the same side, by kind. */
const PITCH = Object.freeze({ lamp: 34, both: 42, pole: 28 });
/** Masts instead of lamps on Grand Road near the temple: metres from one to the next, which stands on the other side, and what it may be moved. */
const MASTS = Object.freeze({ pitch: 70, reach: 16 });
const BOTH = 11; // m: streets as wide as this have lamps on both sides
const STEP = 0.5;
const STEPS = 1.75; // m in front of a house that its steps may take
const CORNER = 2.5; // m from a crossing of streets
const SPAN = 46; // m, longest wire
const ARM = 0.7; // m that arms and wires reach out from a pole
const APART = 13; // m between two poles of different streets
const LATE = 5; // m that a row looks for room on its side of the street before it goes on on the other
const TRY = 3; // m between places that are tried for a wire

/** How the poles and wires of a street look. @returns {{steel: boolean, bundle: boolean, strands: number}} */
function lookOf(way) {
  const n = hash32('row', way);
  // bundle: insulated conductors twisted into one cable instead of bare wires; strands: telephone and television cables
  return { steel: n % 100 < 38, bundle: (n >>> 8) % 100 < 35, strands: 6 + ((n >>> 16) % 7) };
}

const plans = new WeakMap();

/**
 * @typedef {{id: string, kind: 'lamp' | 'mast' | 'pole', x: number, z: number, yaw: number, r: number, key: string, loose: boolean,
 *   chain: import('./chains.js').Chain, look: ReturnType<typeof lookOf>, s: number, side: 0 | 1, order: number}} Pole order: number of the pole in its row
 * @param {import('./placing.js').Common} common
 * @returns {{poles: Map<string, Pole[]>, spans: Map<string, Array<[Pole, Pole]>>, all: Pole[]}} by tile
 */
export function polePlan(common, roads) {
  let plan = plans.get(common);
  if (!plan) plans.set(common, (plan = makePlan(common, roads)));
  return plan;
}

/** Is a place beside the street good as far as the whole town knows? @returns {object | null} */
function poleAt(common, chain, s, side, kind) {
  if (s < 0 || s > chain.length) return null;
  const { r } = SIZE[kind];
  const spot = chain.spot(s, side, r);
  if (chain.clear(s, side) < spot.offset + r + RULES.house + 0.03) return null;
  const { tileSize } = WORLD;
  const m = RULES.border + r + 0.01;
  if ([spot.x, spot.z].some((v) => v - Math.floor(v / tileSize) * tileSize < m || Math.ceil(v / tileSize) * tileSize - v < m)) return null;
  if (common.conflict(round(spot.x, spot.z, r), RULES_FOR[kind])) return null;
  if (kind === 'pole' && [common.closed, common.chariots].some((area) => area.near(spot.x, spot.z, ARM))) return null;
  return spot;
}

function makePlan(common, roads) {
  const arms = new Map();
  for (const s of roads.segments) for (const n of [s.n0, s.n1]) arms.set(n, (arms.get(n) ?? 0) + 1);
  const all = [];
  const cells = new Map();
  const cell = (i, j) => (i + 4096) * 8192 + j + 4096;
  const crowded = (x, z) => {
    const [i, j] = [Math.floor(x / APART), Math.floor(z / APART)];
    for (let a = i - 1; a <= i + 1; a++) {
      for (let b = j - 1; b <= j + 1; b++) if (cells.get(cell(a, b))?.some((p) => Math.hypot(p.x - x, p.z - z) < APART)) return true;
    }
    return false;
  };
  const plan = { poles: new Map(), spans: new Map(), all };
  const put = (map, key, item) => (map.has(key) ? map.get(key).push(item) : map.set(key, [item]));
  const add = (pole) => {
    all.push(pole);
    put(plan.poles, pole.key, pole);
    put(cells, cell(Math.floor(pole.x / APART), Math.floor(pole.z / APART)), pole);
    return pole;
  };
  const steps = (chain, s, side, spot, r) => chain.clear(s, side, 1.2) < spot.offset + r + STEPS;

  const gate = common.landmarks.find((l) => l.id === 'lion-gate');
  const toGate = (chain, s, side) => { const { x, z } = chain.beside(s, side, chain.part(s).seg.width / 2); return gate ? Math.hypot(x - gate.x, z - gate.z) : Infinity; };
  const grand = chainsOf(roads).filter((c) => isGrandRoad(c.segments[0]));
  /** On alternate sides, if there is room. */
  const across = ({ chain, s, side }, k) => (sideOf(chain.beside(s, side, 0).yaw) === k % 2 ? 0 : MASTS.reach);
  for (let k = 1; k * MASTS.pitch < NEAR_TEMPLE; k++) {
    const places = grand.flatMap((chain) => outerSides(chain.segments[0]).flatMap((side) => Array.from({ length: Math.floor(chain.length) }, (_, s) => ({ chain, s, side, off: Math.abs(toGate(chain, s, side) - k * MASTS.pitch) }))))
      .filter((p) => p.off < MASTS.reach).sort((a, b) => a.off + across(a, k) - b.off - across(b, k));
    for (const { chain, s, side } of places) {
      const spot = poleAt(common, chain, s, side, 'mast');
      if (!spot || crowded(spot.x, spot.z)) continue;
      add({ ...spot, id: `mast/${k}`, kind: 'mast', look: null, r: MAST.r, s, side, chain, key: tileKeyAt(spot.x, spot.z), loose: true, order: k });
      break;
    }
  }

  for (const chain of chainsOf(roads)) {
    if (chain.length < 14) continue;
    const [first] = chain.segments;
    const look = lookOf(first.way);
    const main = MAIN.has(first.cls);
    const seed = hash32('poles', first.id);
    const corners = chain.nodes.filter((n) => arms.get(n.node) > 2).map((n) => n.s);
    const good = (s, side, kind) => (corners.some((c) => Math.abs(c - s) < CORNER) ? null : poleAt(common, chain, s, side, kind));
    const dark = (s, side) => isGrandRoad(first) && toGate(chain, s, side) < NEAR_TEMPLE; // there are masts

    let sides;
    if (main && first.width >= BOTH && !first.oneway) sides = [0, 1];
    else {
      // The side with more places; on one-way streets the outer kerb, which is on the left of whoever drives there.
      const count = [0, 0];
      for (let s = 3; s < chain.length; s += 6) for (const side of [0, 1]) if (good(s, side, 'lamp')) count[side]++;
      const wanted = first.oneway ? (first.oneway > 0 ? 0 : 1) : seed & 1;
      const other = 1 - wanted;
      sides = [count[other] > count[wanted] * 1.25 + 1 ? other : wanted];
    }
    /** @type {Array<{side: 0 | 1, kind: 'lamp' | 'pole', pitch: number, start: number}>} */
    const rows = sides.map((side, k) => ({ side, kind: main ? 'lamp' : 'pole', pitch: main ? PITCH[sides.length === 2 ? 'both' : 'lamp'] : PITCH.pole, start: (k * PITCH.both) / 2 }));
    if (main && sides.length === 1 && WIRED.has(first.cls) && !isFed(first)) rows.push({ side: 1 - sides[0], kind: 'pole', pitch: PITCH.pole, start: 15 });
    rows.forEach(({ side, kind, pitch, start }) => {
      const { r } = SIZE[kind];
      const end = chain.length - 1;
      let last = null;
      let order = 0;
      const place = (s, on) => {
        const spot = kind === 'lamp' && dark(s, on) ? null : good(s, on, kind);
        if (!spot || crowded(spot.x, spot.z)) return null;
        return { ...spot, s, side: on, chain, key: tileKeyAt(spot.x, spot.z), loose: steps(chain, s, on, spot, r) };
      };
      /** On its own side, or if there is none, `late` metres farther on also on the other. */
      const search = (s, late) => {
        // Beside lamps never two in a row: wires from one to the next would pass through the lamps between them.
        const own = main ? side : last?.side ?? side;
        const other = late && kind === 'pole' && !(main && last && last.side !== side);
        return place(s, own) ?? (other ? place(s, 1 - own) : null);
      };
      // A wire over the border of a tile needs one pole that both tiles know to stand there.
      const spans = (spot) => (last.key === spot.key || !last.loose || !spot.loose) && canSpan(common, last, spot);
      /** The next place of the row: where a wire reaches, if need be closer to the last pole than usual, else the first one that is free. */
      const next = (wanted) => {
        let spare = null;
        for (let s = wanted; s < end; s += STEP) {
          if (spare && s > last.s + SPAN) return spare;
          const spot = search(s, s >= wanted + LATE);
          if (!spot) continue;
          if (kind === 'lamp' || !last || spans(spot)) return spot;
          spare ??= spot;
          s += TRY - STEP;
        }
        if (kind === 'pole' && last) for (let s = Math.min(wanted, end) - TRY; s > last.s + APART; s -= TRY) {
          const spot = search(s, true);
          if (spot && spans(spot)) return spot;
        }
        return spare;
      };
      for (let spot = next(3 + ((seed >>> 4) % 80) / 10 + start); spot; spot = next(last.s + pitch)) {
        const { x, z, yaw, s, key, loose } = spot;
        const pole = add({ id: `${first.id}/${side}/${order}`, kind, look, x, z, yaw, r, key, loose, chain, s, side: spot.side, order: order++ });
        // Drawn by the tile that knows more: the one of the pole that might not stand there.
        if (kind === 'pole' && last && spans(pole)) put(plan.spans, last.loose ? last.key : key, [last, pole]);
        last = pole;
      }
    });
  }
  return plan;
}

/** May wires hang between two poles of the same row? Not across Grand Road, not over closed ground, not through a house. */
function canSpan(common, p, q) {
  const length = Math.hypot(q.x - p.x, q.z - p.z);
  if (length > SPAN) return false;
  if (common.closed.crosses([p.x, p.z], [q.x, q.z]) || common.chariots.crosses([p.x, p.z], [q.x, q.z])) return false;
  const { chain } = p;
  for (let t = 0; t <= length + 1; t += 1) {
    const [x, z] = [p.x + ((q.x - p.x) * t) / length, p.z + ((q.z - p.z) * t) / length];
    const { dist, along, x: cx, z: cz } = closestOnLine(x, z, chain.points);
    const part = chain.part(along);
    const side = (x - cx) * part.dz - (z - cz) * part.dx > 0 ? 0 : 1;
    if (dist > chain.clear(along, side) - 0.5) return false;
  }
  return true;
}

/**
 * The poles of one tile, each at its final place. Loose ones may move a little along the street.
 * @param {import('./placing.js').Plot} plot
 * @returns {Array<Pole & {at: {x: number, z: number, yaw: number}}>}
 */
export function standPoles(plot, plan) {
  const out = [];
  for (const pole of plan.poles.get(plot.site.key) ?? []) {
    const { x, z, yaw, r, kind, chain, s, side } = pole;
    let at = { x, z, yaw };
    if (pole.loose) {
      const good = (q) => q && !plot.conflict(round(q.x, q.z, r), RULES_FOR[kind]) && !plot.slit([round(q.x, q.z, r)]);
      for (let d = 0; d < 5 && !good(at); d += 0.5) at = [s + d, s - d].map((t) => poleAt(plot.common, chain, t, side, kind)).find(good) ?? null;
      if (!at) continue;
    }
    plot.take(round(at.x, at.z, r));
    out.push({ ...pole, at });
  }
  return out;
}

/**
 * Poles of a tile that stand exactly where the plan puts them, because wires from another tile end there. Walls and trees
 * have to leave them free; the other poles give way to `ctx.plots`.
 * @returns {import('./placing.js').Outline[]}
 */
export const firmPoles = (common, roads, key) => (polePlan(common, roads).poles.get(key) ?? []).filter((p) => !p.loose).map((p) => round(p.x, p.z, p.r));
