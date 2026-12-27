// What stands between the mapped houses: walls with their gates, yards, vacant plots, trees and shrubs away from the beach.
//
//   plotsOf(tile, world) -> the plan of a tile, the same for every level of detail; world.around holds the tiles around it
//   buildPlots(tile, ctx) -> {parts, colliders, instances, labels}, ctx = world plus {lod, quarter}
//   prototypes[name](lod) -> MeshPart[], names start with plot/
//
// Everything here is MODELLED, see docs/references/plots.md.

import { poolReservationInput, poolHeldOwners } from './pool_exact_hold.js';
import { boxRing, cylinder, prism } from '../shared/colliders.js';
import { holdCoastalVolume } from '../arch/coastal_hold.js';
import { MeshBuilder } from '../shared/mesh_builder.js';
import { hash32 } from '../shared/rng.js';
import { closestOnLine, pointInRing } from '../shared/polygon.js';
import { WORLD } from '../shared/world_config.js';
import { shape, round } from '../street/placing.js';
import { groundOf } from '../street/site.js';
import { bordersOf, sweep } from './borders.js';
import { drawFar, farWalls } from './far.js';
import { heightOf, solidsOfThing } from './fixtures.js';
import { Layout, leafLine } from './layout.js';
import { GATE_HEIGHT, LEAVES } from './panels.js';
import { Place } from './place.js';
import { Planting } from './planting.js';
import { QUARTER, RULES } from './rules.js';
import { stemsOf } from './shrubs.js';
import { SPECIES } from './species.js';
import { Survey } from './survey.js';
import { settle, trianglesOf } from './things.js';
import { trees } from './trees.js';
import{banyanCanarySite}from'./banyan_canary_site.js';
import { drawPost, drawRun, panelsOf, solidPost, solidsOf } from './walls.js';

export { EXCLUDED, RULES } from './rules.js';
/** Only tall trees are drawn as copies: they sway and can be seen from afar. Everything else is part of its quarter. */
export const prototypes = Object.freeze(trees);

const plans = new WeakMap();

/** @returns {any} kept with the tile */
export function plotsOf(tile, world) {
  let plan = plans.get(tile);
  if (plan) return plan;
  const reserved = poolReservationInput(tile, world);
  const survey = new Survey(reserved.tile, reserved.world);
  sweep(survey);
  const found = bordersOf(survey);
  const place = new Place(reserved.world);
  const layout = new Layout(survey, place, found);
  const planting = new Planting(survey, layout, place, reserved.world);
  plan = { key: tile.key, survey, borders: found.borders, runs: layout.runs, posts: layout.posts, gates: layout.gates, stats: layout.stats, closures: layout.closures, far: farWalls(layout.stretches), plants: planting.plants, things: planting.things };
  const ground = groundOf(world.terrain);
  plan.colliders = [];
  plan.pumpSolids = new Set(); // those of plan.colliders that belong to modelled pumps, see src/shared/modelled_pumps.js
  for (const r of plan.runs) solidsOf(r, ground, plan.colliders);
  for (const p of plan.posts) solidPost(p, ground, plan.colliders);
  for (const g of plan.gates) for (const l of leavesOf(g)) plan.colliders.push(prism(boxRing(l.x + (l.dx * l.width) / 2, l.z + (l.dz * l.width) / 2, l.width / 2, 0.025, l.yaw), ground(l.x, l.z) + 0.04, ground(l.x, l.z) + GATE_HEIGHT * l.scale, 'plot:gate'));
  for (const p of plan.plants) {
    const { trunk, solid } = SPECIES[p.kind];
    const g = ground(p.x, p.z);
    if (p.kind === 'banana') {
      const [c, s] = [Math.cos(p.yaw), Math.sin(p.yaw)];
      for (const { foot, head, h, r } of stemsOf(p.variant)) {
        const [x, z] = [((foot[0] + head[0]) / 2) * p.scale, ((foot[2] + head[2]) / 2) * p.scale];
        plan.colliders.push(cylinder(p.x + c * x + s * z, p.z - s * x + c * z, r * p.scale, g - 0.1, g + h * p.scale, 'plot:tree'));
      }
    } else if (trunk > 0) plan.colliders.push(cylinder(p.x, p.z, trunk * p.scale, g - 0.2, g + solid * p.scale, 'plot:tree'));
  }
  for (const t of plan.things) {
    const g = ground(t.x, t.z);
    const [c, s] = [Math.cos(t.yaw) * t.scale, Math.sin(t.yaw) * t.scale];
    const tag = `plot:${t.name.replace(/_\d+$/, '')}`;
    const first = plan.colliders.length;
    for (const { x, z, r, hx, hz, y0, y1 } of solidsOfThing(t.name)) {
      const [px, pz] = [t.x + c * x + s * z, t.z - s * x + c * z];
      if (r) plan.colliders.push(cylinder(px, pz, r * t.scale, g + y0 * t.scale, g + y1 * t.scale, tag));
      else plan.colliders.push(prism(boxRing(px, pz, hx * t.scale, hz * t.scale, t.yaw), g + y0 * t.scale, g + y1 * t.scale, tag));
    }
    if (t.name === 'pump') for (const c of plan.colliders.slice(first)) plan.pumpSolids.add(c);
  }
  /** What the street furniture has to keep clear of; by the tag it keeps more room in front of gates. */
  plan.outlines = plan.colliders.map((c) => ({ ...(c.ring ? shape(c.ring) : round(c.x, c.z, c.r)), tag: c.tag }));
  plans.set(tile, plan);
  return plan;
}

