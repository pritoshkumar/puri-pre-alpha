// Carriageways, lanes and sidewalks. Every detail is cut out of the surface it lies in, so nothing is coplanar with anything.
//
// What OSM knows is the centre line, the class and sometimes the material. Everything drawn here on top of that is MODELLED:
// slab joints, drains, repairs, manholes, markings, and the paving in front of houses. Choices depend only on the way and on
// the position along it, never on the tile, so both sides of a tile border agree.

import { asphalt, roadFromAfar } from './asphalt.js';
import { cover, DRAIN, drainsOf, manhole } from './drains.js';
import { drawLot } from './dressing.js';
import { typeOf } from './fronts.js';
import { Outline } from './outline.js';
import { hash, soilTone, wearTone } from './partition.js';
import { grey, isPaved } from './pavings.js';
import { cutRect, divide, extent, looseLeg, slices, uvAcross, uvAlong } from './streets.js';
import { shoulderBeside } from './pilot.js';
import { crackle, drifts, litter } from './strew.js';

const PANEL = 4; // m: joint distance in the concrete_road texture, whose joint lies at u = 0
const CAMBER = 0.022;
const FAR = Object.freeze({ r: 0.83, g: 0.805, b: 0.77 }); // what dust, stains and repairs leave of new cement, on average
const DUSTY = Object.freeze({ ...grey(0.98), across: [0, 0, 0], nodes: [0, 1, 0.9] }); // tarmac at the corners of a crossing, where nobody drives

const has = (region) => region.length > 0;

/**
 * @param {import('./dressing.js').Env} env
 * @param {import('./partition.js').Ground} ground
 * @param {import('./streets.js').Street | undefined} street
 * @param {import('./fronts.js').Fronts} fronts
 * @param {import('./plinths.js').Plinths} plinths
 */
export function buildRoadway(env, ground, street, fronts, plinths) {
  const { sheets, lift } = env;
  const { mat, loops, surface } = ground;
  if (env.lod === 2 || !street) {
    const leg = looseLeg(surface.angle ?? 0);
    sheets.region(mat, loops, lift, uvAlong(leg), mat === 'asphalt' && street ? roadFromAfar(street) : mat === 'concrete_road' ? FAR : grey(0.93));
    return;
  }
  const road = { ...env, street, mat, fronts, plinths };
  for (const { leg, loops: region } of divide(street, loops)) {
    if (mat === 'asphalt') {
      const [outL, inner, outR] = slices(region, leg.t, [-street.half, street.half]);
      if (has(outL)) frontage(road, leg, outL, -1);
      if (has(outR)) frontage(road, leg, outR, 1);
      if (has(inner)) asphalt(road, leg, inner);
    } else if (mat === 'concrete_road') concrete(road, leg, region);
    else if (mat === 'earth') track(road, leg, region);
    else paved(road, leg, region);
  }
}

// --- concrete lanes --------------------------------------------------------------------------------------------------

function concrete(road, leg, region) {
  const { street, lod } = road;
  const h = street.half;
  const drains = drainsOf(street);
  const l = drains & 1 ? -h + DRAIN : -h;
  const r = drains & 2 ? h - DRAIN : h;
  const [outL, drainL, middle, drainR, outR] = slices(region, leg.t, [-h, l, r, h]);
  if (has(outL)) frontage(road, leg, outL, -1);
  if (has(outR)) frontage(road, leg, outR, 1);
  if (drains & 1 && has(drainL)) cover(road, drainL, leg, -h, street.way * 2);
  if (drains & 2 && has(drainR)) cover(road, drainR, leg, h - DRAIN, street.way * 2 + 1);
  const field = drains & 1 ? middle : [...drainL, ...middle];
  const lane = drains & 2 ? field : [...field, ...drainR];
  if (!has(lane)) return;

  const tone = 0.92 + 0.1 * street.trait(1);
  const warm = 0.03 + 0.05 * street.trait(2);
  // Trodden pale in the middle, dark and dusty along the walls and drains.
  const look = { ...grey(tone, warm), across: leg.t, camber: CAMBER, nodes: [-h, 0.88, 0.8, 0, 1.02, 0, h, 0.88, 0.8], field: wearTone };
  if (lod > 0) {
    road.sheets.region('concrete_road', lane, road.lift, uvAlong(leg), look);
    return;
  }
  const [lo, hi] = extent(lane, leg.s);
  const first = Math.floor(lo / PANEL) + 1;
  const joints = Array.from({ length: Math.max(0, Math.ceil(hi / PANEL) - first) }, (_, k) => (first + k) * PANEL);
  slices(lane, leg.s, joints).forEach((panel, k) => {
    if (has(panel)) slab(road, leg, panel, first - 1 + k, look);
  });
  litter(road, lane, lane.map((l) => new Outline(l, null)), 9, 'street', leg);
  crackle(road, lane, 20, 0, leg);
  drifts(road, lane, leg, 40);
}

