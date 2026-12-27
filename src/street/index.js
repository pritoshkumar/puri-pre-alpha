// What stands in the streets: limits of the modelled area, vehicle barriers, lamps, power lines, small things and public signs.
//
//   furnish(tile, roads, ctx) -> {parts, colliders, instances, labels}
//   buildBarrier(barrier, ctx) -> the same, for walls, fences and hedges that belong to no landmark
//   prototypes[name](lod) -> MeshPart[] for everything that stands in many places

import { MeshBuilder, placement } from '../shared/mesh_builder.js';
import { putBeach, putBoats } from './beach.js';
import { filterHeldCoastalCabins } from './coastal_cabins_hold.js';
import { putClutter } from './clutter.js';
import { buildFlyoverFoot } from './flyover.js';
import { putForecourt } from './forecourt.js';
import { buildLimits, limitPlan } from './limits.js';
import { Common, Plot, round, shape, stops } from './placing.js';
import { POINT_MODELS } from './point_models.js';
import { putPoints } from './points.js';
import { polePlan } from './poles.js';
import { putWheels } from './parked.js';
import { drawPaving } from './paving.js';
import { putPlaza } from './plaza.js';
import { PLAZA_SINGLE } from './plaza_models.js';
import { putPower } from './power.js';
import { drawFlags } from './roadside_models.js';
import { RUBBISH_MODELS } from './rubbish.js';
import { buildSigns, platesOf, standSigns } from './signs.js';
import { Site, groundOf } from './site.js';
import { putStalls } from './stalls.js';
import { putStation } from './station.js';
import { putFronts } from './shopfronts.js';
import { STATION_MODELS } from './station_models.js';
import { TARP_MODELS } from './tarps.js';
import { trainsIn } from './trains.js';
import { buildVehicleLimits } from './vehicle_limits.js';
import { drawWires, wiresOf } from './wires.js';

export { buildBarrier } from './barrier.js';
export { Common } from './placing.js';
export { firmPoles } from './poles.js';
export { prototypes } from './props.js';
export { STAND } from './station_plan.js';

/** What is drawn into its tile, because there are only a few of it. */
const SINGLE = { ...POINT_MODELS, ...STATION_MODELS, ...TARP_MODELS, ...RUBBISH_MODELS, ...PLAZA_SINGLE };

export function furnish(tile, roads, ctx) {
  const { lod, terrain, coverage = null, zones = null, graph = null, faces = {}, noPumps = false } = ctx;
  const out = { mb: lod === 2 ? null : new MeshBuilder(), lod, colliders: [], instances: [], labels: [], ground: groundOf(terrain), site: Site.of(tile), faces: faces ?? {} };
  // First of all, so that everything else keeps off the trains.
  const trains = trainsIn(tile, roads, out.ground);
  out.instances.push(...trains.instances);
  out.colliders.push(...trains.colliders);
  if (coverage) {
    buildLimits(out, coverage, tile.buildings, ctx);
    for (const foot of limitPlan(coverage).feet.get(tile.key) ?? []) buildFlyoverFoot(out, foot, roads);
  }
  if (coverage && zones && graph) {
    const common = Common.of({ ...ctx, roads });
    buildVehicleLimits(out, zones, roads, graph, common);
    const placed = placedIn(tile, roads, ctx, out, common);
    const visible = filterHeldCoastalCabins(placed, tile, roads);
    // Keep deterministic pre-existing ground litter/weather scatter input, not a physical/visible cabin.
    if(visible!==placed) out.groundFurniture = [...out.instances, ...placed.instances];
    out.colliders.push(...visible.colliders);
    out.instances.push(...visible.instances);
    out.labels.push(...visible.labels);
    buildSigns(out, placed.signs);
    if (out.mb) {
      drawWires(out.mb, wiresOf(placed.plot, placed.plan, placed.poles, out.ground), lod);
      for (const s of placed.strings) drawFlags(out.mb, s, lod);
      for (const { model, x, y, z, yaw, o } of placed.single) out.mb.within(placement(x, y, z, yaw), () => SINGLE[model].draw(out.mb, lod, { ...o, face: out.faces[o?.text] }));
      drawPaving(out, placed.paved, terrain);
    }
    if (noPumps && placed.pumps) leavePumpsOut(out, placed.pumps);
  }
  return { parts: out.mb?.build() ?? [], colliders: out.colliders, instances: out.instances, labels: out.labels, ...(out.groundFurniture ? {groundFurniture:out.groundFurniture} : {}) };
}

/** Without the modelled pumps and their own solids. The ground still hears of them, as of places that are dry: see wet.js. */
function leavePumpsOut(out, pumps) {
  const gone = new Set(pumps.flatMap((p) => [...p.instances, ...p.colliders]));
  out.groundFurniture = (out.groundFurniture ?? out.instances).map((i) => (gone.has(i) ? { ...i, dry: true } : i));
  out.instances = out.instances.filter((i) => !gone.has(i));
  out.colliders = out.colliders.filter((c) => !gone.has(c));
}

const known = new WeakMap();
/** What furnish() has put into a tile, for the tests. */
export const placesOf = (tile) => known.get(tile) ?? null;

/** Everything for which the tile itself looks for a place, the same at every level of detail. */
function placedIn(tile, roads, ctx, { colliders, ground, site, faces }, common) {
  let placed = known.get(tile);
  if (placed) return placed;
  const plot = new Plot(tile, site, common, ctx);
  const outline = (c) => (c.ring ? shape(c.ring) : round(c.x, c.z, c.r));
  const solid = (list) => list.forEach((c) => { const o = outline(c); if (stops(o, c.y0, c.y1 ?? Infinity, ground(o.x, o.z))) plot.solids.add(o); });
  for (const c of colliders) plot.take(outline(c));
  solid(colliders);
  const plan = polePlan(common, roads);
  placed = { plot, plan, colliders: [], instances: [], labels: [], strings: [], single: [], paved: [], level: (x, z) => ground(x, z) + site.lift(x, z) };
  placed.poles = putPower(placed, plot, plan);
  placed.signs = [...standSigns(plot, roads, faces), ...platesOf(placed.poles, faces)];
  solid(placed.colliders);
  putPoints(placed, plot, roads);
  putPlaza(placed, plot, ctx.landmarks ?? []);
  putForecourt(placed, plot, ctx.landmarks ?? []);
  putStation(placed, plot, roads, ctx.landmarks ?? []);
  placed.fronts = putFronts(placed, plot, ctx.landmarks ?? []);
  putWheels(placed, plot, roads, ctx.landmarks ?? []);
  putStalls(placed, plot, roads, ctx.landmarks ?? []);
  putBeach(placed, plot, roads, ctx.landmarks ?? []);
  putBoats(placed, plot);
  putClutter(placed, plot, roads, ctx.landmarks ?? []);
  known.set(tile, placed);
  return placed;
}