/**
 * May something round stand here that others bring, such as a tree of the coast? Not in or beside anything solid of this folder, where
 * nobody could pass between the two, and not in the way in through a gate.
 * @param {any} plan of the tile in which it stands @param {number} x @param {number} z @param {number} r its radius
 */
export function roomFor(plan, x, z, r) {
  const least = r + RULES.pole;
  if (plan.gates.some((g) => Math.hypot(g.x - x, g.z - z) < g.width / 2 + least)) return false;
  return plan.colliders.every((c) => (c.ring ? !pointInRing(x, z, c.ring) && closestOnLine(x, z, c.ring, true).dist >= least : Math.hypot(c.x - x, c.z - z) >= c.r + least));
}

/** The leaves of a gate: hinge, direction, shape. */
function leavesOf(gate) {
  const { open, leaf, steel, width } = gate;
  const each = width / open.length;
  const size = LEAVES.reduce((best, w) => (Math.abs(w - each) < Math.abs(best - each) ? w : best));
  return open.map((_, i) => {
    const { x, z, dx, dz } = leafLine(gate, i);
    return { x, z, dx, dz, yaw: Math.atan2(-dz, dx), width: each, scale: each / size, name: `gate_${leaf}_${Math.round(size * 100)}`, tint: leaf === 'bamboo' ? 0xffffff : steel };
  });
}