/** One cast panel of a lane, with whatever happened to it since. */
function slab(road, leg, panel, index, look) {
  const { street, sheets, lift } = road;
  const pick = (salt) => hash(street.way, index, salt);
  let k = 0.93 + 0.07 * pick(3);
  const age = pick(4);
  if (age < 0.07) k *= 1.06; // cast anew
  else if (age < 0.16) k *= 0.89; // old and dark
  const finish = { ...look, r: Math.min(1, look.r * k), g: Math.min(1, look.g * k), b: Math.min(1, look.b * k), tiltX: (pick(5) - 0.5) * 0.012, tiltZ: (pick(6) - 0.5) * 0.012 };
  // The joint of the texture stays on the joint of the slabs when it is moved sideways or mirrored along the lane.
  let uv = uvAlong(leg, 0, pick(7) * PANEL);
  if (pick(2) < 0.5) uv = [-uv[0], -uv[1], -uv[2], uv[3], uv[4], uv[5]];
  const s = index * PANEL;
  const h = street.half;
  const event = pick(8);
  let rest = [panel];
  if (h > 1.6 && event < 0.1) {
    const at = s + 1.2 + 1.6 * pick(9);
    const t = (pick(10) - 0.5) * (h - 0.9);
    rest = [];
    manhole(road, leg, cutRect(panel, leg, at - 0.45, at + 0.45, t - 0.45, t + 0.45, rest), at, t, pick(11));
  } else if (h > 1.2 && event < 0.24) {
    // A repair: broken up for a pipe and filled again, or a smear of fresh cement.
    const across = pick(9) < 0.45;
    const [s0, s1] = across ? [s + 0.7 + 2 * pick(10), 0.45] : [s + 0.4 + 1.2 * pick(10), 0.9 + 1.3 * pick(12)];
    const w = across ? h * 2 : 0.5 + 0.9 * pick(11);
    const t0 = across ? -h : -h + 0.5 + (h * 2 - 1 - w) * pick(13);
    rest = [];
    const patch = cutRect(panel, leg, s0, s0 + s1, t0, t0 + w, rest);
    const fresh = pick(14);
    if (has(patch)) {
      const c = fresh < 0.2 ? 0.62 : 0.8 + 0.2 * fresh;
      sheets.region(fresh < 0.2 ? 'asphalt' : 'concrete_road', patch, lift, uvAcross(leg, 2 + pick(15), 0.7), { ...finish, ...grey(c, 0.04), nodes: null });
    }
  }
  for (const part of rest) for (const strip of slices(part, leg.t, [0])) if (has(strip)) sheets.region('concrete_road', strip, lift, uv, finish);
}

// --- the strip between a street and the houses beside it ----------------------------------------------------------------

/** The parts of the mapped street beyond its width belong to the householders like the open ground beside it (fronts.js). */
function frontage(road, leg, region, side) {
  const { street, sheets, lift, mat, fronts, plinths } = road;
  const [lo, hi] = extent(region, leg.s);
  // Near a crossing the ground beside the lane is the crossing itself.
  const crossing = street.inJunction((lo + hi) / 2) || street.inJunction(lo) || street.inJunction(hi);
  for (const rest of plinths.cut(road, region)) if (crossing) sheets.region(mat, rest, lift, uvAlong(leg), mat === 'asphalt' ? DUSTY : { ...grey(0.88, 0.04), field: wearTone });
  else fronts.divide({ street, leg, type: typeOf(street) }, side, rest, (lot, loops) => drawLot(road, lot, loops, leg, fronts), null);
}

// --- other streets --------------------------------------------------------------------------------------------------

/** Unpaved: two ruts, a softer middle. */
function track(road, leg, region) {
  const { street, sheets, lift } = road;
  const h = street.half;
  const nodes = h > 1.4 ? [-h, 0.86, 0, -1.15, 0.98, 0, -0.7, 1, 0, -0.3, 0.9, 0, 0.3, 0.9, 0, 0.7, 1, 0, 1.15, 0.98, 0, h, 0.86, 0] : [-h, 0.9, 0, 0, 1, 0, h, 0.9, 0];
  const cuts = nodes.filter((_, i) => i % 3 === 0).slice(1, -1);
  for (const part of slices(region, leg.t, cuts)) if (has(part)) sheets.region('earth', part, lift, uvAlong(leg), { ...grey(1, 0.02), nodes, across: leg.t, field: soilTone });
}

/** Laid streets: a field between two edge courses. */
function paved(road, leg, region) {
  const { street, sheets, lift, mat } = road;
  const h = street.half;
  const w = Math.min(0.4, h * 0.2);
  const [outL, courseL, field, courseR, outR] = slices(region, leg.t, [-h, -h + w, h - w, h]);
  const tone = 0.88 + 0.12 * street.trait(1);
  for (const part of [outL, field, outR]) if (has(part)) sheets.region(mat, part, lift, uvAlong(leg), { ...grey(tone, 0.03), across: leg.t, camber: CAMBER * 0.6 });
  const course = mat === 'paver' ? { r: 0.92, g: 0.68, b: 0.58 } : grey(0.74, 0.05);
  for (const part of [courseL, courseR]) if (has(part)) sheets.region(mat, part, lift, uvAcross(leg), course);
}