const middle = (line) => {
  const i = (line.length - 1) >> 1;
  return line.length === 2 ? [(line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2] : line[i];
};

// QA-only exact derived property output: keep the old Survey/Layout and all placement reservations.
function heldPlot(plan) {
  const expected = { '-5_7': [3, 2, 1, 8], '-5_8': [1, 0, 0, 4] }[plan.key];
  if (!expected) return null;
  const h = plan.survey.holdings.find(h => holdCoastalVolume(h.building));
  if (!h) return null;
  const runs = plan.runs.filter(r => r.id === h.id), posts = plan.posts.filter(p => p.id === h.id), gates = plan.gates.filter(g => g.id === h.id);
  // Exact former generated owner only; fail closed if source input or shared boundary changes.
  if (runs.length !== expected[0] || posts.length !== expected[1] || gates.length !== expected[2] ||
      plan.runs.some(r => r.id !== h.id && r.id.split('|').includes(h.id))) return null;
  return { id: h.id, runs, posts, gates, count: expected[3] };
}

// Exact approved, modelled-only vacant-plot wall removal. The raw road and
// tile, full native arrays and plan reservations are unchanged; drift keeps
// every structure. Adjacent independently owned wire/bamboo and the ambiguous
// mapped roofprint's shared boundary are never suppressed.
const VACANT_COAST = Object.freeze({
  '-4_7': { ids: ['vacant/746288616/1/35'], hashes: [3915140831,222049179,4028333863,4152662694,2487446516,1719243539,1477040935], runs: 1, far: 1, count: 3 },
  '-6_8': { ids: ['vacant/746288616/1/15|vacant/746288616/1/16','vacant/746288616/1/14|vacant/746288616/1/15'], hashes: [4227495976,222049179,2707718821,2661639484,3999450714,3829986024,1229792155], runs: 2, far: 0, count: 2 },
});
export function heldVacantCoastalWalls(plan, tile, roads) {
  const g = VACANT_COAST[plan.key];
  if (!g || tile.key !== plan.key) return null;
  const inputs = { tile, roads, runs: plan.runs, posts: plan.posts, gates: plan.gates, far: plan.far, colliders: plan.colliders };
  if (Object.entries(inputs).some(([key,v],i) => hash32('coast vacant '+key,JSON.stringify(v)) !== g.hashes[i])) return null;
  const runs = plan.runs.filter(r => g.ids.includes(r.id));
  const posts = plan.posts.filter(p => g.ids.includes(p.id));
  const gates = plan.gates.filter(r => g.ids.includes(r.id));
  if (runs.length !== g.runs || posts.length || gates.length || plan.far.filter(r => g.ids.includes(r.id)).length !== g.far ||
      runs.some(r => r.kind !== 'wall' || r.id.split('|').some(id => !id.startsWith('vacant/')))) return null;
  return { ids: g.ids, runs, posts, gates, count: g.count };
}
const isHeld = (held, r) => Boolean(held && (held.ids ? held.ids.includes(r.id) : held.id === r.id));

function withoutHeldPlotColliders(plan, held, ground) {
  if (!held) return plan.colliders;
  const target = [];
  for (const r of held.runs) solidsOf(r, ground, target);
  for (const p of held.posts) solidPost(p, ground, target);
  for (const g of held.gates) for (const l of leavesOf(g)) target.push(prism(boxRing(l.x + (l.dx * l.width) / 2, l.z + (l.dz * l.width) / 2, l.width / 2, 0.025, l.yaw), ground(l.x, l.z) + 0.04, ground(l.x, l.z) + GATE_HEIGHT * l.scale, 'plot:gate'));
  const keys = new Map();
  for (const c of target) { const k = JSON.stringify(c); keys.set(k, (keys.get(k) ?? 0) + 1); }
  const kept = [];
  for (const c of plan.colliders) { const k = JSON.stringify(c), n = keys.get(k) ?? 0; if (n) keys.set(k, n - 1); else kept.push(c); }
  if (target.length !== held.count || [...keys.values()].some(n => n !== 0) || plan.colliders.length - kept.length !== held.count)
    throw new Error('Coastal held plot exact collider receipt mismatch');
  return kept;
}

export function buildPlots(tile, ctx) {
  const plan = plotsOf(tile, ctx);
  const poolHeld = poolHeldOwners(tile, plan);
  const held = heldPlot(plan) ?? heldVacantCoastalWalls(plan, tile, ctx.roads) ?? poolHeld;
  const { lod, quarter = null, terrain, noPumps = false } = ctx;
  const [ix, iz] = tile.key.split('_').map(Number);
  const { tileSize: size } = WORLD;
  const mine = (x, z) => quarter === null || (x >= (ix + 0.5) * size ? 1 : 0) + (z >= (iz + 0.5) * size ? 2 : 0) === quarter;
  const ground = groundOf(terrain);
  const mb = new MeshBuilder();
  const selected=banyanCanarySite(tile,ctx,plan,ground);
  const instances = plan.plants.filter((p) => p.tall && mine(p.x, p.z) && !poolHeld?.plants.has(p)).map((p) => ({ proto: selected?.plant===p?'plot/banyan_v2_canary':`plot/${p.kind}_${p.variant}`,  x: p.x, y: ground(p.x, p.z) - 0.02, z: p.z, yaw: p.yaw, scale: p.scale, tint: p.tint }));
  if (lod === 2) drawFar(mb, plan.far.filter((w) => mine(...middle(w.line)) && !isHeld(held, w)), ground);
  else {
    const things = [];
    const omitted = held ? new MeshBuilder() : null;
    for (const r of plan.runs) {
      if (!mine(...middle(r.line))) continue;
      const omit = isHeld(held, r);
      drawRun(omit ? omitted : mb, r, lod, ground);
      if (lod === 0 || r.kind === 'grille') for (const p of panelsOf(r, ground)) things.push({ ...p, solid: true, qaHeld: omit });
    }
    for (const p of plan.posts) {
      if (!mine(p.x, p.z)) continue;
      const omit = isHeld(held, p);
      drawPost(omit ? omitted : mb, p, lod, ground);
      if (p.lamp) things.push({ name: 'globe', x: p.x, y: ground(p.x, p.z) + p.h + 0.12, z: p.z, yaw: p.yaw, high: p.h + 0.4, qaHeld: omit });
    }
    for (const g of plan.gates) if (mine(g.x, g.z)) for (const l of leavesOf(g)) things.push({ ...l, y: ground(l.x, l.z), high: GATE_HEIGHT, solid: true, qaHeld: isHeld(held, g) });
    for (const p of plan.plants) if (!p.tall && mine(p.x, p.z)) things.push({ ...p, name: `${p.kind}_${p.variant}`, y: ground(p.x, p.z) - 0.02, high: SPECIES[p.kind].height * p.scale, solid: SPECIES[p.kind].trunk > 0, open: p.where === 'field' || p.where === 'vacant', qaHeld: poolHeld?.plants.has(p) === true });
    for (const t of plan.things) if (mine(t.x, t.z)) things.push({ ...t, y: ground(t.x, t.z), high: heightOf(t.name) * t.scale, solid: solidsOfThing(t.name).length > 0, qaHeld: poolHeld?.things.has(t) === true || (noPumps && t.name === 'pump') });
    for (const t of things) t.street = plan.survey.street[plan.survey.index(t.x, t.z)] ?? 0;
    const { triangles, fine, low, over, near } = QUARTER;
    const spent = omitted ? trianglesOf(omitted) : 0;
    if (lod === 0) settle(mb, things, triangles[0] - spent, fine, t => t.qaHeld === true);
    else settle(mb, things.filter((t) => t.high > over || (t.high > low && (t.open || t.street < near))).map((t) => ({ ...t, solid: false })), triangles[1] - spent, -Infinity, t => t.qaHeld === true);
  }
  const solids = quarter === null ? [...(poolHeld ? plan.colliders.filter((_,i) => !poolHeld.colliderIndices.has(i)) : withoutHeldPlotColliders(plan, held, ground)),...(selected?.roots??[])] : [];
  return { parts: mb.build(), colliders: noPumps ? solids.filter((c) => !plan.pumpSolids.has(c)) : solids, instances, labels: [] };
}