/**
 * Sidewalk inside its kerb stones: pavers laid along the street, with the usual wounds.
 * @param {number[][]} loops
 */
export function buildSidewalk(sheets, ground, loops, street, lod) {
  const { mat, lift, surface } = ground;
  const scheme = street ? street.trait(81) : 0.3;
  const field = scheme < 0.45 ? grey(0.92, 0.02) : scheme < 0.7 ? { r: 0.98, g: 0.8, b: 0.7 } : { r: 1, g: 0.93, b: 0.76 };
  if (!street || lod === 2) {
    if (has(loops)) sheets.region(mat, loops, lift, uvAlong(looseLeg(surface.angle ?? 0)), field);
    return;
  }
  for (const { leg, loops: region } of divide(street, loops)) {
    if (!has(region)) continue;
    const uv = uvAlong(leg);
    if (lod === 1) {
      sheets.region(mat, region, lift, uv, field);
      continue;
    }
    const [s0, s1] = extent(region, leg.s);
    const [t0, t1] = extent(region, leg.t);
    const side = t0 + t1 > 0 ? 1 : 0;
    let rest = region;
    for (let k = Math.floor(s0 / 6); k * 6 < s1 && has(rest); k++) {
      const pick = (salt) => hash(street.way * 2 + side, k, salt);
      const event = pick(82);
      if (event > 0.3) continue;
      const at = k * 6 + 0.4 + 3 * pick(83);
      const w = Math.min(0.62, (t1 - t0) * 0.7);
      const c = t0 + 0.1 + (t1 - t0 - w - 0.2) * pick(84);
      const len = event < 0.12 ? 0.62 : 0.7 + 1.4 * pick(85);
      const pieces = [];
      const inside = cutRect(rest, leg, at, at + len, c, c + w, pieces);
      rest = [];
      for (const p of pieces) {
        if (extent(p, leg.s)[0] >= at + len - 1e-6) rest = p;
        else sheets.region(mat, p, lift, uv, field);
      }
      if (!has(inside)) continue;
      if (event < 0.12) sheets.region('concrete_road', inside, lift, uvAlong(leg, 1.2 - at + PANEL, 0.6), { ...grey(0.7 + 0.2 * pick(86), 0.04), tiltX: (pick(87) - 0.5) * 0.05 }); // chamber cover
      else if (event < 0.2) sheets.region('concrete_road', inside, lift, uvAcross(leg, 2, pick(86)), grey(0.86, 0.03)); // cement instead of blocks
      else if (event < 0.25) sheets.region('earth', inside, lift, uv, grey(0.94, 0.03)); // blocks missing
      else sheets.region(mat, inside, lift, uvAlong(leg, 0.37, 0.21), { r: field.r * 0.86, g: field.g * 0.86, b: field.b * 0.86, tiltX: (pick(87) - 0.5) * 0.06, tiltZ: (pick(88) - 0.5) * 0.06 }); // sunken
    }
    if (has(rest)) sheets.region(mat, rest, lift, uv, field);
  }
}

/**
 * What the sand along the edges of a street has to know, see buildTrims(): drains stay visible, and beside bare soil there is
 * more of it than beside a paved lot.
 */
export function verge(street, fronts) {
  const drains = drainsOf(street);
  const covered = (x, z) => {
    for (const { t, ox, oz, ux, uz, len } of street.legs) {
      const along = (x - ox) * ux + (z - oz) * uz;
      if (along < -1 || along > len + 1) continue;
      const v = t[0] * x + t[1] * z + t[2];
      if (Math.abs(v) <= street.half + 0.3 && Math.abs(v) >= street.half - 0.6) return (drains & (v < 0 ? 1 : 2)) !== 0;
    }
    return false;
  };
  const onEdge = (x, z) => street.legs.some(({ t, ox, oz, ux, uz, len }) => {
    const along = (x - ox) * ux + (z - oz) * uz;
    return along > -1 && along < len + 1 && Math.abs(Math.abs(t[0] * x + t[1] * z + t[2]) - street.half) < 0.06;
  });
  return {
    limit: drains === 0 ? undefined : (x, z) => (covered(x, z) ? 0.24 : Infinity),
    // Beside the shoulder of the pilot its own ragged edge takes the place of the sand.
    done: street.tarmac ? onEdge : fronts.pilot ? (x, z) => onEdge(x, z) && shoulderBeside(fronts.lotAt(street, x, z)) : undefined,
    soft: (x, z) => {
      const lot = fronts.lotAt(street, x, z);
      return lot && isPaved(lot) ? 0.1 : 1;
    },
  };
}
